import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { role, user } from "./staff";
import { hooks, integrations } from "./integration-tables";

const keys = sqliteTable("api_keys", {
  id: text().primaryKey(),
  type: text({ enum: ["content", "admin"] }).notNull(),
  secret: text().notNull(),
  role_id: text().references(() => role.id),
  integration_id: text().references(() => integrations.id, { onDelete: "cascade" }),
  user_id: text().references(() => user.id, { onDelete: "cascade" }),
  last_seen_at: text(),
  last_seen_version: text(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

type ApiKey = typeof keys.$inferSelect;
type Integration = typeof integrations.$inferSelect & { api_keys?: ApiKey[] };
export type IntegrationInput = {
  name: string;
  description?: string | null;
  icon_image?: string | null;
};
export type AdminActor = string | { integrationId: string; keyId: string };

const adminRole = sql`(select id from staff_role where name = 'Admin Integration')`;

export function integrationPermission(actor: Exclude<AdminActor, string>) {
  return sql`exists (select 1 from api_keys where id = ${actor.keyId}
    and integration_id = ${actor.integrationId} and type = 'admin' and role_id = ${adminRole})`;
}

export function canManage(actorId: string) {
  return sql`exists (select 1 from staff_user where id = ${actorId}
    and status = 'active' and role in ('Owner', 'Administrator'))`;
}

export function randomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// Only for signature verification. Resolve the current staff account and
// role on every lookup, even if a previous request used the same key.
export async function lookupApiKey(binding: D1Database, id: string) {
  const row = await drizzle(binding)
    .select({
      id: keys.id,
      type: keys.type,
      secret: keys.secret,
      user_id: keys.user_id,
      integration_id: keys.integration_id,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        lastSeen: user.lastSeen,
      },
    })
    .from(keys)
    .leftJoin(user, eq(keys.user_id, user.id))
    .where(
      and(eq(keys.id, id), sql`(api_keys.type = 'content' or api_keys.role_id = ${adminRole})`),
    )
    .get();
  if (!row || (row.user_id !== null && row.user?.status !== "active")) return null;
  return row;
}

// The Content API distinguishes a known key of the wrong type from an
// unknown one. Never return any key material from this lookup.
export function lookupContentKeyType(binding: D1Database, secret: string) {
  return binding
    .prepare(`select 'content' as type from content_key where value = ?1
    union all select type from api_keys where secret = ?1 limit 1`)
    .bind(secret)
    .first<"content" | "admin">("type");
}

// updateUserLastSeen runs after successful authentication, including for a
// staff token. Recheck the interval so a late write cannot move it backwards.
export async function recordStaffActivity(binding: D1Database, id: string, lastSeen: Date | null) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 3_600_000);
  if (lastSeen && lastSeen > cutoff) return;
  await drizzle(binding)
    .update(user)
    .set({ lastSeen: now, updatedAt: now })
    .where(
      and(
        eq(user.id, id),
        eq(user.status, "active"),
        or(isNull(user.lastSeen), lte(user.lastSeen, cutoff)),
      ),
    );
}

// The caller resolves "me" and checks self-only access. Never accept a
// separate target user. Concurrent first reads return the same credential.
export async function staffToken(binding: D1Database, actorId: string, rotate = false) {
  const db = drizzle(binding);
  const now = new Date().toISOString();
  const active = sql`exists (select 1 from staff_user where id = ${actorId} and status = 'active')`;
  const issue = db.insert(keys).select(sql`select
    ${randomHex(12)}, 'admin', ${randomHex(32)}, ${adminRole}, null, ${actorId},
    null, null, ${now}, ${now} where ${active}`);
  const [, saved] = await db.batch([
    rotate
      ? issue.onConflictDoUpdate({
          target: keys.user_id,
          set: { secret: sql`excluded.secret`, updated_at: now },
        })
      : issue.onConflictDoNothing({ target: keys.user_id }),
    db
      .select()
      .from(keys)
      .where(and(eq(keys.user_id, actorId), active)),
  ]);
  return saved.at(0) ?? null;
}

function integrationKeys(db: DrizzleD1Database, actorId: string, id?: string) {
  return db
    .select()
    .from(keys)
    .where(
      and(
        id === undefined ? sql`integration_id is not null` : eq(keys.integration_id, id),
        canManage(actorId),
      ),
    )
    .orderBy(sql`rowid`);
}

// Ghost prefixes the Admin secret only in the integration serializer.
function withKeys(rows: Integration[], related: ApiKey[]) {
  const results = new Map(rows.map((row) => [row.id, { ...row, api_keys: [] as ApiKey[] }]));
  for (const key of related) {
    const parent = results.get(key.integration_id!);
    parent?.api_keys.push(
      key.type === "admin" ? { ...key, secret: `${key.id}:${key.secret}` } : key,
    );
  }
  return Array.from(results.values());
}

async function readIntegrations(
  binding: D1Database,
  actorId: string,
  includeKeys: boolean,
  id?: string,
): Promise<Integration[]> {
  const db = drizzle(binding);
  const query = db
    .select()
    .from(integrations)
    .where(and(canManage(actorId), id === undefined ? undefined : eq(integrations.id, id)))
    .orderBy(sql`rowid`);
  if (!includeKeys) return query;
  const [rows, related] = await db.batch([query, integrationKeys(db, actorId, id)]);
  return withKeys(rows, related);
}

export function listIntegrations(binding: D1Database, actorId: string, includeKeys = false) {
  return readIntegrations(binding, actorId, includeKeys);
}

export async function getIntegration(
  binding: D1Database,
  actorId: string,
  id: string,
  includeKeys = false,
) {
  const rows = await readIntegrations(binding, actorId, includeKeys, id);
  return rows.at(0) ?? null;
}

export async function addIntegration(
  binding: D1Database,
  actorId: string,
  input: IntegrationInput,
) {
  const db = drizzle(binding);
  const now = new Date().toISOString();
  const id = randomHex(12);
  const name = input.name.trim();
  const base =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 185) || "integration";
  const slug = sql`(with recursive candidate(n, slug) as (
    select 1, ${base} union all
    select n + 1, ${base} || '-' || (n + 1) from candidate
    where exists (select 1 from integrations where integrations.slug = candidate.slug)
    ) select slug from candidate order by n desc limit 1)`;
  // Generate both credentials only for the newly inserted parent. If either
  // insert fails, D1 rolls back the integration and its other key together.
  const [rows, related] = await db.batch([
    db
      .insert(integrations)
      .select(sql`select ${id}, 'custom', ${name}, ${slug},
      ${input.icon_image ?? null}, ${input.description ?? null}, ${now}, ${now}
      where ${canManage(actorId)}`)
      .returning(),
    db
      .insert(keys)
      .select(sql`
      select ${randomHex(12)}, 'content', ${randomHex(13)}, null, ${id}, null, null, null,
        ${now}, ${now} where changes() = 1
      union all select ${randomHex(12)}, 'admin', ${randomHex(32)}, ${adminRole}, ${id},
        null, null, null, ${now}, ${now} where changes() = 1`)
      .returning(),
  ]);
  return withKeys(rows, related).at(0) ?? null;
}

export async function editIntegration(
  binding: D1Database,
  actorId: string,
  id: string,
  patch: Partial<IntegrationInput> & { webhooks?: never[] },
) {
  const db = drizzle(binding);
  // Omission preserves the relation. An explicit [] removes every hook
  // on this integration in the same transaction as the metadata edit.
  const clear =
    patch.webhooks?.length === 0
      ? [db.delete(hooks).where(and(eq(hooks.integration_id, id), canManage(actorId)))]
      : [];
  const [rows, related] = await db.batch([
    db
      .update(integrations)
      .set({
        name: patch.name?.trim(),
        icon_image: patch.icon_image,
        description: patch.description,
        updated_at: new Date().toISOString(),
      })
      .where(and(eq(integrations.id, id), canManage(actorId)))
      .returning(),
    integrationKeys(db, actorId, id),
    ...clear,
  ]);
  return withKeys(rows, related).at(0) ?? null;
}

export async function refreshIntegrationKey(
  binding: D1Database,
  actorId: string,
  id: string,
  keyId: string,
) {
  const db = drizzle(binding);
  // Check both identifiers. A different integration's key or a staff token
  // must never be rotated through this endpoint.
  const [changed, rows, related] = await db.batch([
    db
      .update(keys)
      .set({
        secret: sql`case type when 'admin' then ${randomHex(32)} else ${randomHex(13)} end`,
        updated_at: new Date().toISOString(),
      })
      .where(and(eq(keys.id, keyId), eq(keys.integration_id, id), canManage(actorId)))
      .returning({ id: keys.id }),
    db.select().from(integrations).where(eq(integrations.id, id)),
    integrationKeys(db, actorId, id),
  ]);
  return changed.length ? withKeys(rows, related)[0] : null;
}

export async function deleteIntegration(binding: D1Database, actorId: string, id: string) {
  const result = await drizzle(binding)
    .delete(integrations)
    .where(and(eq(integrations.id, id), canManage(actorId)))
    .run();
  // D1 counts cascaded key deletions as well as the parent.
  return result.meta.changes > 0;
}
