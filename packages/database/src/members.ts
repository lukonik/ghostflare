import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export const user = sqliteTable("member_user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  name: text("name").notNull(),
  image: text("image"),
  ...timestamps,
});

export const account = sqliteTable("member_account", {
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

export const session = sqliteTable("member_session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  ...timestamps,
});

export const verification = sqliteTable("member_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  uses: integer("uses").notNull().default(0),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ...timestamps,
});

export const signingKey = sqliteTable("member_key", {
  id: integer("id").primaryKey(),
  kid: text("kid").notNull(),
  encryptedKey: text("encrypted_key").notNull(),
  publicKey: text("public_key").notNull(),
});

// SingleUseTokenProvider permits seven opens, with at most ten minutes
// between the first and last. A single conditional write holds across isolates.
export async function useLink(db: D1Database, identifier: string) {
  return db
    .prepare(`UPDATE member_verification
    SET uses = uses + 1, expires_at = MIN(expires_at, ?2 + 600000)
    WHERE identifier = ?1 AND expires_at >= ?2 AND uses < 7
    RETURNING value`)
    .bind(identifier, Date.now())
    .first<string>("value");
}

export async function pruneMembers(db: D1Database) {
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        "DELETE FROM member_session WHERE id IN (SELECT id FROM member_session WHERE expires_at < ? LIMIT 32)",
      )
      .bind(now),
    db
      .prepare(
        "DELETE FROM member_verification WHERE id IN (SELECT id FROM member_verification WHERE expires_at < ? LIMIT 32)",
      )
      .bind(now),
  ]);
}

export function memberStore(db: D1Database) {
  return drizzle(db, { schema: { user, account, session, verification, signingKey } });
}
