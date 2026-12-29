import type { Blob as WorkerBlob, R2Bucket } from "@cloudflare/workers-types";
import { failure, respond } from "../auth/http";
import { assetPath, assetType, mediaMimes } from "./assets";
import { cacheControl } from "./delivery";
import { validateThumbnail } from "./thumbnail";

type Route = "files" | "media" | "media/thumbnail";

function parts(file: File) {
  // Multer strips path components and reads multipart filenames as Latin-1.
  // StorageBase replaces each non-ASCII byte or punctuation mark individually.
  const name = file.name.split(/[/\\]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  const stem = new TextEncoder().encode(name.slice(0, dot));
  return {
    name: String.fromCharCode(...stem.slice(0, 256)).replace(/[^\w@.]/g, "-"),
    ext: dot > 0 ? name.slice(dot + 1) : "",
  };
}

async function save(
  bucket: R2Bucket,
  directory: string,
  name: string,
  ext: string,
  data: Blob,
  contentType: string,
) {
  // Conditional writes reserve each name without racing another upload.
  // Cover three-digit file suffixes while bounding R2 work per request.
  // Media and thumbnails retain their existing retry budget.
  const attempts = directory.startsWith("files/") ? 1000 : 100;
  for (let i = 0; i < attempts; i++) {
    const filename = name + (i ? "-" + i : "") + "." + ext;
    if (filename.length > 255)
      return failure(400, "BadRequestError", "The request could not be understood.", {
        code: "ENAMETOOLONG",
      });
    const key = directory + filename;
    const saved = await bucket.put(key, data as unknown as WorkerBlob, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType, cacheControl },
    });
    if (saved) return key;
  }
  return failure(409, "ConflictError", "Choose another file name.");
}

export async function uploadAsset(route: Route, form: FormData, bucket: R2Bucket, origin: string) {
  const standalone = route === "media/thumbnail";
  let file, thumbnail;
  for (const [key, entry] of form) {
    if (!(entry instanceof File) || !entry.name) continue;
    if (key === "file" && !file) file = entry;
    else if (route === "media" && key === "thumbnail" && !thumbnail) thumbnail = entry;
    else
      return failure(400, "BadRequestError", "The request could not be understood.", {
        code: "LIMIT_UNEXPECTED_FILE",
      });
  }
  if (!file) {
    const what = standalone ? "an image" : route === "files" ? "a file" : "a media file";
    return failure(422, "ValidationError", "Please select " + what + ".");
  }
  const ref = form.get("ref") || null;
  const { name, ext } = parts(file);
  const base = origin + "/content/";
  if (standalone) {
    const extension = ext.toLowerCase();
    const image = await validateThumbnail(file, extension, true);
    if (image instanceof Response) return image;
    const url = form.get("url");
    if (typeof url !== "string")
      return failure(
        500,
        "InternalServerError",
        "An unexpected error occurred, please try again.",
        { code: "UNEXPECTED_ERROR" },
      );
    const parent = assetPath(url.startsWith(base) ? url.slice(origin.length) : url);
    if (!parent || parent.folder !== "media")
      return failure(
        400,
        "IncorrectUsageError",
        'The URL "' + url + '" is not a valid URL for this site.',
      );
    const key = await save(
      bucket,
      "media/" + parent.date,
      parent.stem + "_thumb",
      extension,
      image.data,
      image.type,
    );
    if (key instanceof Response) return key;
    return respond(200, { media: [{ url: base + key, ref }] });
  }

  const type = assetType(route, ext);
  if (!type || (route === "media" && !mediaMimes.has(file.type)))
    return failure(
      415,
      "UnsupportedMediaTypeError",
      route === "files"
        ? "The file type you uploaded is not supported. You can zip your file and upload it as a .zip."
        : "Please select a valid media file.",
    );

  const directory = route + "/" + new Date().toISOString().slice(0, 7).replace("-", "/") + "/";
  let thumbnailKey;
  if (thumbnail) {
    const extension = parts(thumbnail).ext.toLowerCase();
    const image = await validateThumbnail(thumbnail, extension, false);
    if (image instanceof Response) return image;
    const saved = await save(bucket, directory, name + "_thumb", extension, image.data, image.type);
    if (saved instanceof Response) return saved;
    thumbnailKey = saved;
  }
  // Only clean up the key reserved by this upload, never a caller-supplied name.
  let key;
  try {
    key = await save(bucket, directory, name, ext, file, type);
  } finally {
    if (thumbnailKey && typeof key !== "string") await bucket.delete(thumbnailKey);
  }
  if (key instanceof Response) return key;
  const url = base + key;
  if (route === "files") return respond(201, { files: [{ url, ref }] });
  return respond(201, {
    media: [{ url, thumbnail_url: thumbnailKey ? base + thumbnailKey : null, ref }],
  });
}
