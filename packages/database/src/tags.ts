import type { D1Database } from "@cloudflare/workers-types";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { sharingColumns, sharingFields } from "./sharing";

const tags = sqliteTable("tags", {
  id: text().primaryKey(),
  name: text().notNull(),
  slug: text().notNull(),
  description: text(),
  visibility: text({ enum: ["public", "internal"] }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  ...sharingColumns(),
});

const links = sqliteTable("posts_tags", {
  postId: text("post_id").notNull(),
  tagId: text("tag_id").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

export type Tag = typeof tags.$inferSelect;
export type TagInput = Partial<Omit<Tag, "createdAt" | "updatedAt">>;
// Ghost's postsTag/pagesTag input serializers keep only these three fields.
export type TagReference = Pick<TagInput, "id" | "name" | "slug">;
export type TagFilter = { tag?: string | string[]; primaryTag?: string; tagId?: string };
export class TagInputError extends Error {}

type TagOptions = {
  public?: boolean;
  visibility?: Tag["visibility"];
  slug?: string | string[];
};
type Browse = TagOptions & {
  page: number;
  limit: number;
  order?: "name asc" | "name desc" | "count.posts asc" | "count.posts desc";
};

function slugBase(value: string) {
  const slug = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  const base = (value.startsWith("#") ? "hash-" : "") + slug;
  if (["new", "ghost", "amp", "rss"].includes(base)) return base + "-tag";
  return base.slice(0, 185) || "tag";
}

function uniqueSlug(base: string, taken: Set<string>) {
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = base + "-" + i;
  return slug;
}

function newTag(input: TagInput, slug: string) {
  const name = input.name?.trim() || (input.slug ? slug : "");
  if (!name || name.startsWith(",") || name.length > 191)
    throw new TagInputError("Invalid tag name");
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID().replaceAll("-", "").slice(0, 24),
    name,
    slug,
    visibility: name.startsWith("#") ? "internal" : (input.visibility ?? "public"),
    description: input.description ?? null,
    ...sharingFields(input),
    createdAt: now,
    updatedAt: now,
  };
}

// A concurrent insert may take the slug between lookup and commit. The unique
// constraint rolls the entire batch back so we can resolve the identities anew.
export async function retrySlug<T>(save: () => Promise<T>) {
  try {
    return await save();
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !(error.message + " " + String(error.cause)).includes("UNIQUE constraint failed: tags.slug")
    )
      throw error;
    return save();
  }
}

function matchesSlug(slug: string | string[]) {
  return Array.isArray(slug)
    ? sql`tags.slug in (select value from json_each(${JSON.stringify(slug)}))`
    : eq(tags.slug, slug);
}

export function createTagRepository(binding: D1Database) {
  const db = drizzle(binding);

  async function availableSlug(value: string, id?: string) {
    const base = slugBase(value);
    const taken = await db
      .select({ id: tags.id, slug: tags.slug })
      .from(tags)
      .where(sql`${tags.slug} = ${base} or ${tags.slug} between ${base + "-"} and ${base + "."}`);
    return uniqueSlug(base, new Set(taken.filter((row) => row.id !== id).map((row) => row.slug)));
  }

  function selection(options: TagOptions, identifier?: SQL) {
    const filter = and(
      identifier,
      options.visibility ? eq(tags.visibility, options.visibility) : undefined,
      options.slug !== undefined ? matchesSlug(options.slug) : undefined,
    );
    // Unique (post, tag) pairs make this equivalent to Ghost's countDistinct.
    const scope = options.public ? sql`and p.type = 'post' and p.status = 'published'` : sql``;
    const postCount = sql<number>`(select count(*) from posts_tags pt
      join posts p on p.id = pt.post_id where pt.tag_id = tags.id ${scope})`;
    // Published pages make a tag visible but contribute no archive posts.
    const visible = sql`exists (select 1 from posts_tags pt join posts p on p.id = pt.post_id
      where pt.tag_id = tags.id and p.status = 'published')`;
    const query = db
      .select({ ...getTableColumns(tags), postCount: postCount.as("post_count") })
      .from(tags)
      .where(and(filter, options.public ? visible : undefined));
    return { query, filter };
  }

  return {
    async findById(id: string, options: TagOptions = {}) {
      return (await selection(options, eq(tags.id, id)).query.get()) ?? null;
    },
    async findBySlug(slug: string, options: TagOptions = {}) {
      return (await selection(options, eq(tags.slug, slug)).query.get()) ?? null;
    },
    // Search uses Tag rather than TagPublic. Even unused public tags appear.
    async searchIndex() {
      return db
        .select({ id: tags.id, slug: tags.slug, name: tags.name })
        .from(tags)
        .where(eq(tags.visibility, "public"))
        .orderBy(desc(tags.updatedAt), sql`rowid`)
        .limit(10_000);
    },
    async list(options: Browse) {
      const { page, limit, order = options.public ? "name asc" : undefined } = options;
      const { query, filter } = selection(options);
      const column = order?.startsWith("count") ? sql`post_count` : tags.name;
      const direction = order?.endsWith("desc") ? desc : asc;
      // The Content API preserves the requested slug order unless the
      // caller specified a sort. Bind the list once even on large requests.
      const sort =
        options.public && !options.order && Array.isArray(options.slug)
          ? sql`(select min(key) from json_each(${JSON.stringify(options.slug)}) where value = tags.slug)`
          : order
            ? direction(column)
            : asc(tags.createdAt);
      const [rows, [summary]] = await db.batch([
        query
          .orderBy(sort, sql`rowid`)
          .limit(limit)
          .offset((page - 1) * limit),
        // Ghost computes pagination before its has-posts constraint.
        db.select({ total: count() }).from(tags).where(filter),
      ]);
      return { rows, total: summary.total };
    },
    create(input: TagInput) {
      return retrySlug(async () => {
        const slug = await availableSlug(input.slug || input.name || "");
        return db.insert(tags).values(newTag(input, slug)).returning().get();
      });
    },
    edit(id: string, expectedUpdatedAt: string, patch: TagInput) {
      return retrySlug(async () => {
        const updatedAt = new Date(
          Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1),
        ).toISOString();
        const name = patch.name?.trim();
        const slug = patch.slug ? await availableSlug(patch.slug, id) : undefined;
        const saved = await db
          .update(tags)
          .set({
            name,
            slug,
            description: patch.description,
            ...sharingFields(patch),
            updatedAt,
            visibility: sql`case when substr(${name ?? tags.name}, 1, 1) = '#' then 'internal'
            else ${patch.visibility ?? tags.visibility} end`,
          })
          .where(and(eq(tags.id, id), eq(tags.updatedAt, expectedUpdatedAt)))
          .returning()
          .get();
        return saved ?? null;
      });
    },
    remove(id: string, expectedUpdatedAt: string) {
      return db
        .delete(tags)
        .where(and(eq(tags.id, id), eq(tags.updatedAt, expectedUpdatedAt)))
        .returning({ id: tags.id })
        .get();
    },
  };
}

// Fetch relations as separate rows in the same D1 snapshot. A near-limit
// Lexical + HTML record must never be expanded by a join or JSON aggregate.
export function tagRows(db: DrizzleD1Database, ids: SQLWrapper | string) {
  return db
    .select({ postId: links.postId, tag: tags })
    .from(links)
    .innerJoin(tags, eq(tags.id, links.tagId))
    .where(typeof ids === "string" ? eq(links.postId, ids) : inArray(links.postId, ids))
    .orderBy(links.postId, links.sortOrder);
}

export function withTags<T extends { id: string }>(
  posts: T[],
  rows: { postId: string; tag: Tag }[],
) {
  const byPost = new Map<string, Tag[]>();
  for (const { postId, tag } of rows) {
    const list = byPost.get(postId) ?? [];
    list.push(tag);
    byPost.set(postId, list);
  }
  return posts.map((post) => {
    const tags = byPost.get(post.id) ?? [];
    return { ...post, tags, primaryTag: tags[0]?.visibility === "public" ? tags[0] : null };
  });
}

export function tagFilter({ tag, tagId, primaryTag }: TagFilter) {
  return and(
    tag !== undefined
      ? sql`posts.id in (select post_id from posts_tags
      join tags on tags.id = tag_id where ${matchesSlug(tag)})`
      : undefined,
    tagId !== undefined
      ? sql`posts.id in (select post_id from posts_tags where tag_id = ${tagId})`
      : undefined,
    // Ghost filters on stored position zero, even if deleting that tag left
    // a gap and the serialized primary tag is now the first remaining tag.
    primaryTag !== undefined
      ? sql`posts.id in (select pt.post_id from posts_tags pt
      join tags on tags.id = pt.tag_id where tags.slug = ${primaryTag} and tags.visibility = 'public'
      and pt.sort_order = 0)`
      : undefined,
  );
}

// Resolve existing identities in one lookup, including occupied numeric
// suffixes. Matching a name alone is exact on Ghost SQLite. Within a single
// save Ghost also discards case variants of a previously supplied name.
async function resolve(db: DrizzleD1Database, inputs: TagReference[]) {
  const names = new Set<string>();
  const candidates = [];
  for (const input of inputs) {
    const name = input.name?.trim();
    if (name && names.has(name.toLowerCase())) continue;
    if (name) names.add(name.toLowerCase());
    if (input.id !== undefined) {
      candidates.push({ id: input.id });
      continue;
    }
    const base = slugBase(input.slug || name || "");
    candidates.push({ name, slug: input.slug ? base : undefined, base });
  }
  const found = candidates.length
    ? await db
        .selectDistinct({ id: tags.id, name: tags.name, slug: tags.slug })
        .from(sql`json_each(${JSON.stringify(candidates)}) candidate`)
        .innerJoin(
          tags,
          sql`tags.id = candidate.value ->> 'id' or tags.name = candidate.value ->> 'name'
      or tags.slug = candidate.value ->> 'base' or tags.slug between
      (candidate.value ->> 'base') || '-' and (candidate.value ->> 'base') || '.'`,
        )
        .orderBy(sql`tags.rowid`)
    : [];
  const byId = new Map(found.map((tag) => [tag.id, tag]));
  const bySlug = new Map(found.map((tag) => [tag.slug, tag]));
  const byName = new Map<string, (typeof found)[number]>();
  for (const tag of found) if (!byName.has(tag.name)) byName.set(tag.name, tag);
  const taken = new Set(bySlug.keys());
  const ids = new Set<string>();
  const additions: ReturnType<typeof newTag>[] = [];
  for (const input of candidates) {
    const existing =
      input.id !== undefined
        ? byId.get(input.id)
        : (input.slug && bySlug.get(input.slug)) || (input.name && byName.get(input.name));
    if (existing) {
      ids.add(existing.id);
      continue;
    }
    if (input.id !== undefined) throw new TagInputError("Tag not found");
    const tag = newTag(input, uniqueSlug(input.base, taken));
    taken.add(tag.slug);
    bySlug.set(tag.slug, tag);
    byName.set(tag.name, tag);
    ids.add(tag.id);
    additions.push(tag);
  }
  return { ids: [...ids], additions };
}

export async function replaceTags(
  db: DrizzleD1Database,
  postId: string,
  inputs: TagReference[],
  guard: SQL,
) {
  const { ids, additions } = await resolve(db, inputs);
  // Bind arrays as JSON so even a long assignment list uses a bounded
  // number of parameters. Run before the guarded UPDATE in one D1 batch.
  return [
    db.delete(links).where(and(eq(links.postId, postId), guard)),
    db.insert(tags).select(sql`select value ->> 'id', value ->> 'name', value ->> 'slug',
      value ->> 'description', value ->> 'visibility', value ->> 'createdAt', value ->> 'updatedAt',
      value ->> 'meta_title', value ->> 'meta_description', value ->> 'og_title',
      value ->> 'og_description', value ->> 'twitter_title', value ->> 'twitter_description',
      value ->> 'canonical_url', value ->> 'og_image', value ->> 'twitter_image'
      from json_each(${JSON.stringify(additions)}) where ${guard}`),
    db
      .insert(links)
      .select(
        sql`select ${postId}, value, key from json_each(${JSON.stringify(ids)}) where ${guard}`,
      ),
  ] as const;
}
