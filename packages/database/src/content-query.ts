// This ambient declaration must follow the source export into consuming projects.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./nql-lang.d.ts" />
import { parse, type Expression, type Predicate, type Scalar } from "@tryghost/nql-lang";
import { and, asc, desc, not, or, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { slugColumn } from "./authors";
import { sharingFields } from "./sharing";

export type ListingQuery = {
  filter?: string | string[] | null;
  order?: string | null;
};

export type ContentBrowse = ListingQuery & { page: number; limit: number; body?: boolean };

export class ContentQueryError extends Error {
  constructor(
    readonly code:
      | "FILTER_SYNTAX"
      | "FILTER_UNSUPPORTED"
      | "SQLITE_ERROR"
      | "FILTER_KEY_REFUSED"
      | "ORDER_RESTRICTED",
    message = code === "SQLITE_ERROR" ? "Could not understand request." : "Error parsing filter",
  ) {
    super(message);
  }
}

type Listing = "admin" | "pages" | "posts" | "contentPosts";
const adminRestricted = ["password", "token", "gift_link_token", "secret"];

// Ghost resolves unqualified order names by suffix and checks every
// segment of a qualified name. No client-supplied identifier reaches SQL.
export function isRestrictedAdminOrderField(field: string) {
  const name = field.toLowerCase();
  if (!name) return false;
  return name.includes(".")
    ? name.split(".").some((part) => adminRestricted.includes(part))
    : adminRestricted.some((column) => column.endsWith(name));
}

// Match api-filter-utils without giving arbitrary NQL keys access to SQL
// identifiers. A restricted condition disappears even inside a negated group.
// Unknown fields are errors, never silently substituted with a real column.
const restricted = [
  "password",
  "email",
  "email_only",
  "html",
  "lexical",
  "locale",
  "mobiledoc",
  "newsletter_id",
  "plaintext",
  "email_recipient_filter",
  "published_by",
  "post_revisions",
  "mobiledoc_revisions",
];
const hiddenPostFields = new Set([...restricted, "show_title_and_feature_image"]);
const hidden = {
  posts: hiddenPostFields,
  contentPosts: hiddenPostFields,
  pages: new Set([...restricted, "email_subject"]),
};
const privateAuthor = new Set([
  "status",
  "last_seen",
  "created_at",
  "updated_at",
  "roles",
  "roles_users",
  "visibility",
  "accessibility",
  "paid_subscription_started_notification",
  "paid_subscription_canceled_notification",
  "tour",
  "comment_notifications",
  "recommendation_notifications",
  "gift_subscription_notifications",
  "mention_notifications",
  "donation_notifications",
  "milestone_notifications",
  "free_member_signup_notification",
]);
const privateTag = new Set(["created_at", "updated_at", "parent_id", "parent"]);

function withheld(key: string, listing: Listing) {
  const segments = key.toLowerCase().split(".");
  if (listing === "admin") {
    if (segments.some((name) => adminRestricted.includes(name))) {
      throw new ContentQueryError(
        "FILTER_KEY_REFUSED",
        `Error parsing filter Filtering by ${key} is not allowed.`,
      );
    }
    return false;
  }
  return segments.some((name, index) => {
    const parent = segments[index - 1];
    return (
      hidden[listing].has(name) ||
      (["author", "authors", "primary_author"].includes(parent) && privateAuthor.has(name)) ||
      (["tag", "tags", "primary_tag"].includes(parent) && privateTag.has(name))
    );
  });
}

const sharing = Object.keys(sharingFields({}));
// Keep Ghost's posts / posts_meta namespaces even though D1 stores the
// supported fields together. Bare metadata keys alias the posts_meta column.
const metadata = new Set([
  ...sharing.filter((key) => key !== "canonical_url"),
  "email_subject",
  "feature_image_alt",
  "feature_image_caption",
  "frontmatter",
]);
// Filters see stored values, before the serializer computes reading time.
const nullPostFields = new Set([
  "auto_excerpt",
  "reading_time",
  "custom_template",
  "codeinjection_head",
  "codeinjection_foot",
  "feature_image_caption",
  "frontmatter",
]);
const postFields = new Set([
  "id",
  "uuid",
  "title",
  "slug",
  "type",
  "status",
  "visibility",
  "featured",
  "feature_image",
  "comment_id",
  "canonical_url",
  "custom_excerpt",
  "created_at",
  "updated_at",
  "published_at",
  ...nullPostFields,
]);

function postColumn(key: string) {
  const field = key.replace(/^(posts|posts_meta)\./, "");
  if (field === "show_title_and_feature_image" && !key.startsWith("posts."))
    return sql`posts.show_title_and_feature_image`;
  const table = metadata.has(field) ? "posts_meta" : "posts";
  if (key !== field && key !== table + "." + field) return;
  if (!metadata.has(field) && !postFields.has(field)) return;
  if (nullPostFields.has(field)) return sql`null`;
  if (field === "comment_id") return sql`posts.id`;
  const column = sql`posts.${sql.identifier(field)}`;
  // Ghost's SQLite stores wall-clock UTC to whole seconds. Keep the input
  // literal untouched (including the SQL timestamps produced for now-7d).
  return field.endsWith("_at") ? sql`replace(substr(${column}, 1, 19), 'T', ' ')` : column;
}

const tagFields = new Set(["id", "name", "slug", "visibility", "description", ...sharing]);
const nullTagFields = new Set([
  "feature_image",
  "accent_color",
  "codeinjection_head",
  "codeinjection_foot",
]);
const authorFields = new Set([
  "id",
  "name",
  "slug",
  "bio",
  "website",
  "location",
  "profile_image",
  "cover_image",
  "meta_title",
  "meta_description",
  "facebook",
  "twitter",
  "threads",
  "bluesky",
  "mastodon",
  "tiktok",
  "youtube",
  "instagram",
  "linkedin",
]);

function relation(key: string, authorSlug: SQL) {
  const primary = key.startsWith("primary_");
  const tag = /^(?:tag|tags|primary_tag)$/.test(key) ? "slug" : key.match(/^tags\.(\w+)$/)?.[1];
  if (tag && (tagFields.has(tag) || nullTagFields.has(tag))) {
    return {
      name: "tags",
      field: tag,
      primary,
      column: nullTagFields.has(tag) ? sql`null` : sql`tags.${sql.identifier(tag)}`,
      rows: sql`from posts_tags pt join tags on tags.id = pt.tag_id
        where pt.post_id = posts.id ${primary ? sql`and pt.sort_order = 0 and tags.visibility = 'public'` : sql.empty()}`,
    };
  }
  const author = /^(?:author|authors|primary_author)$/.test(key)
    ? "slug"
    : key.match(/^authors\.(\w+)$/)?.[1];
  if (author && authorFields.has(author)) {
    const column =
      author === "slug"
        ? authorSlug
        : sql`staff_user.${sql.identifier(author === "profile_image" ? "image" : author)}`;
    return {
      name: "authors",
      field: author,
      primary,
      column,
      rows: sql`from posts_authors pa join staff_user on staff_user.id = pa.author_id
        where pa.post_id = posts.id ${primary ? sql`and pa.sort_order = 0` : sql.empty()}`,
    };
  }
}

// nql-lang escapes each literal and anchors the result for ~^ and ~$.
// Decode just that literal, then quote SQLite LIKE's metacharacters.
function pattern(regex: RegExp) {
  const start = regex.source.startsWith("^");
  const end = /(?:^|[^\\])(?:\\\\)*\$/.test(regex.source);
  const literal = regex.source
    .slice(start ? 1 : 0, end ? -1 : undefined)
    .replace(/\\(.)/g, "$1")
    .toLowerCase()
    .replace(/[\\%_]/g, "\\$&");
  return (start ? "" : "%") + literal + (end ? "" : "%");
}

function compare(column: SQL, operator: string, value: Scalar | Scalar[] | RegExp) {
  if (Array.isArray(value)) {
    return sql`${column} in (select value from json_each(${JSON.stringify(value)}))`;
  }
  if (value instanceof RegExp) return sql`lower(${column}) like ${pattern(value)} escape '\\'`;
  if (value === null) return sql`${column} is null`;
  const bound = typeof value === "boolean" ? Number(value) : value;
  switch (operator) {
    case "$gt":
      return sql`${column} > ${bound}`;
    case "$gte":
      return sql`${column} >= ${bound}`;
    case "$lt":
      return sql`${column} < ${bound}`;
    case "$lte":
      return sql`${column} <= ${bound}`;
    default:
      return sql`${column} = ${bound}`;
  }
}

export type DirectoryBrowse = Omit<ContentBrowse, "body" | "filter"> & {
  filter?: string | Expression | null;
};

export function parseContentFilter(filter: string | string[]): Expression {
  const length = Array.isArray(filter) ? filter.join(",").length : filter.length;
  if (length > 8192) throw new ContentQueryError("FILTER_UNSUPPORTED");
  try {
    // Ghost parses repeated query parameters independently. Joining raw
    // strings first can turn two incomplete expressions into a valid list.
    if (Array.isArray(filter)) {
      const parts = filter.map((text) => parse(text));
      return parts.length === 1 ? parts[0] : { $or: parts };
    }
    return parse(filter);
  } catch {
    throw new ContentQueryError("FILTER_SYNTAX");
  }
}

// Each resource owns its public columns. A directory without relations
// cannot resolve a post, tag or author predicate.
type FilterSource = {
  withheld(key: string): boolean;
  column(key: string): SQL | undefined;
  relation?(key: string): ReturnType<typeof relation>;
  optional?(key: string): boolean;
};

export function compileContentFilter(filter: string | Expression, source: FilterSource) {
  const root = typeof filter === "string" ? parseContentFilter(filter) : filter;
  let slugs: string[] | undefined;
  let terms = 0;

  type Joins = Map<string, { rows: SQL; fields: Map<string, boolean>; checks: SQL[] }>;
  function predicate(
    key: string,
    test: Predicate,
    negated: boolean,
    joins?: Joins,
  ): SQL | undefined {
    const [operator, value] =
      test && typeof test === "object" ? Object.entries(test)[0] : (["$eq", test] as const);
    if (operator === "$all" && Array.isArray(value)) {
      return and(...value.map((item) => predicate(key, item, negated)));
    }
    // Keep room for scope, author slug fallback, pagination and ordering
    // within D1's 100 parameters. Each list uses just one JSON binding.
    if (++terms > 32) throw new ContentQueryError("FILTER_UNSUPPORTED");
    if (!negated && key.endsWith("slug") && operator === "$in" && Array.isArray(value)) {
      slugs ??= value.map(String);
    }
    const related = source.relation?.(key);
    const column = related?.column ?? source.column(key);
    if (!column) throw new ContentQueryError("SQLITE_ERROR");
    const check = compare(column, operator, value);
    const negative = operator === "$ne" || operator === "$nin";
    // In Ghost these fields belong to the optional posts_meta relation.
    // Exclude positive matches, retaining posts with no matching metadata.
    if (negative && source.optional?.(key)) return sql`not exists (select 1 where ${check})`;
    if (!related) return negative || operator === "$not" ? not(sql`(${check})`) : check;

    const { rows, name, field, primary } = related;
    if (negative) {
      // Ghost excludes a post if *any* related row matches. A primary
      // exclusion also requires that a public primary row exists.
      const excluded = value === null ? sql`${column} is not null` : check;
      return and(
        primary ? sql`exists (select 1 ${rows})` : undefined,
        sql`not exists (select 1 ${rows} and ${excluded})`,
      );
    }
    // Different columns of an AND describe one related row. A second
    // equality on one column (tag:a+tag:b) needs its own related row.
    const condition = operator === "$not" ? not(sql`(${check})`) : check;
    if (joins && !primary) {
      const join = joins.get(name) ?? {
        rows,
        fields: new Map<string, boolean>(),
        checks: [] as SQL[],
      };
      const range = ["$gt", "$lt", "$gte", "$lte"].includes(operator);
      if (!join.fields.has(field) || (range && join.fields.get(field))) {
        join.fields.set(field, range);
        join.checks.push(condition);
        joins.set(name, join);
        return;
      }
    }
    return sql`exists (select 1 ${rows} and ${condition})`;
  }

  function group(node: Expression, depth = 0, negated = false, parent?: Joins): SQL | undefined {
    if (depth > 10) throw new ContentQueryError("FILTER_UNSUPPORTED");
    const [key, value] = Object.entries(node)[0];
    if (!Array.isArray(value)) {
      if (source.withheld(key)) return;
      return predicate(key, value, negated, parent);
    }
    const joins: Joins = new Map();
    const children = value.map((child) =>
      group(child, depth + 1, negated || key === "$nor", key === "$and" ? joins : undefined),
    );
    for (const { rows, checks } of joins.values()) {
      children.push(sql`exists (select 1 ${rows} and ${and(...checks)})`);
    }
    const condition = key === "$and" ? and(...children) : or(...children);
    // A NULL comparison is also a non-match inside a negated group.
    return key === "$nor" && condition ? sql`not exists (select 1 where ${condition})` : condition;
  }
  const condition = group(root);
  return { condition, slugs };
}

function ordering(listing: Listing, text?: string | null, slugs?: string[]) {
  if (text && text.length > 1024) throw new ContentQueryError("FILTER_UNSUPPORTED");
  const order: SQL[] = [];
  const positions = listing === "contentPosts" ? new Map<string, number>() : undefined;
  let explicit = false;
  for (const clause of text?.split(",") ?? []) {
    const [key, direction] = clause.trim().toLowerCase().split(/\s+/);
    if (!key) continue;
    if (listing === "admin") {
      if (isRestrictedAdminOrderField(key))
        throw new ContentQueryError(
          "ORDER_RESTRICTED",
          "Restricted fields cannot be used in order.",
        );
    } else if (withheld(key, listing)) continue;
    const column = postColumn(key);
    // Bookshelf also resolves suffixes such as "by" to "published_by".
    if (!column && listing !== "admin" && [...hidden[listing]].some((name) => name.endsWith(key)))
      continue;
    explicit = true;
    if (column && (direction === "asc" || direction === "desc")) {
      // Ghost keeps the first position of a repeated Content post key
      // but uses its last valid direction.
      const index = positions?.get(key) ?? order.length;
      positions?.set(key, index);
      order[index] = direction === "asc" ? asc(column) : desc(column);
    }
  }
  if (order.length > 16) throw new ContentQueryError("FILTER_UNSUPPORTED");
  if (explicit) return [...order, sql`posts.rowid`];
  // Only the Content serializers synthesize an order for a list of slugs.
  if (listing === "admin") return;
  if (slugs)
    return [
      sql`(select min(key) from json_each(${JSON.stringify(slugs)}) where value = posts.slug)`,
      sql`posts.rowid`,
    ];
  return listing === "pages"
    ? [sql`posts.title asc`, sql`posts.rowid`]
    : [sql`substr(posts.published_at, 1, 19) desc`, sql`posts.id desc`];
}

export async function listingQuery(
  db: DrizzleD1Database,
  { filter, order }: ListingQuery,
  listing: Listing,
) {
  const authorSlug =
    filter && /\b(?:primary_author|authors?)(?:\.slug)?:/.test(String(filter))
      ? await slugColumn(db)
      : sql`staff_user.slug`;
  const compiled = filter
    ? compileContentFilter(parseContentFilter(filter), {
        withheld: (key) => withheld(key, listing) || (listing !== "admin" && key === "status"),
        column: postColumn,
        relation: (key) => relation(key, authorSlug),
        optional: (key) => metadata.has(key.replace(/^posts_meta\./, "")),
      })
    : undefined;
  return { condition: compiled?.condition, order: ordering(listing, order, compiled?.slugs) };
}

export async function contentQuery(db: DrizzleD1Database, options: ContentBrowse) {
  const { page, limit } = options;
  const offset = (page - 1) * limit;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset)
  ) {
    throw new RangeError("Invalid page or limit");
  }
  const { condition, order } = await listingQuery(db, options, "contentPosts");
  return { condition, order: order!, limit, offset };
}
