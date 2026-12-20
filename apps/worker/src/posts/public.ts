import { contentKey, createPostRepository, type Reader } from "@ghostflare/database";
import { bylines, siteTitle } from "@ghostflare/database/staff";
import { currentMember } from "../members";
import { activeTheme, renderTheme, type ThemeEnv } from "../themes";
import { cachedPublic } from "./cache";
import { renderSource, paragraphText } from "../source";
import type { StaffEnv } from "../auth";
import { failure, respond } from "../auth/http";
import { pagination } from "./admin";
import { escapeHtml } from "./lexical";

// Ghost's previews controller treats the UUID as a shareable capability.
// Never resolve this route by slug or include the UUID in public responses.
export async function preview(request: Request, env: StaffEnv) {
  const url = new URL(request.url);
  const id = /^\/p\/([a-f0-9-]{36})\/$/.exec(url.pathname)?.[1];
  const post = id && (await createPostRepository(env.DB).findByUuid(id));
  const headers = new Headers({
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
  });
  if (!post) return new Response(null, { status: 404, headers });
  if (post.status === "published") {
    headers.set("location", "/" + encodeURIComponent(post.slug) + "/");
    return new Response(null, { status: 301, headers });
  }
  if (!url.searchParams.get("member_status")) {
    url.searchParams.set("member_status", "free");
    headers.set("location", url.pathname + url.search);
    return new Response(null, { status: 302, headers });
  }
  const title = escapeHtml(post.title);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set(
    "content-security-policy",
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'",
  );
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><style>article{max-width:720px;margin:9vh auto;padding:0 24px}
    h1{font:700 clamp(36px,6vw,56px)/1.1 system-ui;letter-spacing:-.04em}
    .gh-content{font:21px/1.6 Georgia,serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>
    </head><body><article><h1>${title}</h1><section class="gh-content">${post.html}</section></article></body></html>`,
    { headers },
  );
}

type PublicPost = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createPostRepository>["findPublicBySlug"]>>
>;
const withAuthor = (post: PublicPost, authors: Map<string, string>) => {
  const author = authors.get(post.authorId) ?? "Ghost";
  const authorSlug =
    author
      .split(" ")[0]
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "user";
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
  if (url.searchParams.get("key") !== (await contentKey(env.DB)))
    return failure(401, "UnauthorizedError", "Invalid API key");
  return cachedPublic(request, env, () => contentResponse(url, env, "anonymous"));
}

async function contentResponse(url: URL, env: StaffEnv, reader: Reader) {
  const { pathname, searchParams } = url;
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

const missingPage = () =>
  new Response("<!doctype html><title>Page not found</title><h1>404</h1><p>Page not found</p>", {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });

export async function publicPage(request: Request, env: ThemeEnv) {
  const active = await activeTheme(env);
  return cachedPublic(request, env, () => renderPage(request, env, active), !active);
}

async function renderPage(request: Request, env: ThemeEnv, active?: string) {
  const { origin, pathname } = new URL(request.url);
  const member = request.headers.has("cookie") && (await currentMember(request, env));
  const reader: Reader = member ? "member" : "anonymous";
  const repo = createPostRepository(env.DB);
  const slug = /^\/([^/]+)\/$/.exec(pathname)?.[1];
  const detail = slug && (await repo.findPublicBySlug(segment(slug), reader));
  const page = pathname === "/" ? 1 : Number(/^\/page\/([1-9]\d*)\/$/.exec(pathname)?.[1]);
  const limit = 12;
  if (!detail && !Number.isSafeInteger(page * limit)) return missingPage();
  if (!detail && page === 1 && pathname !== "/") return Response.redirect(origin + "/", 301);
  const view = detail ? "post" : "index";
  const title = await siteTitle(env.DB);
  if (active)
    return renderTheme(request, env, active, view, {
      site: { title },
      post: detail ? { title: detail.title, html: detail.html } : undefined,
    });
  const [key, authors] = await Promise.all([contentKey(env.DB), bylines(env.DB)]);
  const listing = detail ? null : await repo.listPublic({ page, limit, reader });
  const pages = Math.max(1, Math.ceil((listing?.total ?? 0) / limit));
  if (!detail && page > pages) return missingPage();
  const posts = listing?.posts.map((row) => withAuthor(row, authors)) ?? [];
  const html = renderSource({
    view,
    title,
    origin,
    key,
    posts,
    page: detail ? 1 : page,
    pages,
    post: detail ? withAuthor(detail, authors) : undefined,
    member: !!member,
  });
  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    },
  });
}
