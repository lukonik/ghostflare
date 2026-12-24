import { gatedWebCard } from "@ghostflare/database";
import { mobiledocToLexical } from "@tryghost/kg-converters";
import { slugify } from "@tryghost/kg-utils";
import { decodeHTMLStrict } from "entities";
import { z } from "zod";
import { imageCard, renderImage } from "./image-card";
import { cardHtml, checkLink, escapeHtml, siteUrl, textContent } from "./card-html";
import {
  emailButton,
  emailCards,
  emailCalloutStyle,
  emailDivider,
  emailFigure,
  renderEmailCard,
  splitsNewsletter,
  type EmailTarget,
} from "./email-cards";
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
// Only accept audiences the reader projection can enforce. A restricted
// current-format card needs both objects or Koenig treats it as legacy.
const allMembers = "status:free,status:-free";
const visibility = z
  .object({
    web: z.object({
      nonMember: z.literal(true),
      memberSegment: z.literal(allMembers),
    }),
    emailOnly: z.literal(false).optional(),
    showOnWeb: z.literal(true).optional(),
    email: z.object({ memberSegment: z.string() }).optional(),
    showOnEmail: z.boolean().optional(),
    segment: z.string().optional(),
  })
  .optional();
const restrictedVisibility = visibility.unwrap().extend({
  web: z.discriminatedUnion("nonMember", [
    z.object({
      nonMember: z.literal(false),
      memberSegment: z.enum(["", "status:free", "status:-free", allMembers]),
    }),
    z.object({
      nonMember: z.literal(true),
      memberSegment: z.enum(["", "status:free", "status:-free"]),
    }),
  ]),
  email: z.object({ memberSegment: z.string() }),
});
const currentVisibility = visibility.or(restrictedVisibility);
// After the known audiences, Koenig hides an unrecognized segment even
// from guests. Only normalize the rendering view, keeping email independent.
const unknownButtonAudience = restrictedVisibility.extend({
  web: z
    .object({ nonMember: z.boolean(), memberSegment: z.string() })
    .transform(() => ({ nonMember: false, memberSegment: "" }) as const),
});
// Keep the two legacy formats separate. A partially specified current
// audience must not fall through to legacy defaults. Only the rendering
// view gets a web audience, so Admin reads retain the original flags.
const legacySegment = z
  .enum(["", "status:free", "status:paid", "status:-free", "status:-free+status:-paid", allMembers])
  .optional();
const legacyButton = z
  .union([
    z.strictObject({ emailOnly: z.boolean(), segment: legacySegment }),
    // Koenig defaults both audiences to everyone for {} or a segment alone.
    z.strictObject({
      showOnWeb: z.boolean().optional(),
      showOnEmail: z.boolean().optional(),
      segment: legacySegment,
    }),
  ])
  .transform((rules) => {
    // A missing web flag defaults to public, even when email is disabled or segmented.
    const publicWeb = "emailOnly" in rules ? !rules.emailOnly : (rules.showOnWeb ?? true);
    return {
      web: publicWeb
        ? ({ nonMember: true, memberSegment: allMembers } as const)
        : ({ nonMember: false, memberSegment: "" } as const),
      email: { memberSegment: emailSegment(rules) },
    };
  });
const codeblock = z.object({
  type: z.literal("codeblock"),
  code: z.string().nullish(),
  language: z.string().nullish(),
  caption: z.string().nullish(),
  visibility,
});
const button = z.object({
  type: z.literal("button"),
  buttonText: z.string().nullish(),
  buttonUrl: z.string().nullish(),
  alignment: z.enum(["left", "center", "right", ""]).nullish(),
  visibility: currentVisibility.or(unknownButtonAudience).or(legacyButton),
});
const callout = z.object({
  type: z.literal("callout"),
  calloutText: z.string().nullish(),
  calloutEmoji: z.string().nullish(),
  backgroundColor: z.string().nullish(),
  visibility: currentVisibility,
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
    return caption ? emailFigure("kg-card kg-code-card", pre, caption) : pre;
  }
  const pre = `<pre><code${language}>${textContent(node.code)}</code></pre>`;
  return caption
    ? `<figure class="kg-card kg-code-card">${pre}<figcaption>${caption}</figcaption></figure>`
    : pre;
}

type WebAudience = NonNullable<z.infer<typeof currentVisibility>>["web"];

function restrictedWeb(web?: WebAudience) {
  if (!web || (web.nonMember && web.memberSegment === allMembers)) return;
  return web;
}

// Render and validate the entire card first, even if only email readers can see it.
function renderWebCard(html: string, audience?: WebAudience) {
  const web = restrictedWeb(audience);
  if (!html || !web) return html;
  if (web.nonMember) return gatedWebCard(html, web);
  if (web.memberSegment === "") return "";
  return gatedWebCard(html, { nonMember: false, memberSegment: web.memberSegment });
}

function renderButton(node: z.infer<typeof button>, origin: string, email?: EmailTarget) {
  if (!node.buttonUrl?.trim()) return "";
  checkLink(node.buttonUrl, origin);
  // Koenig decodes complete entities for the email template. Check that
  // destination on save, before a newsletter preview or delivery can use it.
  const emailHref = decodeHTMLStrict(siteUrl(node.buttonUrl, origin));
  checkLink(emailHref, origin);
  const label = node.buttonText || "Button Title";
  const alignment = node.alignment || "center";
  if (email) return emailButton(alignment, emailHref, decodeHTMLStrict(label));
  const href = siteUrl(textContent(node.buttonUrl).replaceAll('"', "&quot;"), origin);
  const link = `<a href="${href}" class="kg-btn kg-btn-accent">${textContent(label)}</a>`;
  const html = `<div class="kg-card kg-button-card kg-align-${alignment}">${link}</div>`;
  return renderWebCard(html, node.visibility?.web);
}

function renderCallout(node: z.infer<typeof callout>, origin: string, email?: EmailTarget) {
  const background = node.backgroundColor || "blue";
  const color = /^[a-zA-Z\d-]+$/.test(background) ? background : "white";
  const icon = node.calloutEmoji ?? "💡";
  const iconStyle = email ? ' style="padding-right: 12px; font-size: 20px;"' : "";
  const emoji = icon ? `<div class="kg-callout-emoji"${iconStyle}>${textContent(icon)}</div>` : "";
  // Ghost expands root-relative anchors in web HTML only. The saved card
  // and the newsletter preheader retain the author's original destination.
  function webLink(value: string, isLink?: boolean) {
    if (!isLink || !/^\/(?!\/)/.test(value)) return value;
    // The web URL join also folds repeated slashes in query parameters.
    return new URL(value, origin).href.replace(/([^:/])\/{2,}/g, "$1/");
  }
  const body = cardHtml(node.calloutText ?? "", origin, "callout", email ? undefined : webLink);
  const style = email ? emailCalloutStyle(color) : "";
  const html = `<div class="kg-card kg-callout-card kg-callout-card-${color}"${style}>${emoji}<div class="kg-callout-text">${body}</div></div>`;
  return email ? html : renderWebCard(html, node.visibility?.web);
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
        imageCard.extend({ visibility: currentVisibility }),
        codeblock,
        divider,
        button,
        callout,
        ...emailCards,
        mediaCards.file.extend({ visibility: currentVisibility }),
        mediaCards.audio.extend({ visibility: currentVisibility }),
        mediaCards.video.extend({ visibility: currentVisibility }),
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

type CardRules = Pick<
  NonNullable<z.infer<typeof visibility>>,
  "email" | "showOnEmail" | "segment"
> & {
  emailOnly?: boolean;
};

// Koenig only interprets a legacy segment with showOnEmail or emailOnly,
// even emailOnly: false. The old format used a blank segment for everyone.
// The combined segment is valid only in the current email object.
function emailSegment({ email, showOnEmail, emailOnly, segment }: CardRules) {
  if (email) return email.memberSegment;
  if (showOnEmail == null && emailOnly == null) return allMembers;
  if (showOnEmail === false) return "";
  if (!segment) return allMembers;
  if (segment === "status:free") return segment;
  if (segment === "status:paid" || segment === "status:-free") return "status:-free";
  return "";
}

// Email card visibility is independent of access to the post. An
// unsegmented preview omits cards aimed exclusively at one status.
function emailCardVisible(rules: CardRules | undefined, status: string | null) {
  if (!rules) return true;
  const segment = emailSegment(rules);
  if (segment === allMembers) return true;
  if (status === "free") return segment === "status:free";
  return status === "paid" && segment === "status:-free";
}

// Ghost checks the saved tree, including metadata outside the rendering
// schema and cards that have already disappeared from this audience's HTML.
type SavedNode = {
  visibility?: CardRules & {
    web?: { nonMember?: boolean; memberSegment?: string };
    showOnWeb?: boolean;
  };
  children?: SavedNode[];
};

function hasRestrictedCards(nodes?: SavedNode[]): boolean {
  return (
    Array.isArray(nodes) &&
    nodes.some((node) => {
      const rules = node?.visibility;
      if (
        rules &&
        (rules.emailOnly ||
          rules.showOnWeb === false ||
          rules.web?.nonMember === false ||
          (rules.web?.memberSegment ?? allMembers) !== allMembers ||
          !emailCardVisible(rules, null))
      )
        return true;
      return hasRestrictedCards(node?.children);
    })
  );
}

// Validate a rendering view. Persist the original JSON, including Koenig's
// version, direction and editor metadata, without reserializing the view.
function renderBlocks({ root }: z.infer<typeof document>, origin: string, email?: EmailTarget) {
  // Koenig saves a blank document as one empty paragraph. An empty root
  // cannot be reopened and must not replace a valid post or page.
  if (!email && !root.children.length) throw new Error("Empty Lexical root");
  const headingCounts = new Map<string, number>();
  return root.children.map((block, index) => {
    if (block.type === "paywall") return "<!--members-only-->";
    // Koenig doesn't give code or horizontal rules a card audience. Their
    // saved metadata still counts when choosing a preheader, and the post
    // paywall applies to the whole rendered article.
    if (block.type === "codeblock") return renderCode(block, origin, email);
    if (block.type === "horizontalrule") return email ? emailDivider : "<hr>";
    if (email && "visibility" in block && !emailCardVisible(block.visibility, email.status))
      return "";
    if (block.type === "email" || block.type === "email-cta")
      return renderEmailCard(block, origin, email);
    if (block.type === "image") {
      const html = renderImage(block, origin, !!email);
      return email ? html : renderWebCard(html, block.visibility?.web);
    }
    if (block.type === "button") return renderButton(block, origin, email);
    if (block.type === "callout") return renderCallout(block, origin, email);
    if (block.type === "list") return renderList(block, origin);
    if (!("children" in block)) {
      const web = block.visibility?.web;
      // A newsletter recipient may not see the download or player on the site.
      const href = email && restrictedWeb(web) ? block.src : email?.postUrl;
      const html = renderMediaCard(block, origin, href);
      return email ? html : renderWebCard(html, web);
    }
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
  });
}

function blockHtml(block: string | { html: string }) {
  return typeof block === "string" ? block : block.html;
}

export function renderLexical(serialized: string, origin: string, email?: EmailTarget) {
  return renderBlocks(document.parse(JSON.parse(serialized)), origin, email)
    .map(blockHtml)
    .join("");
}

// Preserve helper markers until the preheader cutoff. The template and
// personalized article must have the same paywall.
export function renderNewsletter(serialized: string, origin: string, target: EmailTarget) {
  const saved = JSON.parse(serialized);
  const view = document.parse(saved);
  const blocks = renderBlocks(view, origin, target);
  // Defer ordinary paragraph helpers until after link tracking and plaintext
  // conversion. Email cards have already applied their own substitutions.
  const html = blocks
    .map((block, index) => {
      const value = blockHtml(block);
      return view.root.children[index].type === "paragraph" && value.includes("%%{")
        ? value.replace("<p>", "<p data-email-helpers>")
        : value;
    })
    .join("");
  const template = blocks.some((block) => typeof block !== "string")
    ? blocks.map((block) => (typeof block === "string" ? block : block.template)).join("")
    : html;
  const segmentedCta = view.root.children.some(
    (block) => block.type === "email-cta" && splitsNewsletter(block),
  );
  return { html, template, segmentedCta, restrictedCards: hasRestrictedCards(saved.root.children) };
}
