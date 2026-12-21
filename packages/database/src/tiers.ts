import { integrationPermission, type AdminActor } from "./api-keys";
import type { D1Database } from "@cloudflare/workers-types";
import { and, eq, getTableColumns, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const tiers = sqliteTable("tiers", {
  id: text().primaryKey(),
  name: text().notNull(),
  slug: text().notNull(),
  type: text({ enum: ["free", "paid"] }).notNull(),
  active: integer({ mode: "boolean" }).notNull(),
  visibility: text({ enum: ["public", "none"] }).notNull(),
  description: text(),
  welcome_page_url: text(),
  benefits: text({ mode: "json" }).$type<string[]>().notNull(),
  trial_days: integer().notNull(),
  currency: text(),
  monthly_price: integer(),
  yearly_price: integer(),
  created_at: text().notNull(),
  updated_at: text(),
});

export const grants = sqliteTable("member_tiers", {
  member: text("member_uuid").primaryKey(),
  tier: text("tier_id").notNull(),
  granted_at: text().notNull(),
});

const links = sqliteTable("posts_tiers", {
  postId: text("post_id").notNull(),
  tierId: text("tier_id").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

export type Tier = typeof tiers.$inferSelect;
export type TierInput = Partial<Omit<Tier, "id" | "created_at" | "updated_at">>;
export class TierInputError extends Error {}

export function tierWriteError(error: unknown): never {
  if (error instanceof Error) {
    const message = error.message + " " + String(error.cause);
    for (const reason of ["Unknown paid tier", "Cannot use archived Tiers"]) {
      if (message.includes(reason)) throw new TierInputError(reason);
    }
    if (message.includes("UNIQUE constraint failed: member_user.email"))
      throw new TierInputError("Member already exists");
  }
  throw error;
}

export function listTiers(binding: D1Database, includeArchived = false) {
  return drizzle(binding)
    .select()
    .from(tiers)
    .where(includeArchived ? undefined : eq(tiers.active, true))
    .orderBy(sql`rowid`)
    .all();
}

export async function getTier(binding: D1Database, id: string) {
  return (await drizzle(binding).select().from(tiers).where(eq(tiers.id, id)).get()) ?? null;
}

function price(value: number | null | undefined, fallback: number) {
  if (value == null || value === 0) return fallback;
  if (!Number.isSafeInteger(value)) throw new TierInputError("Tier prices must be an integer.");
  if (value < 0) throw new TierInputError("Tier prices must not be negative");
  if (value > 9999999999) throw new TierInputError("Tier prices may not exceed 999999.99");
  return value;
}

function fields(input: TierInput, current?: Tier) {
  const {
    name,
    description,
    welcome_page_url,
    benefits = [],
    trial_days = 0,
    visibility = "public",
    active = true,
  } = { ...current, ...input };
  if (typeof name !== "string" || !name.trim() || name.length > 191)
    throw new TierInputError("Tier name must be a string with a maximum of 191 characters");
  if (description != null && (typeof description !== "string" || description.length > 191))
    throw new TierInputError("Tier description must be a string with a maximum of 191 characters");
  if (welcome_page_url != null && typeof welcome_page_url !== "string")
    throw new TierInputError("Tier Welcome Page URL must be a string");
  if (!Array.isArray(benefits) || !benefits.every((item) => typeof item === "string"))
    throw new TierInputError("Tier benefits must be a list of strings");
  if (visibility !== "public" && visibility !== "none")
    throw new TierInputError('Tier visibility must be either "public" or "none"');
  if (typeof active !== "boolean") throw new TierInputError("Invalid tier status");
  if (!Number.isSafeInteger(trial_days) || trial_days < 0)
    throw new TierInputError("Tier trials must be an integer greater than 0");

  const metadata = {
    name,
    description: description || null,
    welcome_page_url: welcome_page_url || null,
    benefits,
    trial_days,
    visibility,
    active,
  };
  if (current?.type === "free") {
    if (trial_days) throw new TierInputError("Free Tiers cannot have a trial");
    if (input.currency || input.monthly_price || input.yearly_price)
      throw new TierInputError("Cannot set pricing for free tiers");
    return { ...metadata, currency: null, monthly_price: null, yearly_price: null };
  }
  const currency = input.currency || current?.currency;
  if (typeof currency !== "string" || !/^[a-z]{3}$/i.test(currency))
    throw new TierInputError("Tier currency must be a 3 letter ISO currency code");
  return {
    ...metadata,
    currency: currency.toUpperCase(),
    monthly_price: price(input.monthly_price, current?.monthly_price ?? 500),
    yearly_price: price(input.yearly_price, current?.yearly_price ?? 5000),
  };
}

function canEditTiers(actorId: AdminActor) {
  if (typeof actorId !== "string") return integrationPermission(actorId);
  return sql`exists (select 1 from staff_user where id = ${actorId}
    and status = 'active' and role in ('Owner', 'Administrator'))`;
}

export async function addTier(binding: D1Database, input: TierInput, actorId: AdminActor) {
  if (input.type === "free") throw new TierInputError("Cannot create free Tier");
  const row = fields(input);
  if (input.slug != null && typeof input.slug !== "string")
    throw new TierInputError("Invalid tier slug");
  const base =
    (input.slug || row.name)
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 185) || "tier";
  // Allocate the first available suffix in the INSERT, including archived
  // names. Two concurrent requests cannot claim the same slug.
  const slug = sql`(with recursive candidate(n, slug) as (
    select 1, ${base} union all
    select n + 1, ${base} || '-' || (n + 1) from candidate
    where exists (select 1 from tiers where tiers.slug = candidate.slug)
    ) select slug from candidate order by n desc limit 1)`;
  const saved = await drizzle(binding)
    .insert(tiers)
    .select(sql`select
    lower(hex(randomblob(12))), ${row.name}, ${slug}, 'paid', 1, ${row.visibility},
    ${row.description}, ${row.welcome_page_url}, ${JSON.stringify(row.benefits)}, ${row.trial_days},
    ${row.currency}, ${row.monthly_price}, ${row.yearly_price}, ${new Date().toISOString()}, null
    where ${canEditTiers(actorId)}`)
    .returning()
    .get();
  return saved ?? null;
}

export async function editTier(
  binding: D1Database,
  id: string,
  input: TierInput,
  actorId: AdminActor,
) {
  const current = await getTier(binding, id);
  if (!current) return null;
  const updated_at = new Date(
    Math.max(Date.now(), Date.parse(current.updated_at ?? current.created_at) + 1),
  ).toISOString();
  const saved = await drizzle(binding)
    .update(tiers)
    .set({ ...fields(input, current), updated_at })
    .where(and(eq(tiers.id, id), sql`updated_at is ${current.updated_at}`, canEditTiers(actorId)))
    .returning()
    .get();
  return saved ?? null;
}

export function canEditMembers(actorId: AdminActor) {
  if (typeof actorId !== "string") return integrationPermission(actorId);
  return sql`exists (select 1 from staff_user where id = ${actorId}
    and status = 'active' and role in ('Owner', 'Administrator', 'Super Editor'))`;
}

export function memberGrant(db: DrizzleD1Database, person: SQL, ids: string[]) {
  if (ids.length > 1) throw new TierInputError("A member cannot have more than one Product");
  const target = ids[0];
  if (!ids.length) return db.delete(grants).where(sql`member_uuid = (${person})`);
  if (typeof target !== "string" || !target) throw new TierInputError("Unknown paid tier");
  return db
    .insert(grants)
    .select(sql`select uuid, ${target}, ${new Date().toISOString()}
        from (${person}) where true`)
    .onConflictDoUpdate({
      target: grants.member,
      set: { tier: target, granted_at: sql`excluded.granted_at` },
      setWhere: sql`tier_id != ${target}`,
    });
}

export function tierRows(db: DrizzleD1Database, ids: SQLWrapper | string) {
  return db
    .select({ postId: links.postId, tier: getTableColumns(tiers) })
    .from(links)
    .innerJoin(tiers, eq(tiers.id, links.tierId))
    .where(typeof ids === "string" ? eq(links.postId, ids) : inArray(links.postId, ids))
    .orderBy(links.postId, links.sortOrder);
}

export function withTiers<T extends { id: string }>(
  posts: T[],
  rows: Awaited<ReturnType<typeof tierRows>>,
) {
  const byPost = new Map<string, Tier[]>();
  for (const { postId, tier } of rows) {
    const list = byPost.get(postId) ?? [];
    list.push(tier);
    byPost.set(postId, list);
  }
  return posts.map((post) => ({ ...post, tiers: byPost.get(post.id) ?? [] }));
}

export function insertTiers(db: DrizzleD1Database, id: string, ids: string[], guard: SQL) {
  // Post.onSaving removes the free tier. Unknown IDs must still fail the
  // foreign key so we never silently save a different selection.
  return db.insert(links).select(sql`select ${id}, value, key
    from json_each(${JSON.stringify([...new Set(ids)])}) where ${guard}
    and not exists (select 1 from tiers where id = value and type = 'free')`);
}

export function replaceTiers(db: DrizzleD1Database, id: string, ids: string[], guard: SQL) {
  return [
    db.delete(links).where(and(eq(links.postId, id), guard)),
    insertTiers(db, id, ids, guard),
  ] as const;
}
