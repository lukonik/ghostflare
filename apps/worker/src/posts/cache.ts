import { publicRevision } from "@ghostflare/database";
import type { StaffEnv } from "../auth";

const publicParams = new Set(["key", "page", "limit", "fields", "include", "formats", "filter"]);

function deliver(response: Response, state: "BYPASS" | "HIT" | "MISS") {
  const headers = new Headers(response.headers);
  // Default to no storage. The keyed Content API sets its own downstream policy.
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Ghostflare-Cache", state);
  headers.set("Vary", "Cookie, Authorization, Origin, Accept-Encoding");
  return new Response(response.body, { status: response.status, headers });
}

// Only a cacheable request gets a fill. A renderer may supply the body
// for subsequent reads, or explicitly decline the fill after a failed lookup.
export interface PublicFill {
  body?: string | null;
}

export async function cachedPublic(
  request: Request,
  env: StaffEnv,
  render: (fill?: PublicFill) => Promise<Response>,
  variant: string | null = "default",
) {
  const url = new URL(request.url);
  const posts = url.pathname.toLowerCase() === "/ghost/api/content/posts/";
  const pages = url.pathname.toLowerCase() === "/ghost/api/content/pages/";
  if (
    variant === null ||
    request.method !== "GET" ||
    request.headers.has("cookie") ||
    request.headers.has("authorization") ||
    request.headers.has("range") ||
    // The clock can move a post across a relative date boundary even
    // when no write advances the publication revision.
    ((posts || pages) &&
      url.searchParams.getAll("filter").some((filter) => /now[-+]\d+[dwMyhms]/.test(filter))) ||
    [...url.searchParams.keys()].some(
      (k) => !publicParams.has(k) && !(posts && (k === "order" || k === "skipPagination")),
    )
  ) {
    return deliver(await render(), "BYPASS");
  }

  // Read the committed revision before rendering. Even a slow fill finishing
  // after withdrawal can only write into the old revision's namespace.
  const revision = await publicRevision(env.DB);
  url.pathname = "/" + variant + "/" + revision + url.pathname;
  const key = new Request(url.href);
  // Older entries predate published post projections and query ordering.
  const cache = await caches.open("ghostflare-public-v7").catch(() => null);
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return deliver(hit, "HIT");
  const fill: PublicFill = {};
  const response = await render(fill);
  if (!cache || response.status !== 200 || response.headers.has("set-cookie") || fill.body === null)
    return deliver(response, "BYPASS");
  const entry = fill.body === undefined ? response.clone() : new Response(fill.body, response);
  entry.headers.set("Cache-Control", "public, max-age=300");
  entry.headers.delete("Vary");
  // A transient cache error must not prevent an uncached read.
  const stored = await cache.put(key, entry).then(
    () => true,
    () => false,
  );
  return deliver(response, stored ? "MISS" : "BYPASS");
}
