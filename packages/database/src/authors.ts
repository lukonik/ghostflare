import type { D1Database } from "@cloudflare/workers-types";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { authorPostCount, staffSlug, user } from "./staff";

const links = sqliteTable("posts_authors", {
  postId: text("post_id").notNull(),
  authorId: text("author_id").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

// Never select credentials, email, status or permissions for public bylines.
const fields = {
  id: user.id,
  name: user.name,
  slug: user.slug,
  profile_image: user.image,
  cover_image: user.cover_image,
  bio: user.bio,
  website: user.website,
  location: user.location,
  facebook: user.facebook,
  twitter: user.twitter,
  threads: user.threads,
  bluesky: user.bluesky,
  mastodon: user.mastodon,
  tiktok: user.tiktok,
  youtube: user.youtube,
  instagram: user.instagram,
  linkedin: user.linkedin,
  meta_title: user.meta_title,
  meta_description: user.meta_description,
};

function profile<T extends { slug: string | null; name: string }>(row: T) {
  return { ...row, slug: row.slug ?? staffSlug(row.name) };
}

export type Author = Awaited<ReturnType<typeof authorRows>>[number]["author"] & { slug: string };
export type AuthorReference = { id?: string; slug?: string; email?: string };
export type AuthorFilter = { author?: string | string[]; primaryAuthor?: string };
export class AuthorInputError extends Error {}

type Browse = {
  page: number;
  limit: number;
  slug?: string | string[];
  order?: "name asc" | "name desc" | "count.posts asc" | "count.posts desc";
};

// An owner from before 0006 has no stored slug. Only that row needs the JS
// normalization also used by the staff directory. Keep indexed lookups for
// all publications without a legacy owner.
export async function slugColumn(db: DrizzleD1Database) {
  const legacy = await db.select({ name: user.name }).from(user).where(isNull(user.slug)).get();
  return legacy ? sql`coalesce(staff_user.slug, ${staffSlug(legacy.name)})` : sql`staff_user.slug`;
}

function matches(column: SQL, slug: string | string[]) {
  return Array.isArray(slug)
    ? sql`${column} in (select value from json_each(${JSON.stringify(slug)}))`
    : eq(column, slug);
}

export function createAuthorRepository(binding: D1Database) {
  const db = drizzle(binding);
  const postCount = authorPostCount(true);
  // A published page also makes a profile visible, even with count.posts = 0.
  const visible = sql`exists (select 1 from posts_authors pa join posts p on p.id = pa.post_id
    where pa.author_id = staff_user.id and p.status = 'published')`;

  async function find(identifier: SQL) {
    const row = await db
      .select({ ...fields, postCount })
      .from(user)
      .where(and(visible, identifier))
      .get();
    return row ? profile(row) : null;
  }

  return {
    async ownerId() {
      const owner = await db.select({ id: user.id }).from(user).where(eq(user.role, "Owner")).get();
      if (!owner) throw new AuthorInputError("No user found");
      return owner.id;
    },
    findById(id: string) {
      return find(eq(user.id, id));
    },
    async findBySlug(slug: string) {
      return find(matches(await slugColumn(db), slug));
    },
    async searchIndex() {
      const rows = await db
        .select({ id: user.id, slug: user.slug, name: user.name, profile_image: user.image })
        .from(user)
        .where(visible)
        .orderBy(desc(user.updatedAt), sql`rowid`)
        .limit(10_000);
      return rows.map(profile);
    },
    async list({ page, limit, slug, order }: Browse) {
      const column = slug !== undefined ? await slugColumn(db) : undefined;
      // Unlike tags, Ghost filters out unpublished authors before pagination.
      const filter = and(visible, column && slug !== undefined ? matches(column, slug) : undefined);
      const direction = order?.endsWith("desc") ? desc : asc;
      const sort =
        !order && Array.isArray(slug)
          ? sql`(select min(key) from json_each(${JSON.stringify(slug)}) where value = ${column})`
          : direction(order?.startsWith("count") ? postCount : user.name);
      const [rows, [summary]] = await db.batch([
        db
          .select({ ...fields, postCount })
          .from(user)
          .where(filter)
          .orderBy(sort, sql`rowid`)
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(user).where(filter),
      ]);
      return { rows: rows.map(profile), total: summary.total };
    },

    // Post.matchAuthors chooses just one lookup key per input and falls
    // back to the owner on a miss. Author assignments never create users.
    async resolve(inputs: AuthorReference[]) {
      if (!inputs.length) throw new AuthorInputError("At least one author is required.");
      const keys = inputs.map(({ id, slug, email }) => (id ? { id } : slug ? { slug } : { email }));
      const column = keys.some((key) => key.slug) ? await slugColumn(db) : sql`staff_user.slug`;
      const rows = await db
        .select({
          id: sql<
            string | null
          >`coalesce(staff_user.id, (select id from staff_user where role = 'Owner'))`,
        })
        .from(sql`json_each(${JSON.stringify(keys)}) candidate`)
        .leftJoin(
          user,
          sql`staff_user.id = candidate.value ->> 'id'
          or ${column} = candidate.value ->> 'slug'
          or staff_user.email = candidate.value ->> 'email'`,
        )
        .orderBy(sql`candidate.key`);
      return [
        ...new Set(
          rows.map(({ id }) => {
            if (!id) throw new AuthorInputError("No user found");
            return id;
          }),
        ),
      ];
    },
  };
}

export async function authorFilter(
  db: DrizzleD1Database,
  { author, primaryAuthor }: AuthorFilter,
  id?: string,
) {
  const column =
    author !== undefined || primaryAuthor !== undefined ? await slugColumn(db) : undefined;
  return and(
    id !== undefined
      ? sql`posts.id in (select post_id from posts_authors where author_id = ${id})`
      : undefined,
    column && author !== undefined
      ? sql`posts.id in (select post_id from posts_authors
      join staff_user on staff_user.id = author_id where ${matches(column, author)})`
      : undefined,
    column && primaryAuthor !== undefined
      ? sql`posts.author_id in (select id from staff_user
      where ${matches(column, primaryAuthor)})`
      : undefined,
  );
}

export function authorRows(db: DrizzleD1Database, ids: SQLWrapper | string) {
  return db
    .select({ postId: links.postId, author: fields })
    .from(links)
    .innerJoin(user, eq(user.id, links.authorId))
    .where(typeof ids === "string" ? eq(links.postId, ids) : inArray(links.postId, ids))
    .orderBy(links.postId, links.sortOrder);
}

export function withAuthors<T extends { id: string }>(
  posts: T[],
  rows: Awaited<ReturnType<typeof authorRows>>,
) {
  const byPost = new Map<string, Author[]>();
  for (const { postId, author } of rows) {
    const list = byPost.get(postId) ?? [];
    list.push(profile(author));
    byPost.set(postId, list);
  }
  return posts.map((post) => {
    const authors = byPost.get(post.id) ?? [];
    return { ...post, authors, primaryAuthor: authors.at(0) ?? null };
  });
}

export function insertAuthors(db: DrizzleD1Database, postId: string, ids: string[], guard: SQL) {
  if (!ids.length) throw new AuthorInputError("At least one author is required.");
  return db.insert(links).select(sql`select ${postId}, value, key
    from json_each(${JSON.stringify([...new Set(ids)])}) where ${guard}`);
}

export function replaceAuthors(db: DrizzleD1Database, postId: string, ids: string[], guard: SQL) {
  return [
    db.delete(links).where(and(eq(links.postId, postId), guard)),
    insertAuthors(db, postId, ids, guard),
  ] as const;
}
