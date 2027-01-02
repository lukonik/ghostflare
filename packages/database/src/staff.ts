import type { AdminActor } from "./api-keys";
import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, exists, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export type NavigationItem = {
  label?: string;
  url: string;
  icon?: string | null;
  visibility?: string;
};

const defaults = {
  title: "Ghost",
  members_signup_access: "all" as const,
  members_support_address: "noreply",
  portal_name: true,
  editor_default_email_recipients: "visibility" as const,
  default_content_visibility: "public",
  default_content_visibility_tiers: "[]",
  comments_enabled: "all" as const,
  web_analytics: true,
  description: "Thoughts, stories and ideas.",
  navigation: [
    { label: "Home", url: "/" },
    { label: "About", url: "/about/" },
  ],
  secondary_navigation: [{ label: "Sign up", url: "#/portal/" }],
};

export const signupPolicies = ["all", "paid", "invite", "none"] as const;
export const emailRecipientModes = ["disabled", "visibility", "filter"] as const;
const defaultRecipientFilter = "all";
const defaultTimezone = "Etc/UTC";
const defaultLocale = "en";
export const announcementBackgrounds = ["accent", "dark", "light"] as const;
const announcementDefaults = {
  announcement_content: null,
  announcement_visibility: "[]",
  announcement_background: "dark" as const,
};

export const publication = sqliteTable("publication", {
  id: integer("id").primaryKey(),
  is_private: integer({ mode: "boolean" }).notNull().default(false),
  password: text().default(""),
  public_hash: text(),
  members_signup_access: text({ enum: signupPolicies })
    .notNull()
    .default(defaults.members_signup_access),
  members_support_address: text().notNull().default(defaults.members_support_address),
  portal_name: integer({ mode: "boolean" }).notNull().default(defaults.portal_name),
  editor_default_email_recipients: text({ enum: emailRecipientModes })
    .notNull()
    .default(defaults.editor_default_email_recipients),
  editor_default_email_recipients_filter: text().default(defaultRecipientFilter),
  default_content_visibility: text().notNull().default(defaults.default_content_visibility),
  default_content_visibility_tiers: text()
    .notNull()
    .default(defaults.default_content_visibility_tiers),
  web_analytics: integer({ mode: "boolean" }).notNull().default(defaults.web_analytics),
  comments_enabled: text({ enum: ["all", "paid", "off"] })
    .notNull()
    .default(defaults.comments_enabled),
  title: text("title").notNull(),
  timezone: text().notNull().default(defaultTimezone),
  locale: text().notNull().default(defaultLocale),
  announcement_content: text(),
  announcement_visibility: text().notNull().default(announcementDefaults.announcement_visibility),
  announcement_background: text({ enum: announcementBackgrounds })
    .notNull()
    .default(announcementDefaults.announcement_background),
  description: text("description").notNull().default(defaults.description),
  navigation: text("navigation", { mode: "json" })
    .$type<NavigationItem[]>()
    .notNull()
    .default(defaults.navigation),
  secondary_navigation: text("secondary_navigation", { mode: "json" })
    .$type<NavigationItem[]>()
    .notNull()
    .default(defaults.secondary_navigation),
});

export async function siteTitle(db: D1Database) {
  const row = await drizzle(db).select({ title: publication.title }).from(publication).get();
  return row?.title ?? defaults.title;
}

// Admin accepts arbitrary text. Only test for the exact supported value,
// keeping the stored string and all other Admin fields out of the renderer.
export async function sourceLanguage(db: D1Database) {
  const german = await drizzle(db)
    .select({ id: publication.id })
    .from(publication)
    .where(eq(publication.locale, "de"))
    .get();
  return german ? "de" : "en";
}

// A link request only needs the current policy and the mail subject's title.
export async function memberLinkSettings(db: D1Database) {
  const row = await drizzle(db)
    .select({ title: publication.title, members_signup_access: publication.members_signup_access })
    .from(publication)
    .get();
  return row ?? { title: defaults.title, members_signup_access: defaults.members_signup_access };
}

// Only the Admin settings endpoint and the private-site gate need the code
// and feed identifier. Never include them in the public settings projection.
const privateFields = {
  is_private: publication.is_private,
  password: publication.password,
  public_hash: publication.public_hash,
};

export async function privateSiteSettings(db: D1Database) {
  const row = await drizzle(db).select(privateFields).from(publication).get();
  return row ?? { is_private: false, password: null, public_hash: null };
}

const audienceFields = {
  default_content_visibility: publication.default_content_visibility,
  default_content_visibility_tiers: publication.default_content_visibility_tiers,
};

export function defaultPostAccess(db: D1Database) {
  return drizzle(db).select(audienceFields).from(publication).get();
}

const settingsFields = {
  ...audienceFields,
  title: publication.title,
  members_signup_access: publication.members_signup_access,
  members_support_address: publication.members_support_address,
  portal_name: publication.portal_name,
  editor_default_email_recipients: publication.editor_default_email_recipients,
  comments_enabled: publication.comments_enabled,
  web_analytics: publication.web_analytics,
  description: publication.description,
  navigation: publication.navigation,
  secondary_navigation: publication.secondary_navigation,
};
// Ghost exposes the recipient mode to readers, but the saved filter can
// identify internal member segments. Only Admin receives it.
const adminFields = {
  ...settingsFields,
  timezone: publication.timezone,
  locale: publication.locale,
  // Only Admin settings may include an announcement regardless of its audience.
  announcement_content: publication.announcement_content,
  announcement_visibility: publication.announcement_visibility,
  announcement_background: publication.announcement_background,
  editor_default_email_recipients_filter: publication.editor_default_email_recipients_filter,
};
export type PublicationSettings = Pick<
  typeof publication.$inferSelect,
  keyof typeof settingsFields
>;
export type AdminPublicationSettings = Pick<
  typeof publication.$inferSelect,
  keyof typeof adminFields
>;
export type PublicationPatch = Partial<
  AdminPublicationSettings & Pick<typeof publication.$inferSelect, "is_private" | "password">
>;

export async function publicationSettings(db: D1Database): Promise<PublicationSettings> {
  const row = await drizzle(db).select(settingsFields).from(publication).get();
  return row ?? structuredClone(defaults);
}

export async function adminPublicationSettings(db: D1Database): Promise<AdminPublicationSettings> {
  const row = await drizzle(db).select(adminFields).from(publication).get();
  return (
    row ?? {
      ...structuredClone(defaults),
      timezone: defaultTimezone,
      locale: defaultLocale,
      ...announcementDefaults,
      editor_default_email_recipients_filter: defaultRecipientFilter,
    }
  );
}

// A concurrent role change must take effect before a delayed save. Only write
// supplied fields so independent edits cannot overwrite each other.
export async function updatePublicationSettings(
  binding: D1Database,
  actorId: string,
  patch: PublicationPatch,
): Promise<AdminPublicationSettings | null> {
  const db = drizzle(binding);
  const permitted = exists(
    db
      .select({ id: user.id })
      .from(user)
      .where(
        and(
          eq(user.id, actorId),
          eq(user.status, "active"),
          inArray(user.role, ["Owner", "Administrator"]),
        ),
      ),
  );
  const row = await db.update(publication).set(patch).where(permitted).returning(adminFields).get();
  return row ?? null;
}

export function staffSlug(name: string, taken = new Set<string>()) {
  const full =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 185) || "user";
  const short = full === "ghost-owner" ? full : full.split("-")[0];
  if (!taken.has(short)) return short;
  let slug = full;
  for (let i = 2; taken.has(slug); i++) slug = `${full}-${i}`;
  return slug;
}

// Ghost limits public author counts to published posts. Staff with
// post:browse also count drafts and standalone pages.
export function authorPostCount(publishedOnly = false) {
  const scope = publishedOnly ? sql`and p.type = 'post' and p.status = 'published'` : sql``;
  return sql<number>`(select count(*) from posts_authors pa
    join posts p on p.id = pa.post_id where pa.author_id = staff_user.id ${scope})`;
}

// Only call for authenticated Admin responses.
export async function staffByIds(binding: D1Database, ids: string[]) {
  const rows = await drizzle(binding)
    .select()
    .from(user)
    .where(sql`id in (select value from json_each(${JSON.stringify(ids)}))`);
  return new Map(rows.map((row) => [row.id, row]));
}

export const user = sqliteTable("staff_user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  name: text("name").notNull(),
  slug: text("slug").unique(),
  image: text("image"),
  cover_image: text(),
  bio: text(),
  website: text(),
  location: text(),
  facebook: text(),
  twitter: text(),
  threads: text(),
  bluesky: text(),
  mastodon: text(),
  tiktok: text(),
  youtube: text(),
  instagram: text(),
  linkedin: text(),
  meta_title: text(),
  meta_description: text(),
  comment_notifications: integer({ mode: "boolean" }).notNull().default(true),
  recommendation_notifications: integer({ mode: "boolean" }).notNull().default(true),
  ...timestamps,
  lastSeen: integer("last_seen", { mode: "timestamp_ms" }),
  status: text("status").notNull(),
  role: text("role").notNull(),
});

export const role = sqliteTable("staff_role", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export function listRoles(db: D1Database) {
  // Preserve fixture order, including integration roles, across requests.
  return drizzle(db)
    .select({
      id: role.id,
      name: role.name,
      description: role.description,
      created_at: role.createdAt,
      updated_at: role.createdAt,
    })
    .from(role)
    .orderBy(sql`rowid`);
}

export const invite = sqliteTable("staff_invite", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  role: text("role")
    .notNull()
    .references(() => role.name),
  digest: text("digest").notNull().unique(),
  status: text("status", { enum: ["pending", "sent"] }).notNull(),
  expires: integer("expires").notNull(),
  ...timestamps,
});

// Never replace a link after its recipient has already joined or its sender
// has lost the role used to authorize the request.
export async function reserveStaffInvite(
  db: D1Database,
  sender: { id: AdminActor; role: string },
  pending: Pick<typeof invite.$inferSelect, "id" | "email" | "role" | "digest" | "expires">,
) {
  const permitted =
    typeof sender.id === "string"
      ? "EXISTS (SELECT 1 FROM staff_user WHERE id = ?7 AND role = ?8 AND status = 'active')"
      : `?3 IN ('Author','Contributor','Editor','Super Editor') AND EXISTS
       (SELECT 1 FROM api_keys WHERE id = ?7 AND integration_id = ?8 AND type = 'admin'
       AND role_id = (SELECT id FROM staff_role WHERE name = 'Admin Integration'))`;
  const result = await db
    .prepare(`INSERT INTO staff_invite
    (id, email, role, digest, expires, status, created_at, updated_at)
    SELECT ?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?6
    WHERE NOT EXISTS (SELECT 1 FROM staff_user WHERE email = ?2)
      AND ${permitted}
    ON CONFLICT(email) DO UPDATE SET id = excluded.id, role = excluded.role,
      digest = excluded.digest, expires = excluded.expires, status = 'pending',
      created_at = excluded.created_at, updated_at = excluded.updated_at`)
    .bind(
      pending.id,
      pending.email,
      pending.role,
      pending.digest,
      pending.expires,
      Date.now(),
      typeof sender.id === "string" ? sender.id : sender.id.keyId,
      typeof sender.id === "string" ? sender.role : sender.id.integrationId,
    )
    .run();
  return result.meta.changes === 1;
}

// Recheck the token in the same D1 batch as both Better Auth inserts. If a
// replacement, revocation or another acceptance won during password hashing,
// the SELECTs insert nothing. A failed credential insert rolls everything back.
export async function acceptStaffInvite(
  db: D1Database,
  digest: string,
  person: { name: string; slug: string; passwordHash: string },
) {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  const now = Date.now();
  const [created] = await db.batch([
    db
      .prepare(`INSERT INTO staff_user
      (id, name, slug, email, email_verified, created_at, updated_at, status, role)
      SELECT ?1, ?2, ?3, email, 1, ?4, ?4, 'active', role FROM staff_invite
      WHERE digest = ?5 AND status = 'sent' AND expires >= ?4`)
      .bind(id, person.name, person.slug, now, digest),
    db
      .prepare(`INSERT INTO staff_account
      (id, user_id, account_id, provider_id, created_at, updated_at, password)
      SELECT ?1, id, id, 'credential', ?2, ?2, ?3 FROM staff_user WHERE id = ?4`)
      .bind(crypto.randomUUID(), now, person.passwordHash, id),
    db
      .prepare(`DELETE FROM staff_invite WHERE digest = ?1
      AND EXISTS (SELECT 1 FROM staff_user WHERE id = ?2)`)
      .bind(digest, id),
  ]);
  return created.meta.changes === 1;
}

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
