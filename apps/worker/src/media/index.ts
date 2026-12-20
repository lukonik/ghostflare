import type { ImagesBinding, R2Bucket } from "@cloudflare/workers-types";
import { imageSize } from "image-size";
import { currentStaff, type StaffEnv } from "../auth";
import { authorizationError, denied, failure, originError, respond } from "../auth/http";

import { cacheControl, deliverImage } from "./delivery";
import { download } from "./downloads";
import { defaultMaxWidth } from "./path";
import { transformImage } from "./transform";
import { uploadAsset } from "./uploads";

export interface MediaEnv extends StaffEnv {
  MEDIA: R2Bucket;
  IMAGES: ImagesBinding;
}

const invalidImage = () =>
  failure(415, "UnsupportedMediaTypeError", "Please select a valid image.");
const maxRequest = 10 * 1024 * 1024;

// Bound the multipart envelope even when the client doesn't send Content-Length.
async function multipart(request: Request, image: boolean) {
  if (!request.body) return image ? invalidImage() : new FormData();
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
        return failure(
          413,
          "RequestEntityTooLargeError",
          image ? "Image upload too large." : "File upload too large.",
        );
      }
      chunks.push(chunk.value);
    }
    return await new Response(new Blob(chunks), {
      headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
    }).formData();
  } catch {
    return failure(
      400,
      "BadRequestError",
      image ? "Invalid multipart upload." : "The request could not be understood.",
    );
  }
}

async function uploadImage(form: FormData, env: MediaEnv, origin: string) {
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
  let processed;
  try {
    if (format === "gif") {
      // Miniflare cannot encode GIFs. Decode a preview before retaining the
      // original, since even a truncated GIF header can report dimensions.
      await transformImage(env.IMAGES, bytes, contentType, {
        dimensions: { width: 1, height: 1 },
        output: "image/png",
      });
      processed = bytes;
    } else {
      processed = await transformImage(env.IMAGES, bytes, contentType, {
        dimensions: { width: defaultMaxWidth },
      });
    }
  } catch {
    return failure(400, "BadRequestError", "Image processing failed", {
      help: "Please verify that the image is valid",
    });
  }
  const name =
    match[1]
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 160)
      .replace(/(?:_o)+$/, "") || "image";
  const directory = "images/" + new Date().toISOString().slice(0, 7).replace("-", "/") + "/";
  const bucket = env.MEDIA;
  const create = { onlyIf: { etagDoesNotMatch: "*" }, httpMetadata: { contentType, cacheControl } };
  // Reserve the original first. Concurrent uploads then get distinct names
  // and the processed URL always points to a complete pair when returned.
  for (let i = 0; i < 100; i++) {
    const stem = directory + name + (i ? "-" + i : "");
    const key = stem + "." + extension;
    const original = stem + "_o." + extension;
    if (await bucket.head(key)) continue;
    if (!(await bucket.put(original, bytes, create))) continue;
    try {
      const saved = await bucket.put(key, processed, { ...create, customMetadata: { original } });
      if (saved) return respond(201, { images: [{ url: origin + "/content/" + key, ref }] });
    } catch (error) {
      await bucket.delete(original);
      throw error;
    }
    await bucket.delete(original);
  }
  return failure(409, "ConflictError", "Choose another image name.");
}

export async function handleMedia(request: Request, env: MediaEnv) {
  const { pathname, origin } = new URL(request.url);
  const route = /^\/ghost\/api\/admin\/(images|files|media|media\/thumbnail)\/upload\/?$/.exec(
    pathname,
  )?.[1];
  if (route && request.method === (route === "media/thumbnail" ? "PUT" : "POST")) {
    const site = env.ADMIN_ORIGIN ?? origin;
    const refused = authorizationError(request) ?? originError(request, site);
    if (refused) return refused;
    if (!(await currentStaff(request, env))) return denied();
    try {
      const form = await multipart(request, route === "images");
      if (form instanceof Response) return form;
      if (route === "files" || route === "media" || route === "media/thumbnail")
        return await uploadAsset(route, form, env.MEDIA, site);
      return await uploadImage(form, env, site);
    } catch {
      return route === "images"
        ? failure(500, "InternalServerError", "Could not store the image.")
        : failure(500, "InternalServerError", "An unexpected error occurred, please try again.", {
            code: "UNEXPECTED_ERROR",
          });
    }
  }
  try {
    if (pathname.startsWith("/content/images/"))
      return await deliverImage(request, env.MEDIA, env.IMAGES);
    if (pathname.startsWith("/content/files/") || pathname.startsWith("/content/media/"))
      return await download(request, env.MEDIA);
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
