import type { ImagesBinding, ImageOutputOptions } from "@cloudflare/workers-types";
import { contentImageWidths, defaultMaxWidth } from "./path";

interface Dimensions {
  width: number;
  height?: number;
}

// Only named sizes from Source 1.7.7 and Ghost's internal/content configuration.
// A public request must not be able to choose arbitrary transformation parameters.
const sizes = new Map<string, Dimensions>();
for (const width of [160, 320, 960, 1200, defaultMaxWidth, ...contentImageWidths]) {
  sizes.set("w" + width, { width });
}
for (const side of [64, 192, 200, 256]) {
  sizes.set("w" + side + "h" + side, { width: side, height: side });
}
sizes.set("w1200h960", { width: 1200, height: 960 });

const formats = new Map<string, ImageOutputOptions["format"]>([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
]);

export function variantOptions(size: string, format?: string) {
  const dimensions = sizes.get(size);
  const output = format ? formats.get(format) : undefined;
  if (!dimensions || (format && !output)) return;
  return { dimensions, output };
}

// APNG's animation control chunk must precede the first image data chunk.
// An unformatted resize must not turn an animation into its first frame.
function animatedPng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 8; i + 8 <= view.byteLength; i += 12 + view.getUint32(i)) {
    const chunk = view.getUint32(i + 4);
    if (chunk === 0x6163544c) return true; // acTL
    if (chunk === 0x49444154) break; // IDAT
  }
  return false;
}

function animatedWebp(bytes: Uint8Array) {
  // Only extended WebPs (VP8X) carry the animation flag.
  return (
    bytes.length > 20 &&
    new DataView(bytes.buffer, bytes.byteOffset).getUint32(12) === 0x56503858 &&
    (bytes[20] & 2) !== 0
  );
}

function animatedGif(bytes: Uint8Array) {
  // Walk GIF blocks rather than counting frame markers in compressed data.
  // Both the logical screen and individual frames can have a color table.
  const tableSize = (flags: number) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
  let offset = 13 + tableSize(bytes[10]);
  let frames = 0;
  while (offset < bytes.length) {
    const marker = bytes[offset++];
    if (marker === 0x2c) {
      if (++frames === 2) return true;
      offset += 9 + tableSize(bytes[offset + 8]) + 1; // Descriptor, palette and LZW code size
    } else if (marker === 0x21) {
      offset++; // Extension label
    } else {
      break;
    }
    while (bytes[offset]) offset += 1 + bytes[offset];
    offset++; // End of data sub-blocks
  }
  return false;
}

function animated(format: string, bytes: Uint8Array) {
  if (format === "image/webp") return animatedWebp(bytes);
  if (format === "image/gif") return animatedGif(bytes);
  return false;
}

export async function transformImage(
  images: ImagesBinding,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
  { dimensions, output }: { dimensions: Dimensions; output?: ImageOutputOptions["format"] },
) {
  const format = output ?? formats.get(contentType.slice("image/".length));
  if (!format) throw new Error("Unsupported image type");
  const anim = format === "image/webp" || format === "image/gif";
  const input = new Blob([bytes]).stream() as unknown as Parameters<ImagesBinding["input"]>[0];
  const result = await images
    .input(input)
    .transform({ ...dimensions, fit: dimensions.height ? "crop" : "scale-down" })
    .output({ format, anim });
  if (result.contentType() !== format) throw new Error("Unexpected image type");

  // Ghost always decodes the input, but retains the original when a resize
  // does not save bytes. Explicit conversions can expand significantly.
  const reader = result.image().getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.byteLength;
    if (!output && length >= bytes.byteLength) {
      await reader.cancel();
      return bytes;
    }
    if (length > 16 * 1024 * 1024) {
      await reader.cancel();
      throw new Error("Image conversion too large");
    }
    chunks.push(chunk.value);
  }
  if (!length) throw new Error("Empty image conversion");
  if (!output && format === "image/png" && animatedPng(bytes)) return bytes;
  const converted = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    converted.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // Some encoders ignore anim and return only the first frame. Never cache
  // a still as an animation or serve the original under a different MIME type.
  if (anim && animated(contentType, bytes) && !animated(format, converted)) {
    if (format === contentType) return bytes;
    throw new Error("Image conversion lost animation");
  }
  return converted;
}
