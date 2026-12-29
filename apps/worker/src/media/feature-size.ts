import type { R2Bucket } from "@cloudflare/workers-types";
import { crc32 } from "node:zlib";
import { imageSize } from "image-size";
import { isUploadedImage, resizedUrl } from "./path";

const socialWidth = 1200;

// Valid PNG bit depths by colour type (grayscale, RGB, indexed,
// grayscale with alpha, RGBA).
const depths = new Map([
  [0, [1, 2, 4, 8, 16]],
  [2, [8, 16]],
  [3, [1, 2, 4, 8]],
  [4, [8, 16]],
  [6, [8, 16]],
]);

// image-size checks names but not chunk lengths, IHDR fields or CRC.
// Account for its optional leading CgBI chunk and require room for a
// complete IHDR, nonempty IDAT and IEND without reading the payload.
function validHeader(prefix: Uint8Array, size: number) {
  if (prefix.length !== Math.min(64, size) || prefix[0] !== 0x89 || size < 58) return false;
  const view = new DataView(prefix.buffer, prefix.byteOffset, prefix.byteLength);
  const cgbi = view.getUint32(12) === 0x43674249;
  const header = cgbi ? 24 : 8;
  if (
    (cgbi && view.getUint32(8) !== 4) ||
    view.getUint32(header) !== 13 ||
    size < header + 25 + 13 + 12
  )
    return false;
  const format = header + 16;
  return (
    depths.get(prefix[format + 1])?.includes(prefix[format]) &&
    prefix[format + 2] === 0 &&
    prefix[format + 3] === 0 &&
    prefix[format + 4] <= 1 &&
    crc32(prefix.subarray(header + 4, header + 21)) === view.getUint32(header + 21)
  );
}

export interface FeatureSize {
  cover: { url: string; width: number; height: number };
  socialUrl: string;
}

// undefined leaves unrelated URLs alone. null means retry the local read
// next time instead of caching a page with incomplete metadata.
export async function featureSize(
  media: R2Bucket,
  origin: string,
  src: string,
): Promise<FeatureSize | null | undefined> {
  if (!src.endsWith(".png") || !isUploadedImage(src, origin)) return;
  try {
    // Measure the served base, not the original used to generate variants.
    const key = src.slice((origin + "/content/").length);
    const base = await media.get(key, { range: { offset: 0, length: 64 } });
    if (!base) return null;
    const prefix = new Uint8Array(await base.arrayBuffer());
    if (base.httpMetadata?.contentType !== "image/png" || !validHeader(prefix, base.size))
      return null;
    const { type, width, height } = imageSize(prefix);
    if (type !== "png" || !width || !height || width * height > 100_000_000) return null;
    if (width <= socialWidth) return { cover: { url: src, width, height }, socialUrl: src };
    const scaledHeight = Math.round(socialWidth * (height / width));
    if (!scaledHeight) return null;

    // On a miss Ghost's cover and social fields share one mutable size.
    // Scaling the cover first leaves the social URLs unchanged. Subsequent
    // lookups get independent copies, even on another page or revision.
    const cache = await caches.open("ghostflare-feature-sizes-v1");
    const observation = new Request(src + "?version=" + encodeURIComponent(base.version));
    const size = width + "x" + height;
    const previous = await cache.match(observation);
    const seen = (await previous?.text()) === size;
    if (!seen) {
      await cache.put(
        observation,
        new Response(size, { headers: { "Cache-Control": "public, max-age=86400" } }),
      );
    }
    const url = resizedUrl(src, socialWidth);
    return {
      cover: { url, width: socialWidth, height: scaledHeight },
      socialUrl: seen ? url : src,
    };
  } catch {
    return null;
  }
}
