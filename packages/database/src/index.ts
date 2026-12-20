import type { D1Database } from "@cloudflare/workers-types";
import { and, asc, count, desc, eq, exists, inArray, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import {
  replaceTags,
  retrySlug,
  tagFilter,
  tagRows,
  withTags,
  type Tag,
  type TagReference,
  type TagFilter,
} from "./tags";
export {
  createTagRepository,
  TagInputError,
  type Tag,
  type TagInput,
  type TagReference,
  type TagFilter,
} from "./tags";

const posts = sqliteTable("posts", {
  id: text().primaryKey(),
  uuid: text().notNull(),
  type: text({ enum: ["post", "page"] })
    .notNull()
    .default("post"),
  title: text().notNull(),
  showTitleAndFeatureImage: integer("show_title_and_feature_image", { mode: "boolean" })
    .notNull()
    .default(true),
  slug: text().notNull(),
  authorId: text("author_id").notNull(),
  lexical: text().notNull(),
  html: text().notNull(),
  visibility: text({ enum: ["public", "members", "paid"] }).notNull(),
  status: text({ enum: ["draft", "published"] }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  publishedAt: text("published_at"),
  publishedBy: text("published_by"),
});

const emails = sqliteTable("post_emails", {
  postId: text("post_id").primaryKey(),
  newsletterId: text("newsletter_id").notNull(),
  status: text().notNull(),
});

export async function contentKey(binding: D1Database) {
  const key = await binding
    .prepare("SELECT value FROM content_key WHERE id=1")
    .first<string>("value");
  if (!key) throw new Error("Missing publication key");
  return key;
}

export async function publicRevision(binding: D1Database) {
  const value = await binding
    .prepare("SELECT value FROM public_revision WHERE id=1")
    .first<string>("value");
  if (!value) throw new Error("Missing publication revision");
  return value;
}

export type Post = typeof posts.$inferSelect & { tags: Tag[]; primaryTag: Tag | null };
export type PostType = Post["type"];
export type Draft = Pick<Post, "id" | "title" | "slug" | "authorId" | "lexical" | "html"> &
  Partial<Pick<Post, "visibility" | "showTitleAndFeatureImage">> & { tags?: TagReference[] };
export type PostEdit = Partial<
  Pick<Post, "title" | "slug" | "authorId" | "visibility" | "status" | "showTitleAndFeatureImage">
> &
  ({ lexical: string; html: string } | { lexical?: never; html?: never }) & {
    tags?: TagReference[];
    publisherId?: string;
    newsletterId?: string;
  };

export type Reader = "anonymous" | "member";
// Unscoped repository calls only return fully public rows. Explicit readers
// can discover members-only titles, but only members can select the body.
function published(reader?: Reader) {
  return and(
    eq(posts.status, "published"),
    reader ? inArray(posts.visibility, ["public", "members"]) : eq(posts.visibility, "public"),
  );
}

function readerHtml(reader?: Reader) {
  return sql<string>`case when ${posts.visibility} = 'public' or
    (${posts.visibility} = 'members' and ${reader === "member" ? 1 : 0})
    then ${posts.html} else '' end`;
}
const publicFields = {
  id: posts.id,
  type: posts.type,
  title: posts.title,
  showTitleAndFeatureImage: posts.showTitleAndFeatureImage,
  slug: posts.slug,
  authorId: posts.authorId,
  visibility: posts.visibility,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
  publishedAt: posts.publishedAt,
};

export function createPostRepository(binding: D1Database, type: PostType = "post") {
  const db = drizzle(binding);
  const scope = eq(posts.type, type);

  function relatedTags(filter: SQL | undefined, order: SQL[] = [], limit = 1, offset = 0) {
    const ids = db
      .select({ id: posts.id })
      .from(posts)
      .where(filter)
      .orderBy(...order)
      .limit(limit)
      .offset(offset);
    return tagRows(db, ids);
  }

  async function findPrivate(identifier: SQL) {
    const filter = and(scope, identifier);
    const [post, rows] = await db.batch([
      db.select().from(posts).where(filter),
      relatedTags(filter),
    ]);
    return withTags(post, rows).at(0) ?? null;
  }

  async function findPublic(identifier: SQL, reader?: Reader) {
    const filter = and(scope, published(reader), identifier);
    const [post, rows] = await db.batch([
      db
        .select({ ...publicFields, html: readerHtml(reader) })
        .from(posts)
        .where(filter),
      relatedTags(filter),
    ]);
    return withTags(post, rows).at(0) ?? null;
  }

  return {
    async create(input: Draft, publishBy?: string) {
      const now = new Date().toISOString();
      const insert = db
        .insert(posts)
        .values({
          id: input.id,
          uuid: crypto.randomUUID(),
          type,
          title: input.title,
          showTitleAndFeatureImage: input.showTitleAndFeatureImage,
          slug: input.slug,
          authorId: input.authorId,
          lexical: input.lexical,
          html: input.html,
          visibility: input.visibility ?? "public",
          status: publishBy ? "published" : "draft",
          publishedAt: publishBy ? now : null,
          publishedBy: publishBy ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      const inputs = input.tags;
      if (!inputs?.length) return withTags([await insert.get()], [])[0];
      return retrySlug(async () => {
        const assignments = await replaceTags(db, input.id, inputs, sql`1`);
        const [saved, , , , rows] = await db.batch([insert, ...assignments, tagRows(db, input.id)]);
        return withTags(saved, rows)[0];
      });
    },

    findById(id: string) {
      return findPrivate(eq(posts.id, id));
    },

    findByUuid(uuid: string) {
      return findPrivate(eq(posts.uuid, uuid));
    },

    findBySlug(slug: string) {
      return findPrivate(eq(posts.slug, slug));
    },

    // Posts and pages share one URL namespace, including unpublished drafts.
    async slugOwner(slug: string) {
      return (await db.select({ id: posts.id }).from(posts).where(eq(posts.slug, slug)).get())?.id;
    },

    async listAdmin(
      page: number,
      limit: number,
      status?: Post["status"],
      authorId?: string,
      formats: string[] = ["lexical"],
      slug?: string,
      tags: TagFilter = {},
    ) {
      const filter = and(
        scope,
        tagFilter(tags),
        status ? eq(posts.status, status) : undefined,
        authorId ? eq(posts.authorId, authorId) : undefined,
        slug === undefined ? undefined : eq(posts.slug, slug),
      );
      // A withdrawn draft retains its publication date. Only use that date
      // for published pages, then break ties by last edit and ID.
      const order =
        type === "page"
          ? [
              desc(sql`(${posts.status} = 'draft')`),
              desc(sql`case when ${posts.status} != 'draft' then ${posts.publishedAt} end`),
            ]
          : [];
      order.push(desc(posts.updatedAt), desc(posts.id));
      const offset = (page - 1) * limit;
      const [rows, [summary], relations] = await db.batch([
        db
          .select({
            ...publicFields,
            uuid: posts.uuid,
            status: posts.status,
            ...(type === "page" && formats.includes("lexical") ? { lexical: posts.lexical } : {}),
            ...(type === "page" && formats.includes("html") ? { html: posts.html } : {}),
          })
          .from(posts)
          .where(filter)
          .orderBy(...order)
          .limit(limit)
          .offset(offset),
        db.select({ total: count() }).from(posts).where(filter),
        relatedTags(filter, order, limit, offset),
      ]);
      return { rows: withTags(rows, relations), total: summary.total };
    },

    // Never delete a newly published or reassigned post after checking an
    // older draft. The same version guard protects edits below.
    async remove(id: string, expectedUpdatedAt: string) {
      return db
        .delete(posts)
        .where(and(scope, eq(posts.id, id), eq(posts.updatedAt, expectedUpdatedAt)))
        .returning({ id: posts.id })
        .get();
    },

    async edit(id: string, expectedUpdatedAt: string, patch: PostEdit) {
      const publishing = patch.status === "published";
      if (patch.newsletterId !== undefined && type === "page") {
        throw new Error("Pages cannot be sent by newsletter");
      }
      if (patch.newsletterId !== undefined && !publishing) {
        throw new Error("Newsletter publication requires published status");
      }
      // Even saves within one clock tick must invalidate the previous timestamp.
      const updatedAt = new Date(
        Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1),
      ).toISOString();
      const match = and(
        scope,
        eq(posts.id, id),
        eq(posts.updatedAt, expectedUpdatedAt),
        patch.newsletterId !== undefined ? eq(posts.status, "draft") : undefined,
      );
      const update = db
        .update(posts)
        .set({
          title: patch.title,
          showTitleAndFeatureImage: patch.showTitleAndFeatureImage,
          authorId: patch.authorId,
          slug: patch.slug,
          visibility: patch.visibility,
          status: patch.status,
          lexical: patch.lexical,
          html: patch.html,
          updatedAt,
          publishedAt: publishing ? sql`coalesce(${posts.publishedAt}, ${updatedAt})` : undefined,
          publishedBy: publishing
            ? sql`case when ${posts.status} = 'draft'
          then ${patch.publisherId ?? posts.authorId} else ${posts.publishedBy} end`
            : undefined,
        })
        .where(match)
        .returning();

      // Keep changes() adjacent to the guarded UPDATE. Read the replacement
      // tags before the post timestamp advances, all in the same snapshot.
      const queue =
        patch.newsletterId === undefined
          ? []
          : [
              db.insert(emails)
                .select(sql`select ${id}, ${patch.newsletterId}, 'pending' where changes() = 1
          and not exists (select 1 from ${emails} where ${emails.postId} = ${id})`),
            ];
      const inputs = patch.tags;
      if (!inputs) {
        const [rows, saved] = await db.batch([tagRows(db, id), update, ...queue]);
        return withTags(saved, rows).at(0) ?? null;
      }
      return retrySlug(async () => {
        const guard = exists(db.select({ id: posts.id }).from(posts).where(match));
        const assignments = await replaceTags(db, id, inputs, guard);
        const [, , , rows, saved] = await db.batch([
          ...assignments,
          tagRows(db, id),
          update,
          ...queue,
        ]);
        return withTags(saved, rows).at(0) ?? null;
      });
    },

    findPublicBySlug(slug: string, reader?: Reader) {
      return findPublic(eq(posts.slug, slug), reader);
    },

    findPublicById(id: string, reader?: Reader) {
      return findPublic(eq(posts.id, id), reader);
    },

    async listPublic({
      page,
      limit,
      authorId,
      reader,
      slug,
      ...tags
    }: TagFilter & {
      page: number;
      limit: number;
      authorId?: string;
      reader?: Reader;
      slug?: string;
    }) {
      const offset = (page - 1) * limit;
      if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        !Number.isSafeInteger(offset)
      ) {
        throw new RangeError("Invalid page or limit");
      }
      const filter = and(
        scope,
        published(reader),
        tagFilter(tags),
        authorId === undefined ? undefined : eq(posts.authorId, authorId),
        slug === undefined ? undefined : eq(posts.slug, slug),
      );
      const order =
        type === "page"
          ? [asc(posts.title), desc(posts.id)]
          : [desc(posts.publishedAt), desc(posts.updatedAt), desc(posts.id)];
      const [items, [summary], relations] = await db.batch([
        db
          .select({ ...publicFields, html: readerHtml(reader) })
          .from(posts)
          .where(filter)
          .orderBy(...order)
          .limit(limit)
          .offset(offset),
        db.select({ total: count() }).from(posts).where(filter),
        relatedTags(filter, order, limit, offset),
      ]);
      return { posts: withTags(items, relations), total: summary.total };
    },
  };
}
