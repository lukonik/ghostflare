import { contentKey, createPostRepository, type Reader } from "@ghostflare/database";
import { bylines, publicationSettings, type Bylines } from "@ghostflare/database/staff";
import { staffSlug } from "../auth/owner";
import { currentMember } from "../members";
import { activeTheme, renderTheme, type ThemeEnv } from "../themes";
import { cachedPublic } from "./cache";
import { renderSource, paragraphText } from "../source";
import type { StaffEnv } from "../auth";
import { failure, respond } from "../auth/http";
import { pagination } from "./admin";

// Ghost's previews controller treats the UUID as a shareable capability.
// Never resolve this route by slug or include the UUID in public responses.
export async function preview(request: Request, env: ThemeEnv) {
  const url = new URL(request.url);
  const id = /^\/p\/([a-f0-9-]{36})\/$/.exec(url.pathname)?.[1];
  const post = id && (await createPostRepository(env.DB).findByUuid(id));
  const headers = new Headers({
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
  });
  if (!post) return missingPage(headers);
  const statuses = url.searchParams.getAll("member_status");
  const tiers = url.searchParams.getAll("member_tier");
  const status = statuses[0];
  if (
    statuses.length > 1 ||
    (status && !["anonymous", "free", "paid"].includes(status)) ||
    (status && (tiers.length > 1 || tiers[0] === ""))
  )
    return missingPage(headers);
  if (post.status === "published") {
    headers.set("location", "/" + encodeURIComponent(post.slug) + "/");
    return new Response(null, { status: 301, headers });
  }
  if (!status) {
    url.searchParams.set("member_status", "free");
    headers.set("location", url.pathname + url.search);
    return new Response(null, { status: 302, headers });
  }
  // Simulate the requested audience independently of any staff or member
  // cookie. Gate the draft before either theme sees it, outside shared caches.
  const active = await activeTheme(env);
  if (active === null) return new Response("Theme unavailable", { status: 503, headers });
  const member = status !== "anonymous";
  const visible = post.visibility === "public" || (member && post.visibility === "members");
  const detail = { ...post, html: visible ? post.html : "" };
  // An arbitrary uploaded document can replace the referrer policy. Keep
  // private URLs on reviewed Source templates until G05 covers other themes.
  const response = await renderPage(request, env, active?.source ? active : undefined, {
    detail,
    member,
  });
  headers.forEach((value, key) => response.headers.set(key, value));
  response.headers.set(
    "content-security-policy",
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; frame-ancestors 'self'",
  );
  return response;
}

type PublicPost = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createPostRepository>["findPublicBySlug"]>>
>;
const withAuthor = (post: PublicPost, authors: Bylines) => {
  const writer = authors.get(post.authorId);
  const author = writer?.name ?? "Ghost";
  const authorSlug = writer?.slug ?? staffSlug(author);
  return { ...post, author, authorSlug };
};
const utc = (date: string | null) => date?.replace(/\.\d{3}Z$/, "+00:00") ?? null;

function contentFields(post: ReturnType<typeof withAuthor>, url: URL, reader: Reader) {
  const { author, authorSlug } = post;
  const text = paragraphText(post.html);
  const fields = url.searchParams.get("fields")?.split(",");
  const formats = url.searchParams.get("formats")?.split(",") ?? ["html"];
  const person = {
    id: post.authorId,
    name: author,
    slug: authorSlug,
    url: url.origin + "/author/" + authorSlug + "/",
  };
  const data = {
    id: post.id,
    title: post.title,
    slug: post.slug,
    ...(formats.includes("html") ? { html: post.html } : {}),
    ...(formats.includes("plaintext") || fields?.includes("plaintext") ? { plaintext: text } : {}),
    excerpt: text.split(" ", 50).join(" "),
    visibility: post.visibility,
    url: url.origin + "/" + post.slug + "/",
    created_at: utc(post.createdAt),
    updated_at: utc(post.updatedAt),
    published_at: utc(post.publishedAt),
    access: post.visibility === "public" || reader === "member",
    feature_image: null,
    custom_excerpt: null,
    canonical_url: null,
    ...(url.searchParams.get("include")?.split(",").includes("authors")
      ? { authors: [person], primary_author: person }
      : {}),
  };
  if (!fields) return data;
  return Object.fromEntries(
    Object.entries(data).filter(([name]) => fields.includes(name) || name === "slug"),
  );
}

function segment(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return "";
  }
}

export async function contentPosts(request: Request, env: StaffEnv) {
  const url = new URL(request.url);
  if (request.method !== "GET") return new Response(null, { status: 405 });
  // A member cookie authorizes the publication, not the keyed Content API.
  // The pilot identity token is scoped to the Members API.
  if (request.headers.get("authorization")?.startsWith("GhostMembers ")) {
    const denied = failure(
      401,
      "UnauthorizedError",
      "You are not authorised to make this request.",
      { code: "invalid_token" },
    );
    denied.headers.set("X-Ghostflare-Cache", "BYPASS");
    return denied;
  }
  const key = url.searchParams.get("key");
  if (!key)
    return failure(403, "NoPermissionError", "Authorization failed", {
      context:
        "Unable to determine the authenticated member or integration. Check the supplied Content API Key and ensure cookies are being passed through if member auth is failing.",
    });
  if (key !== (await contentKey(env.DB)))
    return failure(401, "UnauthorizedError", "Unknown Content API Key", {
      code: "UNKNOWN_CONTENT_API_KEY",
    });
  return cachedPublic(request, env, () => contentResponse(url, env, "anonymous"));
}

async function contentResponse(url: URL, env: StaffEnv, reader: Reader) {
  const { pathname, searchParams } = url;
  if (pathname === "/ghost/api/content/settings/") {
    const { title, description, navigation, secondary_navigation } = await publicationSettings(
      env.DB,
    );
    return respond(200, {
      settings: {
        title: title || null,
        description: description || null,
        url: url.origin + "/",
        navigation,
        secondary_navigation,
      },
      meta: {},
    });
  }
  const repo = createPostRepository(env.DB);
  const authors = await bylines(env.DB);
  const format = (post: PublicPost) => contentFields(withAuthor(post, authors), url, reader);
  if (pathname === "/ghost/api/content/posts/") {
    const page = Number(searchParams.get("page") ?? 1),
      limit = Number(searchParams.get("limit") ?? 15);
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      !Number.isSafeInteger(page * limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100
    )
      return failure(400, "BadRequestError", "Invalid pagination.");
    const { posts, total } = await repo.listPublic({ page, limit, reader });
    return respond(200, {
      posts: posts.map(format),
      meta: { pagination: pagination(page, limit, total) },
    });
  }
  const slug = /^\/ghost\/api\/content\/posts\/slug\/([^/]+)\/$/.exec(pathname)?.[1];
  const post = slug && (await repo.findPublicBySlug(segment(slug), reader));
  return post
    ? respond(200, { posts: [format(post)] })
    : failure(404, "NotFoundError", "Post not found.");
}

const missingPage = (headers = new Headers()) =>
  new Response("<!doctype html><title>Page not found</title><h1>404</h1><p>Page not found</p>", {
    status: 404,
    headers: { ...Object.fromEntries(headers), "Content-Type": "text/html; charset=utf-8" },
  });

export async function publicPage(request: Request, env: ThemeEnv) {
  const active = await activeTheme(env);
  if (active === null) return new Response("Theme unavailable", { status: 503 });
  // An activated Source upload must never reuse HTML from the previous theme.
  const variant = active?.templates
    ? null
    : active
      ? active.name + "/" + active.version
      : undefined;
  return cachedPublic(request, env, () => renderPage(request, env, active), variant);
}

async function renderPage(
  request: Request,
  env: ThemeEnv,
  active: Awaited<ReturnType<typeof activeTheme>>,
  preview?: { detail: PublicPost; member: boolean },
) {
  const { origin, pathname } = new URL(request.url);
  const member =
    preview?.member ?? (request.headers.has("cookie") && !!(await currentMember(request, env)));
  const reader: Reader = member ? "member" : "anonymous";
  const repo = createPostRepository(env.DB);
  const slug = /^\/([^/]+)\/$/.exec(pathname)?.[1];
  const detail = preview?.detail ?? (slug && (await repo.findPublicBySlug(segment(slug), reader)));
  const page = pathname === "/" ? 1 : Number(/^\/page\/([1-9]\d*)\/$/.exec(pathname)?.[1]);
  const limit = 12;
  if (!detail && !Number.isSafeInteger(page * limit)) return missingPage();
  if (!detail && page === 1 && pathname !== "/") return Response.redirect(origin + "/", 301);
  const view = detail ? "post" : "index";
  const site = await publicationSettings(env.DB);
  if (active?.templates)
    return renderTheme(request, active.templates, view, {
      site: { title: site.title },
      post: detail ? { title: detail.title, html: detail.html } : undefined,
    });
  const [key, authors] = await Promise.all([contentKey(env.DB), bylines(env.DB)]);
  const listing = detail ? null : await repo.listPublic({ page, limit, reader });
  const pages = Math.max(1, Math.ceil((listing?.total ?? 0) / limit));
  if (!detail && page > pages) return missingPage();
  const posts = listing?.posts.map((row) => withAuthor(row, authors)) ?? [];
  const html = renderSource(
    {
      view,
      site,
      origin,
      key,
      posts,
      page: detail ? 1 : page,
      pages,
      post: detail ? withAuthor(detail, authors) : undefined,
      member,
      preview: !!preview,
      theme: active?.name,
    },
    active?.source,
  );
  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    },
  });
}
