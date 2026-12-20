import type { ImagesBinding, R2Bucket, R2ObjectBody } from "@cloudflare/workers-types";
import { contentImagePath } from "./path";
import { transformImage, variantOptions } from "./transform";

export const cacheControl = "public, max-age=31536000";
const cors = { "Access-Control-Allow-Origin": "*" };
const missing = () => new Response(null, { status: 404, headers: cors });
const variant = /^\/content\/images\/size\/([a-zA-Z0-9_-]+)\/(?:format\/([a-zA-Z0-9_-]+)\/)?(.+)$/;

function serve(request: Request, image: R2ObjectBody) {
  const headers = new Headers({
    ...cors,
    "Content-Type": image.httpMetadata?.contentType ?? "application/octet-stream",
    "Content-Length": String(image.size),
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    ETag: image.httpEtag,
  });
  if (request.headers.get("if-none-match") === image.httpEtag)
    return new Response(null, { status: 304, headers });
  return new Response(
    request.method === "HEAD" ? null : (image.body as unknown as ReadableStream),
    { headers },
  );
}

export async function deliverImage(request: Request, bucket: R2Bucket, images: ImagesBinding) {
  if (!["GET", "HEAD"].includes(request.method)) return missing();
  const { pathname, search } = new URL(request.url);
  const match = variant.exec(pathname);
  const path = match ? "/content/images/" + match[3] : pathname;
  if (!contentImagePath.test(path)) return missing();
  const key = pathname.slice("/content/".length);
  if (match) {
    const redirect = () =>
      new Response(null, {
        status: 302,
        headers: { ...cors, Location: path + search },
      });
    const options = variantOptions(match[1], match[2]);
    if (!options) return redirect();
    const cached = await bucket.get(key);
    if (cached) return serve(request, cached);

    // Older uploads used a single key. Only follow the link written when
    // saving the pair, since an unrelated legacy file may also end in _o.
    const base = await bucket.head(path.slice("/content/".length));
    if (!base) return missing();
    const source = await bucket.get(base.customMetadata?.original ?? base.key);
    if (!source) return missing();
    if (!source.size) return redirect();
    const contentType = source.httpMetadata?.contentType;
    if (!contentType) return redirect();
    const bytes = new Uint8Array(await source.arrayBuffer());
    let result;
    try {
      result = await transformImage(images, bytes, contentType, options);
    } catch {
      return redirect();
    }
    // A parallel request may have already populated the same variant.
    await bucket.put(key, result, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: options.output ?? contentType, cacheControl },
    });
  }
  const image = await bucket.get(key);
  return image ? serve(request, image) : missing();
}
