import { contentKey, createPostRepository } from "@ghostflare/database";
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

export async function contentPosts(request: Request, env: StaffEnv) {
  const { pathname, searchParams } = new URL(request.url);
  if (searchParams.get("key") !== (await contentKey(env.DB)))
    return failure(401, "UnauthorizedError", "Invalid API key");
  const repo = createPostRepository(env.DB);
  if (pathname === "/ghost/api/content/posts/") {
    const { posts, total } = await repo.listPublic({ page: 1, limit: 15 });
    return respond(200, { posts, meta: { pagination: pagination(1, 15, total) } });
  }
  const slug = /^\/ghost\/api\/content\/posts\/slug\/([^/]+)\/$/.exec(pathname)?.[1];
  const post = slug && (await repo.findPublicBySlug(slug));
  return post ? respond(200, { posts: [post] }) : failure(404, "NotFoundError", "Post not found.");
}
