import { mobiledocToLexical } from "@tryghost/kg-converters";
import { slugify } from "@tryghost/kg-utils";
import { z } from "zod";
import { contentImageWidths, defaultMaxWidth, isUploadedImage, resizedUrl } from "../media/path";
import { cardHtml, checkLink, escapeHtml, textContent } from "./card-html";
import { emailCards, emailDivider, renderEmailCard, type EmailTarget } from "./email-cards";
import { mediaCards, renderMediaCard } from "./media-cards";

const text = z.object({
  type: z.enum(["extended-text", "text"]),
  text: z.string(),
  format: z.number().int().min(0).max(127).default(0),
  style: z.literal("").optional(),
});
const inline = z.union([text, z.object({ type: z.literal("linebreak") })]);
const link = z.object({
  type: z.enum(["link", "extended-link"]),
  url: z.string(),
  title: z.string().nullish(),
  target: z.literal("_blank").nullish(),
  children: z.array(inline),
});
const paragraph = z.object({
  type: z.literal("paragraph"),
  children: z.array(z.union([inline, link])),
});
// Only paragraphs accept nested paragraphs on direct Admin writes. The
// editor lifts these into siblings before saving a pasted document.
const bodyParagraph = paragraph.extend({
  get children() {
    return z.array(z.union([inline, link, bodyParagraph]));
  },
});
const heading = paragraph.extend({
  type: z.enum(["heading", "extended-heading"]),
  tag: z.string(),
});
const quote = paragraph.extend({ type: z.enum(["quote", "extended-quote"]) });
const list = z.object({
  type: z.literal("list"),
  listType: z.enum(["bullet", "number"]),
  start: z.unknown().optional(),
  get children() {
    return z.array(
      z.object({
        type: z.literal("listitem"),
        children: z.array(z.union([inline, link, list])),
      }),
    );
  },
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
    email: z.object({ memberSegment: z.string() }).optional(),
    showOnEmail: z.boolean().optional(),
    segment: z.string().optional(),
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
  code: z.string().nullish(),
  language: z.string().nullish(),
  caption: z.string().nullish(),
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

function renderCode(node: z.infer<typeof codeblock>, origin: string, email?: EmailTarget) {
  const caption = node.caption && cardHtml(node.caption, origin, "caption");
  if (!node.code?.trim()) return "";
  const language = node.language
    ? ' class="language-' + textContent(node.language).replaceAll('"', "&quot;") + '"'
    : "";
  if (email) {
    // Ghost's newsletter renderer replaces figure and figcaption with divs
    // so that Outlook applies the margins.
    const pre =
      '<pre style="white-space: pre-wrap; overflow: auto; background: #15212A; padding: 15px; border-radius: 3px; line-height: 1.2; color: #ffffff;">' +
      `<code${language} style="font-size: 0.9em;">${textContent(node.code)}</code></pre>`;
    if (!caption) return pre;
    return (
      '<div class="kg-card kg-code-card" style="margin: 0 0 1.5em; padding: 0;">' +
      pre +
      '<div class="kg-card-figcaption" style="text-align: center; padding: 10px 0; line-height: 1.5; color: rgba(0, 0, 0, 0.6); font-size: 13px;">' +
      caption +
      "</div></div>"
    );
  }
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
      z.discriminatedUnion("type", [
        bodyParagraph,
        heading,
        quote,
        list,
        z.object({ type: z.literal("paywall") }),
        image,
        codeblock,
        divider,
        button,
        callout,
        ...emailCards,
        ...mediaCards.map((card) => card.extend({ visibility })),
      ]),
    ),
  }),
});

// Import plain paragraphs only. Reject the whole document if any markup
// cannot round-trip through the current Lexical renderer.
export function lexicalFromHtml(html: string) {
  if (html.length > 2_000_000) return;
  const block = { direction: null, format: "", indent: 0 };
  const children = [];
  const paragraph = /\s*<p>([^<&]+)<\/p>\s*/iy;
  while (paragraph.lastIndex < html.length) {
    const match = paragraph.exec(html);
    if (!match || children.length >= 10_000) return;
    children.push({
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
      ...block,
      type: "paragraph",
      version: 1,
    });
  }
  if (children.length)
    return JSON.stringify({ root: { children, ...block, type: "root", version: 1 } });
}

const emptyBlock = {
  children: [],
  direction: null,
  format: "",
  indent: 0,
  type: "paragraph",
  version: 1,
};
export const blankDocument = JSON.stringify({
  root: { ...emptyBlock, children: [emptyBlock], type: "root" },
});

export function lexicalFromMobiledoc(serialized: string) {
  const { sections } = JSON.parse(serialized);
  // An empty root cannot be opened by Koenig. Only a document without
  // sections gets the blank paragraph. An explicit empty paragraph has
  // its own direction and must go through the converter.
  if (!sections || (Array.isArray(sections) && sections.length === 0)) return blankDocument;
  const lexical = mobiledocToLexical(serialized);
  // A nonempty document made entirely of omitted sections is invalid.
  if (JSON.parse(lexical).root.children.length) return lexical;
}

function inlineText(leaf: z.infer<typeof inline>) {
  return leaf.type === "linebreak" ? "\n" : leaf.text;
}

// Koenig generates IDs from the unformatted text across all heading levels.
function headingId(block: z.infer<typeof heading>, counts: Map<string, number>) {
  const label = block.children
    .map((leaf) => ("url" in leaf ? leaf.children.map(inlineText).join("") : inlineText(leaf)))
    .join("");
  const id = slugify(label);
  const count = counts.get(id) ?? 0;
  counts.set(id, count + 1);
  return count ? id + "-" + count : id;
}

const formats = [
  [1, "strong"],
  [2, "em"],
  [4, "s"],
  [8, "u"],
  [16, "code"],
  [32, "sub"],
  [64, "sup"],
] as const;

const insideOut = [...formats].reverse();

function renderInline(leaf: z.infer<typeof inline>, encode: typeof textContent) {
  if (leaf.type === "linebreak") return "<br>";
  let value = encode(leaf.text);
  for (const [flag, tag] of insideOut) {
    if (leaf.format & flag) value = "<" + tag + ">" + value + "</" + tag + ">";
  }
  return value;
}

function renderLink(node: z.infer<typeof link>, origin: string, encode: typeof textContent) {
  checkLink(node.url, origin);
  const title = node.title ? ' title="' + escapeHtml(node.title) + '"' : "";
  const target = node.target ? ' target="_blank" rel="noopener noreferrer"' : "";
  return (
    '<a href="' +
    escapeHtml(node.url) +
    '"' +
    title +
    target +
    ">" +
    node.children.map((leaf) => renderInline(leaf, encode)).join("") +
    "</a>"
  );
}

function renderParagraph(block: z.infer<typeof bodyParagraph>, origin: string, last: boolean) {
  let blank = true;
  function children(node: z.infer<typeof bodyParagraph>): string {
    return node.children
      .map((leaf) => {
        if (leaf.type === "paragraph") return children(leaf);
        if ("url" in leaf) {
          if (leaf.children.some((child) => inlineText(child).trim())) blank = false;
          return renderLink(leaf, origin, escapeHtml);
        }
        if (inlineText(leaf).trim()) blank = false;
        if (leaf.type !== "linebreak" && !leaf.text) return "";
        return renderInline(leaf, escapeHtml);
      })
      .join("");
  }
  // Even an omitted paragraph must pass link validation.
  const html = children(block);
  return last && blank ? "" : "<p>" + html + "</p>";
}

type InlineChildren = z.infer<typeof paragraph>["children"];

// Open formats used again soonest on the outside, as in Koenig TextContent.
// Look ahead only until the same flag recurs or a link starts a fresh run.
function nextUse(children: InlineChildren, index: number, flag: number) {
  for (let i = index + 1; i < children.length; i++) {
    const node = children[i];
    if ("url" in node) break;
    if ("format" in node && node.format & flag) return i;
  }
  return Infinity;
}

function renderInlineRuns(children: InlineChildren, origin: string) {
  let html = "";
  const open: (typeof formats)[number][] = [];
  for (const [index, node] of children.entries()) {
    if ("url" in node) {
      checkLink(node.url, origin);
      html += `<a href="${escapeHtml(node.url)}">${renderInlineRuns(node.children, origin)}</a>`;
      continue;
    }
    if (node.type === "linebreak") {
      html += "<br>";
      continue;
    }
    const added = formats.filter((format) => node.format & format[0] && !open.includes(format));
    added.sort(([a], [b]) => nextUse(children, index, a) - nextUse(children, index, b));
    for (const format of added) {
      html += `<${format[1]}>`;
      open.push(format);
    }
    html += textContent(node.text);
    let next = index + 1;
    while (children[next]?.type === "linebreak") next++;
    const sibling = children[next];
    const keep = sibling && "format" in sibling ? sibling.format : 0;
    const close = open.findIndex(([flag]) => !(keep & flag));
    if (close >= 0) {
      for (const [, tag] of open.splice(close).reverse()) html += `</${tag}>`;
    }
  }
  return html;
}

type List = z.infer<typeof list>;
type ListItem = List["children"][number];

// Direct writes can put a list after inline text in one item. Ghost exports
// the descendants of that element without opening another list or item.
function listItemContent(item: ListItem, origin: string): string {
  let html = "";
  let run: InlineChildren = [];
  for (const child of item.children) {
    if (child.type !== "list") {
      run.push(child);
      continue;
    }
    html += renderInlineRuns(run, origin);
    run = [];
    for (const nested of child.children) html += listItemContent(nested, origin);
  }
  return html + renderInlineRuns(run, origin);
}

// Koenig stores an indented branch in a sibling listitem. Keep the preceding
// item open for that branch. A leading branch has no parent marker of its own.
function renderList(node: List, origin: string): string {
  const tag = node.listType === "number" ? "ol" : "ul";
  const start = Number.isInteger(node.start) && node.start !== 1 ? ` start="${node.start}"` : "";
  let html = `<${tag}${start}>`;
  let open = false;
  for (const item of node.children) {
    const first = item.children[0];
    if (first?.type === "list") {
      html += renderList(first, origin);
      // Only the first child renders in a wrapper. Still validate any trailing links.
      if (item.children.length > 1)
        listItemContent({ ...item, children: item.children.slice(1) }, origin);
      if (open) html += "</li>";
      open = false;
    } else {
      if (open) html += "</li>";
      html += "<li>" + listItemContent(item, origin);
      open = true;
    }
  }
  return html + (open ? "</li>" : "") + `</${tag}>`;
}

// Email card visibility is independent of access to the post. An
// unsegmented preview omits cards aimed exclusively at one status.
function emailCardVisible(rules: z.infer<typeof visibility>, status: string | null) {
  if (!rules) return true;
  if (!rules.email && rules.showOnEmail === false) return false;
  const segment = rules.email?.memberSegment ?? (rules.segment || "status:free,status:-free");
  if (segment === "status:free,status:-free") return true;
  if (status === "free") return segment === "status:free";
  return (
    status === "paid" && (segment === "status:-free" || (!rules.email && segment === "status:paid"))
  );
}

// Validate a rendering view. Persist the original JSON, including Koenig's
// version, direction and editor metadata, without reserializing the view.
export function renderLexical(serialized: string, origin: string, email?: EmailTarget) {
  const { root } = document.parse(JSON.parse(serialized));
  // Koenig saves a blank document as one empty paragraph. An empty root
  // cannot be reopened and must not replace a valid post or page.
  if (!email && !root.children.length) throw new Error("Empty Lexical root");
  const headingCounts = new Map<string, number>();
  return root.children
    .map((block, index) => {
      if (block.type === "paywall") return "<!--members-only-->";
      if (email && "visibility" in block && !emailCardVisible(block.visibility, email.status))
        return "";
      if (block.type === "email" || block.type === "email-cta")
        return renderEmailCard(block, origin, email);
      if (block.type === "image") return renderImage(block, origin);
      if (block.type === "codeblock") return renderCode(block, origin, email);
      if (block.type === "horizontalrule") return email ? emailDivider : "<hr>";
      if (block.type === "button") return renderButton(block, origin);
      if (block.type === "callout") return renderCallout(block, origin);
      if (block.type === "list") return renderList(block, origin);
      if (email && (block.type === "audio" || block.type === "video")) {
        const label = block.type === "audio" ? block.title || "Listen to audio" : "Watch video";
        return '<p><a href="' + escapeHtml(email.postUrl) + '">' + escapeHtml(label) + "</a></p>";
      }
      if (!("children" in block)) return renderMediaCard(block, origin);
      if (block.type === "paragraph")
        return renderParagraph(block, origin, index === root.children.length - 1);
      if (!("tag" in block)) {
        const text = renderInlineRuns(block.children, origin);
        return `<blockquote>${email ? `<p>${text}</p>` : text}</blockquote>`;
      }
      const inner = block.children
        .map((leaf) =>
          "url" in leaf ? renderLink(leaf, origin, textContent) : renderInline(leaf, textContent),
        )
        .join("");
      const tag = /^h\d+$/.test(block.tag) ? block.tag : "h2";
      return `<${tag} id="${headingId(block, headingCounts)}">${inner}</${tag}>`;
    })
    .join("");
}
