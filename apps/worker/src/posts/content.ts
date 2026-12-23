import {
  browseContentRecommendations,
  ContentQueryError,
  parseContentFilter,
  RecommendationOrderError,
  createPostRepository,
  listTiers,
  sharingFields,
  type Tier,
} from "@ghostflare/database";
import { browseContentNewsletters } from "@ghostflare/database/members";
import { publicationSettings } from "@ghostflare/database/staff";
import { contentText } from "./plaintext";
import type { StaffEnv } from "../auth";
import { failure, respond } from "../auth/http";
import { postTiers } from "../auth/tiers";
import { missingRecord, pagination } from "./admin";
import { publicAuthor } from "./authors";
import { readerHtml } from "./outbound-links";
import { postTags, segment } from "./tags";

type Repository = ReturnType<typeof createPostRepository>;
type ContentPost = NonNullable<Awaited<ReturnType<Repository["findContentById"]>>>;
type PublicEntry = NonNullable<Awaited<ReturnType<Repository["findPublicById"]>>>;
type Identifier = "slug" | "id" | undefined;

function badQuery(read: boolean, code: string, context: string) {
  const action = read ? "read post" : "list posts";
  return failure(400, "BadRequestError", "Request not understood error, cannot " + action + ".", {
    code,
    context,
  });
}

// Ghost caps limits before the API framework validates each option.
function contentLimit(value: string | null) {
  const cap = Number.parseInt(value ?? "15", 10);
  return value && (Number.isNaN(cap) || cap > 100) ? "100" : (value ?? "15");
}

function invalidOption(resource: string, field: string) {
  return failure(422, "ValidationError", "Validation error, cannot list " + resource + ".", {
    context: "Validation (matches) failed for " + field + " undefined." + field,
  });
}

function contentPagination(page: number, limit: number, total: number) {
  const result = pagination(page, limit, total);
  // Ghost preserves both neighbours beyond the end of multi-page results.
  if (result.pages === 1) result.prev = null;
  else if (page > result.pages) result.next = page + 1;
  return result;
}

// Ghost accepts repeated options and bracket notation in query strings.
// Keep scalar fields distinct from a one-element array.
function directoryOption(params: URLSearchParams, name: string) {
  const values: (string | string[])[] = [];
  let array = false;
  for (const [key, value] of params) {
    if (key === name) values.push(value);
    else if (key.startsWith(name + "[")) {
      // The reference query parser treats an index past 999 or a named
      // property as an object. A repeated explicit index is a nested array.
      const match = /^\[(0|[1-9]\d{0,2})?\]$/.exec(key.slice(name.length));
      if (!match) return null;
      array = true;
      const index = match[1] ? Number(match[1]) : values.length;
      const existing = values[index];
      if (Array.isArray(existing)) existing.push(value);
      else values[index] = existing === undefined ? value : [existing, value];
    }
  }
  if (!array && values.length < 2) return values[0];
  return Object.values(values); // Compact sparse indices like Ghost.
}

function directoryFilter(value: ReturnType<typeof directoryOption>) {
  if (value === null) throw new ContentQueryError("FILTER_SYNTAX");
  if (!value) return;
  return parseContentFilter(Array.isArray(value) ? value.map(String) : value);
}

function directoryQueryError(resource: string, error: unknown) {
  if (!(error instanceof ContentQueryError)) throw error;
  return failure(
    400,
    "BadRequestError",
    "Request not understood error, cannot list " + resource + ".",
    {
      code: error.code,
      context: error.message,
    },
  );
}

function newsletterFields(names: ReturnType<typeof directoryOption>) {
  const invalid = (context: string) =>
    failure(400, "IncorrectUsageError", "Incorrect usage error, cannot list newsletters.", {
      context,
    });
  if (names === null || names === "true") return invalid("Params must be a string or array");
  if (!names || names === "false") return;
  const selected = new Set<string>();
  for (const name of Array.isArray(names) ? names : names.split(",")) {
    if (typeof name !== "string" || (Array.isArray(names) && (name === "true" || name === "false")))
      return invalid("Params must contain only strings");
    selected.add(name.trim().toLowerCase());
  }
  return selected;
}

export async function readContentNewsletters(params: URLSearchParams, env: StaffEnv) {
  const option = (name: string) => directoryOption(params, name);
  const rawLimit = option("limit");
  const limit = contentLimit(rawLimit === undefined ? null : String(rawLimit));
  const rawOrder = option("order");
  const order = rawOrder === undefined || rawOrder === "false" ? null : String(rawOrder);
  const rawPage = option("page");
  const page = rawPage === undefined ? "1" : String(rawPage);
  if (!/^\d+$/.test(limit)) return invalidOption("newsletters", "limit");
  if (rawOrder === null || (order !== null && !/^[a-z0-9_,. ]+$/i.test(order)))
    return invalidOption("newsletters", "order");
  if (!/^\d+$/.test(page) || !Number.isFinite(Number(page)))
    return invalidOption("newsletters", "page");

  const fields = newsletterFields(option("fields"));
  if (fields instanceof Response) return fields;
  try {
    const filter = directoryFilter(option("filter"));
    // The baseline converts booleans before the order parser, which expects
    // strings. Reproduce its error envelope without throwing in the Worker.
    if (
      rawOrder === "true" ||
      (Array.isArray(rawOrder) &&
        rawOrder.some((v) => typeof v !== "string" || v === "true" || v === "false"))
    )
      return failure(
        500,
        "InternalServerError",
        "Internal server error, cannot list newsletters.",
        {
          code: "UNEXPECTED_ERROR",
          context: "An unexpected error occurred, please try again.",
        },
      );

    const query = {
      page: Number(page) || 1,
      limit: Number(limit) || 15,
      order,
      filter,
    };
    const { newsletters, total } = await browseContentNewsletters(env.DB, query);
    return respond(200, {
      newsletters: fields
        ? newsletters.map((row) =>
            Object.fromEntries(Object.entries(row).filter(([key]) => fields.has(key))),
          )
        : newsletters,
      meta: { pagination: contentPagination(query.page, query.limit, total) },
    });
  } catch (error) {
    return directoryQueryError("newsletters", error);
  }
}

function invalidRecommendationOption(context: string) {
  return failure(422, "ValidationError", "Validation error, cannot list recommendations.", {
    context,
  });
}

export async function readContentRecommendations(params: URLSearchParams, env: StaffEnv) {
  const option = (name: string) => directoryOption(params, name);
  const rawLimit = option("limit");
  const rawPage = option("page");
  const order = option("order");
  const limitText = rawLimit === undefined ? "5" : contentLimit(String(rawLimit));
  const pageText = rawPage === undefined ? "1" : String(rawPage);
  // The framework caps the limit and validates option formats before parsing
  // NQL. The recommendation controller then requires scalar, canonical integers.
  if (!/^\d+$/.test(limitText)) return invalidOption("recommendations", "limit");
  if (order === null || (order !== undefined && !/^[a-z0-9_,. ]+$/i.test(String(order))))
    return invalidOption("recommendations", "order");
  if (!/^\d+$/.test(pageText)) return invalidOption("recommendations", "page");

  try {
    const filter = directoryFilter(option("filter"));
    const page = Number(pageText);
    const limit = Number(limitText);
    if (Array.isArray(rawPage))
      return invalidRecommendationOption("page must be a number, got object");
    if (!Number.isSafeInteger(page) || String(page) !== pageText)
      return invalidRecommendationOption("page must be an integer");
    if (Array.isArray(rawLimit) && String(rawLimit) === limitText)
      return invalidRecommendationOption("limit must be a number, got object");
    if (String(limit) !== limitText) return invalidRecommendationOption("limit must be an integer");
    if (Array.isArray(order) || order === "true" || order === "false")
      return invalidRecommendationOption("order must be a string");

    // Neither fields nor include is a browse option for this resource.
    const { recommendations, total } = await browseContentRecommendations(env.DB, {
      page,
      limit,
      filter,
      order,
    });
    // Ghost counts the full directory and reports zero pages when empty.
    // A requested zero limit serializes the non-finite page count as null.
    const pages = Math.ceil(total / limit);
    return respond(200, {
      recommendations,
      meta: {
        pagination: {
          page,
          limit,
          total,
          pages,
          prev: page > 1 ? page - 1 : null,
          next: page < pages ? page + 1 : null,
        },
      },
    });
  } catch (error) {
    if (error instanceof RecommendationOrderError)
      return invalidRecommendationOption(error.message);
    // Unknown recommendation columns produce the generic service error on
    // Ghost. Never pass an unknown identifier to D1 or return database details.
    if (error instanceof ContentQueryError && error.code === "SQLITE_ERROR")
      return failure(
        500,
        "InternalServerError",
        "Internal server error, cannot list recommendations.",
        {
          code: "UNEXPECTED_ERROR",
          context: "An unexpected error occurred, please try again.",
        },
      );
    return directoryQueryError("recommendations", error);
  }
}

function postQuery(params: URLSearchParams, id?: string, slug?: string) {
  const read = id !== undefined || slug !== undefined;
  const csv = (name: string) => params.get(name)?.trim().toLowerCase().split(",");
  const formats = params.get("formats") ? csv("formats") : undefined;

  const limit = contentLimit(read ? null : params.get("limit"));
  const page = read ? "1" : (params.get("page") ?? "1");
  const order = read ? null : params.get("order");
  if (!/^\d+$/.test(limit)) return invalidOption("posts", "limit");
  if (!/^\d+$/.test(page) || !Number.isSafeInteger(Number(page) * (Number(limit) || 15)))
    return invalidOption("posts", "page");
  if (order !== null && !/^[a-z0-9_,. ]+$/i.test(order)) return invalidOption("posts", "order");

  const fields = params.get("fields") ? csv("fields")?.map((name) => name.trim()) : undefined;
  // Relations belong in include. Selecting them as post columns fails on SQLite.
  if (fields?.some((field) => ["authors", "tags", "tiers"].includes(field)))
    return badQuery(read, "SQLITE_ERROR", "Could not understand request.");
  const include = csv("include") ?? [];
  // Ghost's single-record sentiment aggregate selects the base post columns.
  // The URL serializer then strips the identifiers it loaded only for routing.
  if (read && fields && include.includes("sentiment")) {
    if (!fields.includes("url")) fields.push("id", "slug", "uuid");
    // extra-attrs.forPost removes the implicit custom excerpt once it has
    // populated a requested excerpt. Gating can then derive a public lead.
    if (!fields.includes("excerpt")) fields.push("custom_excerpt");
    fields.push(
      "title",
      "comment_id",
      "feature_image",
      "featured",
      "created_at",
      "updated_at",
      "published_at",
      "codeinjection_head",
      "codeinjection_foot",
      "custom_template",
      "canonical_url",
    );
  }
  const outputFormats = formats ?? fields ?? ["html"];
  const body =
    !fields ||
    fields.includes("excerpt") ||
    outputFormats.includes("html") ||
    outputFormats.includes("plaintext") ||
    (read && include.includes("sentiment") && fields.includes("reading_time"));
  return {
    page: Number(page) || 1,
    limit: Number(limit) || 15,
    order,
    filter: params.get("filter"),
    skipPagination: params.get("skipPagination") === "true",
    fields,
    formats: outputFormats,
    body,
    include,
  };
}

// Keep the public allowlist separate from Admin and from the raw D1 record.
export function entryFields(post: PublicEntry, origin: string, metadata = true) {
  // Pages retain their existing whole-second wire format.
  const utc = (date: string | null) =>
    date?.replace(post.type === "page" ? /\.\d{3}Z$/ : /Z$/, "+00:00") ?? null;
  const sharing = sharingFields(post);
  if (!metadata) {
    for (const key of Object.keys(sharing) as (keyof typeof sharing)[]) {
      if (key !== "canonical_url") sharing[key] = null;
    }
  }
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    visibility: post.visibility,
    featured: post.featured,
    url: origin + "/" + post.slug + "/",
    created_at: utc(post.createdAt),
    updated_at: utc(post.updatedAt),
    published_at: utc(post.publishedAt)?.replace(/\.\d{3}\+/, ".000+") ?? null,
    access: post.access,
    feature_image: post.featureImage,
    feature_image_alt: metadata ? post.featureImageAlt : null,
    ...sharing,
    custom_excerpt: post.custom_excerpt,
  };
}

type Query = Exclude<ReturnType<typeof postQuery>, Response>;

function serializePost(
  post: ContentPost,
  origin: string,
  { fields, formats, include }: Query,
  identifier: Identifier,
  commentsEnabled: boolean,
  directory?: Tier[],
) {
  const selected = (field: string) => !fields || fields.includes(field);
  // A projected slug lookup needs the post ID to load its relations. Ghost
  // also loads that ID to resolve a URL, then strips unrequested columns.
  const withId = selected("id") || selected("url") || include.includes("sentiment");
  const related = identifier !== "slug" || withId;
  const loaded = !identifier || withId;
  function profile<T extends { url: string }>({ url, ...record }: T) {
    return selected("url") ? { ...record, url } : record;
  }
  const authors =
    related && include.includes("authors")
      ? loaded
        ? post.authors.map((author) => profile(publicAuthor(author, origin)))
        : []
      : undefined;
  const tags =
    related && include.includes("tags")
      ? loaded
        ? postTags(post, origin, false).tags.map(profile)
        : []
      : undefined;
  const text = formats.includes("plaintext") || selected("excerpt") ? contentText(post.html) : "";
  const excerpt = !post.access && !selected("custom_excerpt") ? null : post.custom_excerpt;
  const data = {
    ...entryFields(post, origin, loaded),
    // A published UUID is also the shareable /p/ identifier after withdrawal.
    uuid: post.uuid,
    comment_id: post.id,
    comments: selected("access") && post.access && commentsEnabled,
    html: formats.includes("html") ? readerHtml(post.html, origin) : undefined,
    plaintext: formats.includes("plaintext") ? text : undefined,
    excerpt: !post.access && !post.html ? "" : excerpt || text.slice(0, 500) || null,
    reading_time: post.readingTime,
    email_subject: loaded ? post.email_subject : null,
    codeinjection_head: null,
    codeinjection_foot: null,
    custom_template: null,
    frontmatter: null,
    feature_image_caption: null,
    authors,
    primary_author: authors && (authors[0] ?? null),
    tags,
    primary_tag: tags && (post.primaryTag ? (tags[0] ?? null) : null),
    tiers: related && directory ? postTiers(post, directory) : undefined,
    // There is no member feedback on this publication until feedback writes are ported.
    sentiment: include.includes("sentiment") ? 0 : undefined,
  };
  if (!fields) return data;
  return Object.fromEntries(
    Object.entries(data).filter(
      ([name]) =>
        selected(name) ||
        name === identifier ||
        name === "authors" ||
        name === "tags" ||
        name === "tiers" ||
        name === "sentiment" ||
        ((name === "html" || name === "plaintext") && formats.includes(name)),
    ),
  );
}

export async function readContentPosts(url: URL, env: StaffEnv) {
  const path = /^\/ghost\/api\/content\/posts\/(?:(?:slug\/([^/]+)|([^/]+))\/)?$/.exec(
    url.pathname,
  );
  if (!path) return failure(404, "NotFoundError", "Resource not found");
  const slug = path[1] && segment(path[1]);
  const id = path[2];
  const query = postQuery(url.searchParams, id, slug);
  if (query instanceof Response) return query;
  const repo = createPostRepository(env.DB);
  const identifier = id ? "id" : slug ? "slug" : undefined;
  const [directory, settings] = await Promise.all([
    query.include.includes("tiers") ? listTiers(env.DB, true) : undefined,
    !query.fields || query.fields.includes("comments") ? publicationSettings(env.DB) : undefined,
  ]);
  const format = (post: ContentPost) =>
    serializePost(
      post,
      url.origin,
      query,
      identifier,
      settings?.comments_enabled !== "off",
      directory,
    );
  if (identifier) {
    const post = slug
      ? await repo.findContentBySlug(slug, query.body)
      : await repo.findContentById(id, query.body);
    return post ? respond(200, { posts: [format(post)] }) : missingRecord("post");
  }
  try {
    const { posts, total } = await repo.listContent(query);
    const page = contentPagination(query.page, query.limit, total);
    return respond(200, {
      posts: posts.map(format),
      meta: query.skipPagination ? {} : { pagination: page },
    });
  } catch (error) {
    if (error instanceof ContentQueryError) return badQuery(false, error.code, error.message);
    throw error;
  }
}
