import { publicRevision } from "@ghostflare/database";
import type { StaffEnv } from "../auth";

function deliver(response: Response, state: "BYPASS" | "HIT" | "MISS") {
  const headers = new Headers(response.headers);
  // Only our revision-aware internal cache may reuse the representation.
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Ghostflare-Cache", state);
  headers.set("Vary", "Cookie, Authorization, Origin, Accept-Encoding");
  return new Response(response.body, { status: response.status, headers });
}

export async function cachedPublic(
  request: Request,
  env: StaffEnv,
  render: () => Promise<Response>,
  variant: string | null = "default",
) {
  const url = new URL(request.url);
  if (
    variant === null ||
    request.method !== "GET" ||
    request.headers.has("cookie") ||
    request.headers.has("authorization") ||
    request.headers.has("range") ||
    [...url.searchParams.keys()].some(
      (k) => !["key", "page", "limit", "fields", "include", "formats", "filter"].includes(k),
    )
  ) {
    return deliver(await render(), "BYPASS");
  }

  // Read the committed revision before rendering. Even a slow fill finishing
  // after withdrawal can only write into the old revision's namespace.
  const revision = await publicRevision(env.DB);
  url.pathname = "/" + variant + "/" + revision + url.pathname;
  const key = new Request(url.href);
  // Invalidate articles previously rendered without the related feed, even
  // if an active R2 Source package still has the same ETag after an upgrade.
  const cache = await caches.open("ghostflare-public-v3").catch(() => null);
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return deliver(hit, "HIT");
  const response = await render();
  if (!cache || response.status !== 200 || response.headers.has("set-cookie"))
    return deliver(response, "BYPASS");
  const entry = response.clone();
  entry.headers.set("Cache-Control", "public, max-age=300");
  entry.headers.delete("Vary");
  // A transient cache error must not prevent an uncached read.
  const stored = await cache.put(key, entry).then(
    () => true,
    () => false,
  );
  return deliver(response, stored ? "MISS" : "BYPASS");
}
