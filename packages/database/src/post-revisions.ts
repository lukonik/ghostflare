import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, lte, sql } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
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

// This statement follows the guarded post write. A stale writer must never
// change the winner's attribution, even if both proposed the same timestamp.
// Every successful publication creates exactly one revision, preserving
// the changes() guard used by the subsequent newsletter insert.
export function revisionAuthor(
  db: DrizzleD1Database,
  id: string,
  version: string,
  authorId?: string,
) {
  if (!authorId) return [];
  return [
    db
      .update(revisions)
      .set({ author_id: authorId })
      .where(and(sql`changes() = 1`, eq(revisions.post_id, id), eq(revisions.created_at, version))),
  ];
}

// Private webhook payloads only. Never substitute revisions made after
// the saved post that caused this delivery.
export async function listPostRevisions(
  binding: D1Database,
  postId: string,
  throughUpdatedAt: string,
) {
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
