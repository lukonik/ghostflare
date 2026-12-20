import type { R2Bucket } from "@cloudflare/workers-types";
import { imageSize } from "image-size";
import { currentStaff, type StaffEnv } from "../auth";
import { authorizationError, denied, failure, originError, respond } from "../auth/http";

import { contentImagePath } from "./path";

interface MediaEnv extends StaffEnv {
  MEDIA: R2Bucket;
}

const invalidImage = () =>
  failure(415, "UnsupportedMediaTypeError", "Please select a valid image.");
const maxRequest = 10 * 1024 * 1024;
const cacheControl = "public, max-age=31536000";

// Bound the multipart envelope even when the client doesn't send Content-Length.
async function multipart(request: Request) {
  if (!request.body) return invalidImage();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = request.body.getReader();
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxRequest) {
        await reader.cancel();
        return failure(413, "RequestEntityTooLargeError", "Image upload too large.");
      }
      chunks.push(chunk.value);
    }
    return await new Response(new Blob(chunks), {
      headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
    }).formData();
  } catch {
    return failure(400, "BadRequestError", "Invalid multipart upload.");
  }
}

async function upload(request: Request, bucket: R2Bucket, origin: string) {
  const form = await multipart(request);
  if (form instanceof Response) return form;
  const files = form.getAll("file");
  const [file] = files;
  const ref = form.get("ref");
  if (!(file instanceof File)) return failure(422, "ValidationError", "Please select an image.");
  if (
    files.length !== 1 ||
    (ref !== null && typeof ref !== "string") ||
    !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)
  )
    return invalidImage();
  const match = /^([^/\\]+)\.(png|jpe?g|gif|webp)$/i.exec(file.name);
  if (!match) return invalidImage();
  const extension = match[2].toLowerCase();
  const format = extension === "jpeg" ? "jpg" : extension;
  const contentType = format === "jpg" ? "image/jpeg" : "image/" + format;
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const { type, width, height } = imageSize(bytes);
    if (type !== format || !width || !height || width * height > 100_000_000) return invalidImage();
  } catch {
    return invalidImage();
  }
  const name =
    match[1]
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 160) || "image";
  const directory = "images/" + new Date().toISOString().slice(0, 7).replace("-", "/") + "/";
  // Conditional creation prevents simultaneous same-name uploads replacing live media.
  for (let i = 0; i < 100; i++) {
    const key = directory + name + (i ? "-" + i : "") + "." + extension;
    const saved = await bucket.put(key, bytes, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType, cacheControl },
    });
    if (saved) return respond(201, { images: [{ url: origin + "/content/" + key, ref }] });
  }
  return failure(409, "ConflictError", "Choose another image name.");
}

export async function handleMedia(request: Request, env: MediaEnv) {
  const { pathname, origin } = new URL(request.url);
  if (/^\/ghost\/api\/admin\/images\/upload\/?$/.test(pathname) && request.method === "POST") {
    const site = env.ADMIN_ORIGIN ?? origin;
    const refused = authorizationError(request) ?? originError(request, site);
    if (refused) return refused;
    if (!(await currentStaff(request, env))) return denied();
    try {
      return await upload(request, env.MEDIA, site);
    } catch {
      return failure(500, "InternalServerError", "Could not store the image.");
    }
  }
  if (!pathname.startsWith("/content/images/")) return;
  const missing = () => new Response(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method) || !contentImagePath.test(pathname))
    return missing();
  const image = await env.MEDIA.get(pathname.slice("/content/".length));
  if (!image) return missing();
  const headers = new Headers({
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
    {
      headers,
    },
  );
}
