import type { D1Database } from "@cloudflare/workers-types";
import { asc, count, desc, eq, getTableColumns, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import {
  compileContentFilter,
  ContentQueryError,
  parseContentFilter,
  type DirectoryBrowse,
} from "./content-query";

const recommendations = sqliteTable("recommendations", {
  id: text().primaryKey(),
  title: text().notNull(),
  description: text(),
  excerpt: text(),
  featured_image: text(),
  favicon: text(),
  url: text().notNull(),
  one_click_subscribe: integer({ mode: "boolean" }).notNull(),
  created_at: text().notNull(),
  updated_at: text(),
});

const fields = getTableColumns(recommendations);
const orderFields = {
  title: fields.title,
  description: fields.description,
  excerpt: fields.excerpt,
  one_click_subscribe: fields.one_click_subscribe,
  created_at: fields.created_at,
  updated_at: fields.updated_at,
  "count.clicks": sql`count__clicks`,
  "count.subscribers": sql`count__subscribers`,
};

export class RecommendationOrderError extends Error {
  constructor(
    readonly index: number,
    readonly problem: "field" | "direction",
    readonly value: string,
  ) {
    const choices = problem === "field" ? Object.keys(orderFields) : ["asc", "desc"];
    super(`order.${index}.${problem} must be one of ${choices.join(", ")}`);
  }
}

function ordering(order?: string | null) {
  if (order && order.length > 1024) throw new ContentQueryError("FILTER_UNSUPPORTED");
  const columns: SQL[] = [];
  let clicks = false;
  let subscribers = false;
  for (const [index, clause] of (order || "created_at").split(",").entries()) {
    // The controller splits on a single space and defaults each direction to desc.
    const [key, direction = "desc"] = clause.trim().split(" ");
    if (!Object.hasOwn(orderFields, key)) throw new RecommendationOrderError(index, "field", key);
    if (direction !== "asc" && direction !== "desc")
      throw new RecommendationOrderError(index, "direction", direction);
    const field = orderFields[key as keyof typeof orderFields];
    columns.push(direction === "asc" ? asc(field) : desc(field));
    if (key === "count.clicks") clicks = true;
    if (key === "count.subscribers") subscribers = true;
  }
  return { columns, clicks, subscribers };
}

const aliases = new Map([
  ["featuredImage", "featured_image"],
  ["oneClickSubscribe", "one_click_subscribe"],
  ["createdAt", "created_at"],
  ["updatedAt", "updated_at"],
]);

function column(key: string) {
  const name = aliases.get(key) ?? key.toLowerCase().replace(/^recommendations\./, "");
  if (Object.hasOwn(fields, name)) return sql`recommendations.${sql.identifier(name)}`;
}

function publicUrl(value: string | null) {
  if (value === null) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {
    // Invalid stored URLs invalidate the whole recommendation.
  }
}

type Row = typeof recommendations.$inferSelect & {
  clicks: number | null;
  subscribers: number | null;
};

function serialize({ clicks, subscribers, ...row }: Row) {
  if (!row.title || row.title.length > 2000 || (row.description?.length ?? 0) > 200) return;
  const url = publicUrl(row.url);
  const favicon = publicUrl(row.favicon);
  const featured_image = publicUrl(row.featured_image);
  if (!url || favicon === undefined || featured_image === undefined) return;
  const excerpt = row.excerpt || null;
  return {
    ...row,
    description: row.description || null,
    excerpt: excerpt && excerpt.length > 2000 ? excerpt.slice(0, 1997) + "..." : excerpt,
    featured_image,
    favicon,
    url,
    ...(clicks !== null || subscribers !== null
      ? {
          count: {
            ...(clicks !== null && { clicks }),
            ...(subscribers !== null && { subscribers }),
          },
        }
      : {}),
  };
}

export async function recordRecommendationClick(
  binding: D1Database,
  id: string,
  member: { uuid: string; sessionId: string } | null,
) {
  const db = drizzle(binding);
  const row = await db.select().from(recommendations).where(eq(recommendations.id, id)).get();
  if (!row || !serialize({ ...row, clicks: null, subscribers: null })) return false;

  // Resolve the profile inside the write. A session that ended since the
  // request began leaves the public click anonymous. A removed entry gets no click.
  const viewer = member
    ? sql`(select p.id from member_profile p join member_session s on s.user_id = p.uuid
        where p.uuid = ${member.uuid} and s.id = ${member.sessionId} and s.expires_at > ${Date.now()})`
    : sql`null`;
  const result = await db.run(sql`insert into recommendation_click_events
    (id, recommendation_id, member_id, created_at)
    select lower(hex(randomblob(12))), id, ${viewer}, current_timestamp
    from recommendations where id = ${id}`);
  return result.meta.changes === 1;
}

export async function browseContentRecommendations(
  binding: D1Database,
  { page, limit, filter, order }: DirectoryBrowse,
) {
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 0 ||
    limit > 100
  )
    throw new RangeError("Invalid page or limit");
  // For zero values the service substitutes its own page and limit for the
  // query. The controller keeps the requested numbers in pagination metadata.
  const size = limit || 15;
  const offset = Math.min(((page || 1) - 1) * size, Number.MAX_SAFE_INTEGER);
  const parsed = typeof filter === "string" && filter ? parseContentFilter(filter) : filter;
  const { columns, clicks, subscribers } = ordering(order);
  const where = parsed
    ? compileContentFilter(parsed, { withheld: () => false, column }).condition
    : undefined;
  const db = drizzle(binding);
  // The public endpoint ignores include. Sorting by a count projects only
  // that aggregate, with no event or member identifiers in the result.
  const [rows, [summary]] = await db.batch([
    db
      .select({
        ...fields,
        created_at: sql<string>`strftime('%Y-%m-%dT%H:%M:%S.000Z', recommendations.created_at)`,
        updated_at: sql<
          string | null
        >`strftime('%Y-%m-%dT%H:%M:%S.000Z', recommendations.updated_at)`,
        clicks: clicks
          ? sql<number>`(select count(*) from recommendation_click_events
              where recommendation_id = recommendations.id)`.as("count__clicks")
          : sql<null>`null`.as("count__clicks"),
        subscribers: subscribers
          ? sql<number>`(select count(*) from recommendation_subscribe_events
              where recommendation_id = recommendations.id)`.as("count__subscribers")
          : sql<null>`null`.as("count__subscribers"),
      })
      .from(recommendations)
      .where(where)
      .orderBy(...columns, sql`recommendations.rowid`)
      .limit(size)
      .offset(offset),
    // Ghost counts the full directory even for a filtered or past-end page.
    db.select({ total: count() }).from(recommendations),
  ]);
  // Ghost drops invalid entities after paging without filling the empty slots.
  return {
    recommendations: rows.map(serialize).filter((row) => row !== undefined),
    total: summary.total,
  };
}
