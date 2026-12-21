import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { hooks } from "./integration-tables";
import { canManage, integrationPermission, randomHex, type AdminActor } from "./api-keys";

const { target_key: _key, revision, ...fields } = getTableColumns(hooks);
export type Webhook = Omit<typeof hooks.$inferSelect, "target_key" | "revision">;
export type WebhookTarget = Webhook & { revision: number };
export type WebhookInput = Pick<Webhook, "event" | "target_url" | "integration_id"> &
  Partial<Pick<Webhook, "name" | "secret" | "api_version">>;

export class WebhookInputError extends Error {
  constructor(readonly code: "duplicate" | "integration" | "forbidden") {
    super(code);
  }
}

function writeError(error: unknown): never {
  if (error instanceof Error) {
    const message = error.message + " " + String(error.cause);
    if (message.includes("UNIQUE constraint failed: webhooks.event, webhooks.target_key"))
      throw new WebhookInputError("duplicate");
    if (message.includes("FOREIGN KEY constraint failed"))
      throw new WebhookInputError("integration");
  }
  throw error;
}

export function listWebhooks(binding: D1Database, staffId: string, integrationId?: string) {
  return drizzle(binding)
    .select(fields)
    .from(hooks)
    .where(
      and(
        canManage(staffId),
        integrationId === undefined ? undefined : eq(hooks.integration_id, integrationId),
      ),
    )
    .orderBy(sql`rowid`)
    .all();
}

export async function addWebhook(binding: D1Database, actor: AdminActor, input: WebhookInput) {
  const now = new Date().toISOString();
  const integrationId = typeof actor === "string" ? input.integration_id : actor.integrationId;
  const allowed = typeof actor === "string" ? canManage(actor) : integrationPermission(actor);
  const row = await drizzle(binding)
    .insert(hooks)
    .select(sql`select ${randomHex(12)}, ${input.event}, ${input.target_url}, ${input.name ?? null},
      ${input.secret ?? null}, ${input.api_version ?? "v6.85"}, ${integrationId},
      null, null, null, ${now}, ${now}, ${input.target_url.toLowerCase()}, 1 where ${allowed}`)
    .returning(fields)
    .get()
    .catch(writeError);
  if (!row) throw new WebhookInputError("forbidden");
  return row;
}

// Ghost distinguishes an unknown ID from a different integration's hook.
// Read only its existence alongside the conditional write in one snapshot.
function match(db: DrizzleD1Database, actor: AdminActor, id: string) {
  const scope =
    typeof actor === "string"
      ? canManage(actor)
      : and(integrationPermission(actor), eq(hooks.integration_id, actor.integrationId));
  return {
    exists: db.select({ id: hooks.id }).from(hooks).where(eq(hooks.id, id)),
    where: and(eq(hooks.id, id), scope),
  };
}

export async function editWebhook(
  binding: D1Database,
  actor: AdminActor,
  id: string,
  patch: Partial<Omit<WebhookInput, "integration_id">>,
) {
  const db = drizzle(binding);
  const { exists, where } = match(db, actor, id);
  const [found, saved] = await db
    .batch([
      exists,
      db
        .update(hooks)
        .set({
          event: patch.event,
          target_url: patch.target_url,
          target_key: patch.target_url?.toLowerCase(),
          name: patch.name,
          secret: patch.secret,
          api_version: patch.api_version,
          updated_at: new Date().toISOString(),
          revision: sql`${revision} + 1`,
        })
        .where(where)
        .returning(fields),
    ])
    .catch(writeError);
  if (found.length && !saved.length) throw new WebhookInputError("forbidden");
  return saved.at(0) ?? null;
}

export async function deleteWebhook(binding: D1Database, actor: AdminActor, id: string) {
  const db = drizzle(binding);
  const { exists, where } = match(db, actor, id);
  const [found, deleted] = await db.batch([
    exists,
    db.delete(hooks).where(where).returning({ id: hooks.id }),
  ]);
  if (found.length && !deleted.length) throw new WebhookInputError("forbidden");
  return deleted.length > 0;
}

export function findWebhooksByEvent(binding: D1Database, event: string) {
  return drizzle(binding)
    .select({ ...fields, revision })
    .from(hooks)
    .where(eq(hooks.event, event))
    .orderBy(sql`rowid`)
    .all();
}

function currentTarget(hook: WebhookTarget) {
  return and(eq(hooks.id, hook.id), eq(revision, hook.revision));
}

export async function isWebhookCurrent(binding: D1Database, hook: WebhookTarget) {
  const row = await drizzle(binding)
    .select({ id: hooks.id })
    .from(hooks)
    .where(currentTarget(hook))
    .get();
  return !!row;
}

export async function recordWebhookResult(
  binding: D1Database,
  hook: WebhookTarget,
  status: number | null,
  error: string | null = null,
) {
  const db = drizzle(binding);
  // Configuration edits invalidate in-flight responses, including 410s.
  // Other deliveries to the same configuration leave the revision intact.
  const now = new Date().toISOString();
  const result = await (
    status === 410
      ? db.delete(hooks)
      : db.update(hooks).set({
          last_triggered_at: now,
          last_triggered_status: status === null ? null : String(status),
          last_triggered_error: error,
          updated_at: now,
        })
  )
    .where(currentTarget(hook))
    .run();
  return result.meta.changes > 0;
}
