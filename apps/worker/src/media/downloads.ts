import type { R2Bucket } from "@cloudflare/workers-types";
import { assetPath } from "./assets";
import { cacheControl } from "./delivery";

// Match the single-range behavior of LocalStorageBase. Coalesce adjacent
// requests and serve the full object when the ranges remain disjoint.
function byteRange(value: string | null, size: number) {
  if (!value?.startsWith("bytes=")) return;
  const ranges = [];
  for (const part of value.slice(6).split(",")) {
    const match = /^(\d*)-(\d*)$/.exec(part.trim());
    if (!match) continue;
    const start = match[1] ? Number(match[1]) : size - Number(match[2]);
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start >= 0 && start <= end) ranges.push({ start, end });
  }
  if (!ranges.length) return null;
  ranges.sort((a, b) => a.start - b.start);
  const first = ranges[0];
  for (const { start, end } of ranges) {
    if (start > first.end + 1) return;
    first.end = Math.max(first.end, end);
  }
  return { offset: first.start, length: first.end - first.start + 1 };
}

export async function download(request: Request, bucket: R2Bucket) {
  const head = request.method === "HEAD";
  if (!head && request.method !== "GET")
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });

  const { pathname } = new URL(request.url);
  const asset = assetPath(pathname);
  const object = asset && (await bucket.head(asset.key));
  const headers = new Headers();
  function error(status: number, body: string) {
    headers.set(
      "Cache-Control",
      "no-cache, " +
        (status === 404 ? "max-age=0" : "private") +
        ", no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0",
    );
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Content-Length", String(body.length));
    return new Response(head ? null : body, { status, headers });
  }
  const missing = () =>
    error(404, pathname.startsWith("/content/files/") ? "File not found" : "Media file not found");
  if (!object || !asset) return missing();

  const { size, uploaded, httpEtag } = object;
  const modified = uploaded.toUTCString();
  headers.set("Cache-Control", cacheControl);
  headers.set("Accept-Ranges", "bytes");
  headers.set("ETag", httpEtag);
  headers.set("Last-Modified", modified);
  headers.set("X-Content-Type-Options", "nosniff");
  if (asset.type === "image/svg+xml")
    headers.set(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );

  const match = request.headers.get("if-none-match");
  const fresh = match
    ? match.split(",").some((tag) => ["*", httpEtag, "W/" + httpEtag].includes(tag.trim()))
    : Date.parse(request.headers.get("if-modified-since") ?? "") >= Date.parse(modified);
  if (fresh && !request.headers.get("cache-control")?.includes("no-cache"))
    return new Response(null, { status: 304, headers });

  const check = request.headers.get("if-range");
  const range =
    !check || check === httpEtag || Date.parse(check) >= Date.parse(modified)
      ? byteRange(request.headers.get("range"), size)
      : undefined;
  if (range === null) {
    headers.set("Content-Range", "bytes */" + size);
    return error(416, "Range not satisfiable for provided Range header.");
  }
  const file = head ? null : await bucket.get(asset.key, { range });
  if (!head && !file) return missing();
  if (range)
    headers.set(
      "Content-Range",
      "bytes " + range.offset + "-" + (range.offset + range.length - 1) + "/" + size,
    );
  headers.set("Content-Type", asset.type);
  headers.set("Content-Length", String(range?.length ?? size));
  return new Response(file ? (file.body as unknown as ReadableStream) : null, {
    status: range ? 206 : 200,
    headers,
  });
}
