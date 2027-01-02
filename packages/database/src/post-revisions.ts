import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, lte, sql } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Post } from "./index";
import { lexicalColumn } from "./lexical-storage";

const revisions = sqliteTable("post_revisions", {
  id: text().primaryKey(),
  post_id: text().notNull(),
  created_at: text().notNull(),
  author_id: text(),
  title: text().notNull(),
  lexical: lexicalColumn().notNull(),
  feature_image: text(),
  feature_image_alt: text(),
  custom_excerpt: text(),
  post_status: text().notNull(),
  reason: text().notNull(),
});

// An unchanged save can still back up an earlier edit. Mirror the draft
// branch of post_revision_saved without touching posts.updated_at. Copy
// the stored bytes directly so large or legacy documents never need to be
// rebound. Both the version check and the latest snapshot are read in D1.
export async function confirmDraftSave(
  binding: D1Database,
  draft: Pick<Post, "id" | "type" | "updatedAt">,
  writerId: string,
) {
  const { id, type, updatedAt } = draft;
  const current = "p.id = ? AND p.updated_at = ? AND p.type = ? AND p.status = 'draft'";
  const guard = binding.prepare(`SELECT 1 FROM posts p WHERE ${current}`).bind(id, updatedAt, type);
  // Page saves use the same collision check but have no webhook history.
  if (type === "page") return (await guard.first()) !== null;
  // Only wall time determines eligibility. Order a new snapshot after
  // the saved edit so an earlier webhook cannot pick it up.
  const now = new Date();
  const createdAt = new Date(Math.max(now.getTime(), Date.parse(updatedAt) + 1)).toISOString();
  const [match] = await binding.batch([
    guard,
    binding
      .prepare(`INSERT INTO post_revisions (post_id, created_at, author_id, title, lexical,
          feature_image, feature_image_alt, custom_excerpt, post_status, reason)
        SELECT p.id, ?, ?, p.title, p.lexical, p.feature_image, p.feature_image_alt,
          p.custom_excerpt, p.status, CASE WHEN last.id IS NULL THEN 'initial_revision'
            ELSE 'background_save' END
        FROM posts p LEFT JOIN post_revisions last ON last.rowid = (
          SELECT rowid FROM post_revisions WHERE post_id = p.id ORDER BY created_at DESC LIMIT 1
        )
        WHERE ${current} AND (last.id IS NULL OR (
          ? > strftime('%Y-%m-%dT%H:%M:%fZ', last.created_at, '+10 minutes')
          AND (last.title IS NOT p.title OR last.feature_image IS NOT p.feature_image
            OR last.custom_excerpt IS NOT p.custom_excerpt OR last.lexical IS NOT p.lexical)))`)
      .bind(createdAt, writerId, id, updatedAt, type, now.toISOString()),
  ]);
  return match.results.length === 1;
}

// A recovery snapshot can be newer than the draft's last edit. Choose
// the next version inside the guarded UPDATE so a concurrent snapshot
// never collides with publication or gets credited to the next writer.
export function nextPostVersion(id: string, proposed: string) {
  return sql<string>`case when status = 'draft' then max(${proposed}, coalesce((
    select strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+0.001 seconds')
    from post_revisions where post_id = ${id} order by created_at desc limit 1
  ), '')) else ${proposed} end`;
}

// This statement follows the guarded post write. A stale writer must never
// change the winner's attribution, even if both proposed the same timestamp.
// Every successful publication creates exactly one revision, preserving
// the changes() guard used by the subsequent newsletter insert.
export function revisionAuthor(
  db: DrizzleD1Database,
  id: string,
  authorId?: string,
  createdAt?: string,
) {
  if (!authorId) return [];
  const version = createdAt ?? sql`(select updated_at from posts where id = ${id})`;
  return [
    db
      .update(revisions)
      .set({ author_id: authorId })
      .where(and(sql`changes() = 1`, eq(revisions.post_id, id), eq(revisions.created_at, version))),
  ];
}

// A recovery snapshot may be newer than the last edit. Pin the ordered
// IDs at the requested draft version, independently of the webhook cutoff.
// A left join distinguishes an empty history from a stale or missing draft.
async function draftHistory(binding: D1Database, postId: string, updatedAt: string) {
  const { results } = await binding
    .prepare(`SELECT r.id, r.author_id FROM posts p
      LEFT JOIN post_revisions r ON r.post_id = p.id
      WHERE p.id = ? AND p.type = 'post' AND p.status = 'draft' AND p.updated_at = ?
      ORDER BY r.created_at`)
    .bind(postId, updatedAt)
    .all<{ id: string | null; author_id: string | null }>();
  if (!results.length) return null;
  const db = drizzle(binding);
  // Retention can evict a revision during a read. Never substitute the
  // row at its former offset or return a silently shortened history.
  async function read(id: string) {
    const row = await db
      .select()
      .from(revisions)
      .where(and(eq(revisions.post_id, postId), eq(revisions.id, id)))
      .get();
    if (!row) throw new Error("Revision unavailable");
    return {
      ...row,
      created_at: row.created_at.replace(/\.\d{3}Z$/, ".000Z"),
      created_at_ts: Date.parse(row.created_at),
      feature_image_caption: null,
    };
  }
  return results.flatMap(({ id, author_id }) =>
    id === null ? [] : [{ author_id, read: () => read(id) }],
  );
}

type DraftRead = { kind: "draft"; updatedAt: string };
export function listPostRevisions(
  binding: D1Database,
  postId: string,
  request: DraftRead,
): ReturnType<typeof draftHistory>;
export function listPostRevisions(
  binding: D1Database,
  postId: string,
  throughUpdatedAt: string,
): ReturnType<typeof webhookHistory>;
export function listPostRevisions(
  binding: D1Database,
  postId: string,
  request: string | DraftRead,
) {
  return typeof request === "string"
    ? webhookHistory(binding, postId, request)
    : draftHistory(binding, postId, request.updatedAt);
}

// Private webhook payloads only. Never substitute revisions made after
// the saved post that caused this delivery.
async function webhookHistory(binding: D1Database, postId: string, throughUpdatedAt: string) {
  const rows = await drizzle(binding)
    .select()
    .from(revisions)
    .where(and(eq(revisions.post_id, postId), lte(revisions.created_at, throughUpdatedAt)))
    .orderBy(revisions.created_at)
    .all();
  return rows.map((row) => ({
    ...row,
    created_at_ts: Date.parse(row.created_at),
    feature_image_caption: null,
  }));
}
