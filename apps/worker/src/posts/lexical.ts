import { z } from "zod";
import { contentImageWidths, defaultMaxWidth, isUploadedImage, resizedUrl } from "../media/path";
import { cardHtml, checkLink } from "./card-html";

export const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const text = z.object({
  type: z.enum(["extended-text", "text"]),
  text: z.string(),
  format: z.number().int().min(0).max(31).default(0),
  style: z.literal("").optional(),
});
const paragraph = z.object({
  type: z.literal("paragraph"),
  children: z.array(z.union([text, z.object({ type: z.literal("linebreak") })])),
});
// One HTML body is stored per post. Refuse a restricted web audience before
// saving until individual cards can be gated for each reader.
const visibility = z
  .object({
    web: z.object({
      nonMember: z.literal(true),
      memberSegment: z.literal("status:free,status:-free"),
    }),
    emailOnly: z.literal(false).optional(),
    showOnWeb: z.literal(true).optional(),
  })
  .optional();
const image = z.object({
  type: z.literal("image"),
  src: z.url({ protocol: /^https?$/ }),
  alt: z.string().default(""),
  title: z.string().default(""),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  cardWidth: z.enum(["regular", "wide", "full"]).default("regular"),
  caption: z.string().default(""),
  href: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]).default(""),
  visibility,
});

// Koenig's getAvailableImageWidths retains an intermediate natural width,
// but never adds the original below the first or above the last breakpoint.
export function imageAttributes({
  src,
  width,
  height,
  cardWidth,
}: Pick<z.infer<typeof image>, "src" | "width" | "height" | "cardWidth">) {
  const displayed = Math.min(width, defaultMaxWidth);
  const scaled = width > displayed ? Math.round(displayed / (width / height)) : height;
  let attributes = `width="${displayed}" height="${scaled}"`;
  const widths: number[] = contentImageWidths.filter((candidate) => candidate <= width);
  if (!widths.length) return attributes;
  if (width > widths.at(-1)! && width < contentImageWidths.at(-1)!) widths.push(width);
  const srcset = widths.map((size) => {
    const url = size === width ? src : resizedUrl(src, size);
    return `${url} ${size}w`;
  });
  attributes += ` srcset="${escapeHtml(srcset.join(", "))}"`;
  if (cardWidth === "regular" && width >= 720) attributes += ' sizes="(min-width: 720px) 720px"';
  if (cardWidth === "wide" && width >= 1200) attributes += ' sizes="(min-width: 1200px) 1200px"';
  return attributes;
}

function renderImage(node: z.infer<typeof image>, origin: string) {
  if (!isUploadedImage(node.src, origin)) throw new Error("Invalid image URL");
  const width = node.cardWidth === "regular" ? "" : " kg-width-" + node.cardWidth;
  const caption = node.caption ? "<figcaption>" + escapeHtml(node.caption) + "</figcaption>" : "";
  const title = node.title ? ' title="' + escapeHtml(node.title) + '"' : "";
  const img =
    '<img src="' +
    escapeHtml(node.src) +
    '" class="kg-image" alt="' +
    escapeHtml(node.alt) +
    '" loading="lazy"' +
    title +
    " " +
    imageAttributes(node) +
    ">";
  const content = node.href ? '<a href="' + escapeHtml(node.href) + '">' + img + "</a>" : img;
  return (
    '<figure class="kg-card kg-image-card' +
    width +
    (caption ? " kg-card-hascaption" : "") +
    '">' +
    content +
    caption +
    "</figure>"
  );
}
const codeblock = z.object({
  type: z.literal("codeblock"),
  code: z.string().default(""),
  language: z.string().default(""),
  caption: z.string().default(""),
  visibility,
});
const button = z.object({
  type: z.literal("button"),
  buttonText: z.string().default(""),
  buttonUrl: z.string().default(""),
  alignment: z.enum(["left", "center", ""]).default("center"),
  visibility,
});
const callout = z.object({
  type: z.literal("callout"),
  calloutText: z.string().default(""),
  calloutEmoji: z.string().default("💡"),
  backgroundColor: z.string().default("blue"),
  visibility,
});
const divider = z.object({ type: z.literal("horizontalrule"), visibility });

// Match textContent serialization in Koenig's web renderers. Quotes in
// code samples remain literal. Attribute values use escapeHtml instead.
function textContent(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\u00a0", "&nbsp;");
}

function renderCode(node: z.infer<typeof codeblock>, origin: string) {
  const caption = node.caption && cardHtml(node.caption, origin, "caption");
  if (!node.code.trim()) return "";
  const language = node.language ? ' class="language-' + escapeHtml(node.language) + '"' : "";
  const pre = `<pre><code${language}>${textContent(node.code)}</code></pre>`;
  return caption
    ? `<figure class="kg-card kg-code-card">${pre}<figcaption>${caption}</figcaption></figure>`
    : pre;
}

function renderButton(node: z.infer<typeof button>, origin: string) {
  if (!node.buttonUrl.trim()) return "";
  checkLink(node.buttonUrl, origin);
  const label = textContent(node.buttonText || "Button Title");
  const link = `<a href="${escapeHtml(node.buttonUrl)}" class="kg-btn kg-btn-accent">${label}</a>`;
  return `<div class="kg-card kg-button-card kg-align-${node.alignment || "center"}">${link}</div>`;
}

function renderCallout(node: z.infer<typeof callout>, origin: string) {
  const background = node.backgroundColor || "blue";
  const color = /^[a-zA-Z\d-]+$/.test(background) ? background : "white";
  const emoji = node.calloutEmoji
    ? `<div class="kg-callout-emoji">${textContent(node.calloutEmoji)}</div>`
    : "";
  const body = cardHtml(node.calloutText, origin, "callout");
  return `<div class="kg-card kg-callout-card kg-callout-card-${color}">${emoji}<div class="kg-callout-text">${body}</div></div>`;
}

const document = z.object({
  root: z.object({
    type: z.literal("root"),
    children: z.array(
      z.discriminatedUnion("type", [paragraph, image, codeblock, divider, button, callout]),
    ),
  }),
});

// Import plain paragraphs only. Reject the whole document if any markup
// cannot round-trip through the current Lexical renderer.
export function pageFromHtml(html: string) {
  if (html.length > 2_000_000) return;
  const block = { direction: null, format: "", indent: 0, version: 1 };
  const children = [];
  const paragraph = /\s*<p>([^<&]+)<\/p>\s*/iy;
  while (paragraph.lastIndex < html.length) {
    const match = paragraph.exec(html);
    if (!match || children.length >= 10_000) return;
    children.push({
      ...block,
      type: "paragraph",
      children: [
        {
          detail: 0,
          format: 0,
          mode: "normal",
          style: "",
          text: match[1],
          type: "extended-text",
          version: 1,
        },
      ],
    });
  }
  if (children.length) return JSON.stringify({ root: { ...block, type: "root", children } });
}

// Validate a rendering view. Persist the original JSON, including Koenig's
// version, direction and editor metadata, without reserializing the view.
export function renderLexical(serialized: string, origin: string) {
  const { root } = document.parse(JSON.parse(serialized));
  return root.children
    .map((block, index) => {
      if (block.type === "image") return renderImage(block, origin);
      if (block.type === "codeblock") return renderCode(block, origin);
      if (block.type === "horizontalrule") return "<hr>";
      if (block.type === "button") return renderButton(block, origin);
      if (block.type === "callout") return renderCallout(block, origin);
      if (!block.children.length && index === root.children.length - 1) return "";
      const inner = block.children
        .map((leaf) => {
          if (leaf.type === "linebreak") return "<br>";
          let value = escapeHtml(leaf.text);
          for (const [flag, tag] of [
            [16, "code"],
            [8, "u"],
            [4, "s"],
            [2, "em"],
            [1, "strong"],
          ] as const) {
            if (leaf.format & flag) value = "<" + tag + ">" + value + "</" + tag + ">";
          }
          return value;
        })
        .join("");
      return "<p>" + inner + "</p>";
    })
    .join("");
}
