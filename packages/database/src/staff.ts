import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export const publication = sqliteTable("publication", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
});

export async function siteTitle(db: D1Database) {
  return (await drizzle(db).select().from(publication).get())?.title ?? "Ghost";
}

export async function bylines(db: D1Database) {
  const authors = await drizzle(db).select({ id: user.id, name: user.name }).from(user);
  return new Map(authors.map((author) => [author.id, author.name]));
}

export const user = sqliteTable("staff_user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  name: text("name").notNull(),
  image: text("image"),
  ...timestamps,
  lastSeen: integer("last_seen", { mode: "timestamp_ms" }),
  status: text("status").notNull(),
  role: text("role").notNull(),
});

export const account = sqliteTable("staff_account", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(),
  accountId: text("account_id").notNull(),
  password: text("password"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
  scope: text("scope"),
  ...timestamps,
});

export const session = sqliteTable("staff_session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  origin: text("origin").notNull(),
  state: text("state", { enum: ["pending", "verified", "trusted"] })
    .notNull()
    .default("pending"),
  ...timestamps,
});

export const verification = sqliteTable("staff_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ...timestamps,
});

export const challenge = sqliteTable("staff_challenge", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => session.id, { onDelete: "cascade" }),
  digest: text("digest").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: integer("expires_at").notNull(),
});

// Workers cannot rely on a process timer. Amortize bounded cleanup over
// sign-ins, including sessions whose owners never return to this device.
export async function pruneExpired(db: D1Database, now: number) {
  await db.batch([
    db
      .prepare(`DELETE FROM staff_limit WHERE key IN (
      SELECT key FROM staff_limit WHERE expires_at <= ?1 AND blocked_until <= ?1 LIMIT 32
    )`)
      .bind(now),
    db
      .prepare(`DELETE FROM staff_session WHERE id IN (
      SELECT id FROM staff_session WHERE expires_at <= ?1 LIMIT 32
    )`)
      .bind(now),
  ]);
}

export async function resetLimit(db: D1Database, hash: string) {
  await db.prepare("DELETE FROM staff_limit WHERE key = ?").bind(hash).run();
}
export async function consumeBudget(
  db: D1Database,
  hash: string,
  now: number,
  { limit, window, start, cap }: { limit: number; window: number; start: number; cap: number },
) {
  const row = await db
    .prepare(`
    INSERT INTO staff_limit (key, count, expires_at, blocked_until, wait_ms, next_wait_ms)
    VALUES (?1, 1, ?2 + ?3, 0, ?4, ?4)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN expires_at <= ?2 THEN 1 ELSE count + 1 END,
      expires_at = CASE WHEN expires_at <= ?2 THEN ?2 + ?3 ELSE expires_at END,
      blocked_until = CASE WHEN expires_at > ?2 AND count + 1 >= ?5 THEN ?2 + wait_ms ELSE 0 END,
      wait_ms = CASE WHEN expires_at <= ?2 THEN ?4 WHEN count + 1 >= ?5 THEN next_wait_ms ELSE wait_ms END,
      next_wait_ms = CASE WHEN expires_at <= ?2 THEN ?4 WHEN count + 1 >= ?5 THEN MIN(?6, wait_ms + next_wait_ms) ELSE next_wait_ms END
    WHERE blocked_until <= ?2
    RETURNING count
  `)
    .bind(hash, now, window, start, limit, cap)
    .first();
  if (row) return null;
  return await db
    .prepare("SELECT blocked_until FROM staff_limit WHERE key = ?")
    .bind(hash)
    .first<number>("blocked_until");
}
