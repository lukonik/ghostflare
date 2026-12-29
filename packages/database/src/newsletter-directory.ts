import type { D1Database } from "@cloudflare/workers-types";
import { and, asc, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { compileContentFilter, ContentQueryError, type DirectoryBrowse } from "./content-query";

// Keep the existing member and Admin directory shape. The Content API
// reads its additional sender and timestamp columns explicitly below.
export const newsletters = sqliteTable("newsletters", {
  id: text().primaryKey(),
  uuid: text().notNull(),
  name: text().notNull(),
  slug: text().notNull(),
  description: text(),
  status: text({ enum: ["active", "archived"] })
    .notNull()
    .default("active"),
  visibility: text().notNull().default("members"),
  subscribe_on_signup: integer({ mode: "boolean" }).notNull(),
  sort_order: integer().notNull(),
});

const fields = {
  id: newsletters.id,
  uuid: newsletters.uuid,
  name: newsletters.name,
  description: newsletters.description,
  slug: newsletters.slug,
  sender_email: sql<string | null>`newsletters.sender_email`,
  subscribe_on_signup: newsletters.subscribe_on_signup,
  visibility: newsletters.visibility,
  sort_order: newsletters.sort_order,
  created_at: sql<string>`strftime('%Y-%m-%dT%H:%M:%fZ', newsletters.created_at)`,
  updated_at: sql<string>`strftime('%Y-%m-%dT%H:%M:%fZ', newsletters.updated_at)`,
};

// Portal needs the same public fields as Content, but keeps its full active
// directory and existing order even when there are more than 100 newsletters.
export function listPortalNewsletters(binding: D1Database) {
  return drizzle(binding)
    .select(fields)
    .from(newsletters)
    .where(eq(newsletters.status, "active"))
    .orderBy(newsletters.sort_order, newsletters.id)
    .all();
}

function fieldName(key: string) {
  return key.toLowerCase().replace(/^newsletters\./, "");
}

function column(key: string) {
  const name = fieldName(key);
  if (!Object.hasOwn(fields, name)) return;
  // The member directory enforces case-insensitive unique names. Ghost's
  // SQLite Content queries use binary name comparisons and ordering.
  if (name === "name") return sql`newsletters.name collate binary`;
  return sql`newsletters.${sql.identifier(name)}`;
}

const publicOrderFields = Object.keys(fields).map((field) => "newsletters." + field);

function ordering(text?: string | null) {
  if (text && text.length > 1024) throw new ContentQueryError("FILTER_UNSUPPORTED");
  // Bookshelf keeps the last direction for a repeated column.
  const order = new Map<string, SQL>();
  let explicit = false;
  for (const clause of text?.split(",") ?? []) {
    const parts = clause.trim().toLowerCase().split(/\s+/);
    const [key, direction] = parts;
    // The Content guard accepts suffixes of public attributes. A surviving
    // clause suppresses the model default even if Bookshelf cannot sort it.
    if (!key || !publicOrderFields.some((field) => field.endsWith(key))) continue;
    explicit = true;
    if (parts.length !== 2) continue;
    const field = column(key);
    if (field && (direction === "asc" || direction === "desc")) {
      order.set(fieldName(key), direction === "asc" ? asc(field) : desc(field));
    }
  }
  return explicit
    ? [...order.values(), sql`newsletters.rowid`]
    : [newsletters.sort_order, sql`newsletters.created_at`, newsletters.id];
}

export async function browseContentNewsletters(
  binding: D1Database,
  { page, limit, filter, order }: DirectoryBrowse,
) {
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Invalid page or limit");
  }
  // Ghost keeps the requested page number in metadata, even beyond
  // SQLite's integer range. Only the empty page's offset needs a bound.
  const offset = Math.min((page - 1) * limit, Number.MAX_SAFE_INTEGER);

  const compiled = filter
    ? compileContentFilter(filter, {
        withheld: (key) => !Object.hasOwn(fields, fieldName(key)),
        column,
      })
    : undefined;
  // Apply the active constraint outside all user-controlled predicates.
  // The count and the page share one snapshot, even past the last page.
  const where = and(eq(newsletters.status, "active"), compiled?.condition);
  const db = drizzle(binding);
  const [rows, [summary]] = await db.batch([
    db
      .select(fields)
      .from(newsletters)
      .where(where)
      .orderBy(...ordering(order))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(newsletters).where(where),
  ]);
  return { newsletters: rows, total: summary.total };
}
