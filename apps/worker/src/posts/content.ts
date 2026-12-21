import {
  ContentQueryError,
  createPostRepository,
  listTiers,
  sharingFields,
  type Tier,
} from "@ghostflare/database";
import { publicationSettings } from "@ghostflare/database/staff";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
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

// Ghost's limit cap runs before the API framework validates the query.
function postQuery(params: URLSearchParams, id?: string, slug?: string) {
  const read = id !== undefined || slug !== undefined;
  const invalid = (field: string, check = "matches") =>
    failure(
      422,
      "ValidationError",
      "Validation error, cannot " + (read ? "read post." : "list posts."),
      {
        context:
          "Validation (" +
          check +
          ") failed for " +
          field +
          (check === "AllowedValues" ? "" : " undefined." + field),
      },
    );
  const csv = (name: string) => params.get(name)?.trim().toLowerCase().split(",");
  const formats = params.get("formats") ? csv("formats") : undefined;
  if (formats?.some((name) => !["html", "plaintext", "mobiledoc", "lexical"].includes(name)))
    return invalid("formats", "AllowedValues");
  if (id && !/^(?:[a-f\d]{24}|me)$/i.test(id)) return invalid("id");
  if (slug !== undefined && !/^[a-z0-9_-]+$/.test(slug)) return invalid("slug", "isSlug");

  const rawLimit = read ? null : params.get("limit");
  const cap = Number.parseInt(rawLimit ?? "15", 10);
  const limit = rawLimit && (Number.isNaN(cap) || cap > 100) ? "100" : (rawLimit ?? "15");
  const page = read ? "1" : (params.get("page") ?? "1");
  const order = read ? null : params.get("order");
  if (!/^\d+$/.test(limit)) return invalid("limit");
  if (!/^\d+$/.test(page) || !Number.isSafeInteger(Number(page) * (Number(limit) || 15)))
    return invalid("page");
  if (order !== null && !/^[a-z0-9_,. ]+$/i.test(order)) return invalid("order");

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

// Run only on the anonymous HTML returned by the repository. Match the
// excerpt converter's paragraph breaks, inline links and omitted captions.
function contentText(html: string) {
  if (!html) return "";
  const parts: string[] = [];
  function visit(nodes: DefaultTreeAdapterTypes.ChildNode[]) {
    for (const node of nodes) {
      if ("value" in node) parts.push(node.value);
      if (!("tagName" in node)) continue;
      if (node.tagName === "figcaption" || node.tagName === "img") continue;
      if (node.tagName === "br") parts.push("\n");
      const block = /^(?:p|pre|h[1-6]|blockquote)$/.test(node.tagName);
      if (block) parts.push("\n\n");
      visit(node.childNodes);
      if (block) parts.push("\n\n");
    }
  }
  visit(parseFragment(html).childNodes);
  return parts
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
  if (!url.pathname.endsWith("/")) {
    return new Response(null, {
      status: 301,
      headers: { Location: url.pathname + "/" + url.search },
    });
  }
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
    const page = pagination(query.page, query.limit, total);
    // On the reference an oversized page still has neighbours if the
    // result spans multiple pages. A one-page result has neither.
    if (page.pages === 1) page.prev = null;
    else if (page.page > page.pages) page.next = page.page + 1;
    return respond(200, {
      posts: posts.map(format),
      meta: query.skipPagination ? {} : { pagination: page },
    });
  } catch (error) {
    if (error instanceof ContentQueryError) return badQuery(false, error.code, error.message);
    throw error;
  }
}
