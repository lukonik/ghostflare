import type { D1Database } from "@cloudflare/workers-types";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";

const posts = sqliteTable("posts", {
  id: text().primaryKey(),
  uuid: text().notNull(),
  title: text().notNull(),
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

export type Post = typeof posts.$inferSelect;
export type Draft = Pick<Post, "id" | "title" | "slug" | "authorId" | "lexical" | "html"> &
  Partial<Pick<Post, "visibility">>;
export type PostEdit = Partial<
  Pick<Post, "title" | "slug" | "authorId" | "visibility" | "status">
> &
  ({ lexical: string; html: string } | { lexical?: never; html?: never }) & {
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
  title: posts.title,
  slug: posts.slug,
  authorId: posts.authorId,
  visibility: posts.visibility,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
  publishedAt: posts.publishedAt,
};

export function createPostRepository(binding: D1Database) {
  const db = drizzle(binding);
  return {
    async create(input: Draft, publishBy?: string) {
      const now = new Date().toISOString();
      return db
        .insert(posts)
        .values({
          id: input.id,
          uuid: crypto.randomUUID(),
          title: input.title,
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
        .returning()
        .get();
    },

    async findById(id: string) {
      return (await db.select().from(posts).where(eq(posts.id, id)).get()) ?? null;
    },

    async findByUuid(uuid: string) {
      return (await db.select().from(posts).where(eq(posts.uuid, uuid)).get()) ?? null;
    },

    async slugOwner(slug: string) {
      return (await db.select({ id: posts.id }).from(posts).where(eq(posts.slug, slug)).get())?.id;
    },

    async listAdmin(page: number, limit: number, status?: Post["status"], authorId?: string) {
      const filter = and(
        status ? eq(posts.status, status) : undefined,
        authorId ? eq(posts.authorId, authorId) : undefined,
      );
      const [rows, [summary]] = await db.batch([
        db
          .select({ ...publicFields, uuid: posts.uuid, status: posts.status })
          .from(posts)
          .where(filter)
          .orderBy(desc(posts.updatedAt), desc(posts.id))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(posts).where(filter),
      ]);
      return { rows, total: summary.total };
    },

    // Never delete a newly published or reassigned post after checking an
    // older draft. The same version guard protects edits below.
    async remove(id: string, expectedUpdatedAt: string) {
      return db
        .delete(posts)
        .where(and(eq(posts.id, id), eq(posts.updatedAt, expectedUpdatedAt)))
        .returning({ id: posts.id })
        .get();
    },

    async edit(id: string, expectedUpdatedAt: string, patch: PostEdit) {
      const publishing = patch.status === "published";
      if (patch.newsletterId !== undefined && !publishing) {
        throw new Error("Newsletter publication requires published status");
      }
      // Even saves within one clock tick must invalidate the previous timestamp.
      const updatedAt = new Date(
        Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1),
      ).toISOString();
      const update = db
        .update(posts)
        .set({
          title: patch.title,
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
        .where(
          and(
            eq(posts.id, id),
            eq(posts.updatedAt, expectedUpdatedAt),
            patch.newsletterId !== undefined ? eq(posts.status, "draft") : undefined,
          ),
        )
        .returning();

      if (patch.newsletterId === undefined) return (await update.get()) ?? null;

      // A stale UPDATE is a successful no-op. Only its winner may insert the email.
      const queueEmail = db.insert(emails)
        .select(sql`select ${id}, ${patch.newsletterId}, 'pending' where changes() = 1
          and not exists (select 1 from ${emails} where ${emails.postId} = ${id})`);
      const [saved] = await db.batch([update, queueEmail]);
      return saved[0] ?? null;
    },

    async findPublicBySlug(slug: string, reader?: Reader) {
      return (
        (await db
          .select({ ...publicFields, html: readerHtml(reader) })
          .from(posts)
          .where(and(published(reader), eq(posts.slug, slug)))
          .get()) ?? null
      );
    },

    async listPublic({
      page,
      limit,
      authorId,
      reader,
    }: {
      page: number;
      limit: number;
      authorId?: string;
      reader?: Reader;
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
        published(reader),
        authorId === undefined ? undefined : eq(posts.authorId, authorId),
      );
      const [items, [summary]] = await db.batch([
        db
          .select({ ...publicFields, html: readerHtml(reader) })
          .from(posts)
          .where(filter)
          .orderBy(desc(posts.publishedAt), desc(posts.updatedAt), desc(posts.id))
          .limit(limit)
          .offset(offset),
        db.select({ total: count() }).from(posts).where(filter),
      ]);
      return { posts: items, total: summary.total };
    },
  };
}
