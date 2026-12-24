import { z } from "zod";
import { contentImageWidths, defaultMaxWidth, isUploadedImage, resizedUrl } from "../media/path";
import { cardHtml, checkLink, escapeHtml, textContent } from "./card-html";
import { emailFigure } from "./email-cards";

// Older cards can omit dimensions, use zero for unknown, or store decimal
// digits. Convert only the rendering view, preserving the submitted JSON.
const dimension = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.int().nonnegative())
  .nullish();
export const imageCard = z.object({
  type: z.literal("image"),
  src: z.string().nullish(),
  alt: z.string().nullish(),
  title: z.string().nullish(),
  width: dimension,
  height: dimension,
  cardWidth: z.enum(["regular", "wide", "full", ""]).nullish(),
  caption: z.string().nullish(),
  href: z.string().nullish(),
});
type ImageCard = z.infer<typeof imageCard>;

// Koenig retains an intermediate natural width, but never adds the
// original below the first or above the last breakpoint.
function availableWidths(width: number) {
  const widths: number[] = contentImageWidths.filter((size) => size <= width);
  if (widths.length && width > widths.at(-1)! && width < contentImageWidths.at(-1)!) {
    widths.push(width);
  }
  return widths;
}

function dimensions(width: number, height: number, limit: number) {
  const displayed = Math.min(width, limit);
  const scaled = width > displayed ? Math.round(displayed / (width / height)) : height;
  return `width="${displayed}" height="${scaled}"`;
}

// A local card with only the width can still supply responsive candidates.
// Never synthesize a resize URL for an external image.
export function imageAttributes({
  src,
  width,
  height,
  cardWidth,
}: Pick<ImageCard, "width" | "height" | "cardWidth"> & { src: string }) {
  if (!width) return "";
  const attrs = height ? [dimensions(width, height, defaultMaxWidth)] : [];
  const widths = availableWidths(width);
  if (widths.length) {
    const srcset = widths.map((size) => {
      const url = size === width ? src : resizedUrl(src, size);
      return `${url} ${size}w`;
    });
    attrs.push(`srcset="${escapeHtml(srcset.join(", "))}"`);
    if ((!cardWidth || cardWidth === "regular") && width >= 720)
      attrs.push('sizes="(min-width: 720px) 720px"');
    if (cardWidth === "wide" && width >= 1200) attrs.push('sizes="(min-width: 1200px) 1200px"');
  }
  return attrs.join(" ");
}

function attribute(value: string) {
  return textContent(value).replaceAll('"', "&quot;");
}

export function renderImage(node: ImageCard, origin: string, email: boolean) {
  const { src, width, height, cardWidth, href } = node;
  const caption = node.caption && cardHtml(node.caption, origin, "caption");
  if (href) checkLink(href, origin);
  if (!src?.trim()) return "";
  const url = new URL(src, origin);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Invalid image URL");
  }
  // A version or fragment belongs on every candidate URL. Only the path
  // determines whether this image has local variants.
  const local = isUploadedImage(src.split(/[?#]/, 1)[0], origin);
  let source = src;
  let attrs = "";
  if (email) {
    // Outlook needs display dimensions. Serve the first available upload
    // at least twice as wide when it is smaller than the original.
    attrs = width && height ? dimensions(width, height, 600) : 'width="auto" height="auto"';
    if (local && width && height) {
      const retina = availableWidths(width).find((size) => size >= 1200);
      if (retina && retina < width) source = resizedUrl(src, retina);
    }
  } else if (local) {
    attrs = imageAttributes({ src, width, height, cardWidth });
  } else if (width && height) {
    attrs = `width="${width}" height="${height}"`;
  }
  const title = node.title ? ` title="${attribute(node.title)}"` : "";
  const img = `<img src="${attribute(source)}" class="kg-image" alt="${attribute(node.alt ?? "")}" loading="lazy"${title}${attrs ? " " + attrs : ""}>`;
  const content = href ? `<a href="${attribute(href)}">${img}</a>` : img;
  let classes = "kg-card kg-image-card";
  if (cardWidth && cardWidth !== "regular") classes += " kg-width-" + cardWidth;
  if (caption) classes += " kg-card-hascaption";
  if (email) return emailFigure(classes, content, caption);
  const label = caption ? `<figcaption>${caption}</figcaption>` : "";
  return `<figure class="${classes}">${content}${label}</figure>`;
}
