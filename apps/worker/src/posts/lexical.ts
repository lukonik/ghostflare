import { z } from "zod";
import { contentImagePath } from "../media/path";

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
  visibility: z
    .object({
      web: z.object({
        nonMember: z.literal(true),
        memberSegment: z.literal("status:free,status:-free"),
      }),
    })
    .optional(),
});

function renderImage(node: z.infer<typeof image>, origin: string) {
  const src = new URL(node.src);
  if (
    src.origin !== origin ||
    src.href !== node.src ||
    src.username ||
    src.password ||
    !contentImagePath.test(src.pathname) ||
    src.search ||
    src.hash
  )
    throw new Error("Invalid image URL");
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
    ' width="' +
    node.width +
    '" height="' +
    node.height +
    '">';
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
const document = z.object({
  root: z.object({
    type: z.literal("root"),
    children: z.array(z.discriminatedUnion("type", [paragraph, image])),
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
