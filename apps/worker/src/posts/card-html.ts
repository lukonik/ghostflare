import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";

export const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// Match textContent serialization in Koenig's web renderers. Quotes in
// code samples remain literal. Attribute values use escapeHtml instead.
export function textContent(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\u00a0", "&nbsp;");
}

// The nested Koenig editors save HTML fragments in calloutText and caption.
// Validate the decoded nodes, including links, before emitting any markup.
const inline = new Set([
  "a",
  "strong",
  "em",
  "b",
  "i",
  "br",
  "code",
  "mark",
  "s",
  "del",
  "u",
  "sup",
  "sub",
]);
const formatting = new Set(["italic", "underline", "line-through"]);
// Older callouts can contain block markup from pasted text. The renderer
// unwraps these elements, retaining only their validated inline children.
const calloutBlocks = new Set([
  "div",
  "section",
  "blockquote",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);

export function checkLink(value: string, origin: string) {
  const url = new URL(value, origin);
  if (!["https:", "http:", "mailto:", "tel:"].includes(url.protocol))
    throw new Error("Unsupported card link");
}

// Fold repeated slashes in a site path before resolving dot segments.
// An absolute site URL skips the join. External URLs stay as supplied.
export function siteUrl(value: string, origin: string) {
  if (/^\/(?!\/)/.test(value)) {
    const path = value.replace(/([^:/])\/{2,}/g, "$1/");
    return new URL(origin + path).href;
  }
  const url = URL.parse(value);
  return url?.origin === origin ? url.href : value;
}

// An image, video or code caption is an HTML URL field in Ghost. Only expand root-relative
// anchors. Preserve the author's markup, including entities and code samples.
function captionLinks(html: string, origin: string) {
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  const offsets = new Set<number>();
  const nodes = [...fragment.childNodes];
  for (const node of nodes) {
    if (!("tagName" in node)) continue;
    for (const child of node.childNodes) nodes.push(child);
    const attr = node.sourceCodeLocation?.attrs?.href;
    if (node.tagName !== "a" || !attr) continue;
    const match = /^href\s*=\s*["']?(?=\/(?!\/))/i.exec(
      html.slice(attr.startOffset, attr.endOffset),
    );
    if (match) offsets.add(attr.startOffset + match[0].length);
  }
  let result = "";
  let from = 0;
  for (const offset of [...offsets].sort((a, b) => a - b)) {
    result += html.slice(from, offset) + origin;
    from = offset;
  }
  return result + html.slice(from);
}

export function resolveCardUrls(serialized: string, origin: string) {
  const original = { lexical: serialized, rendering: serialized };
  if (!/image|codeblock|button|file|audio|video|\\u/.test(serialized)) return original;
  const document = JSON.parse(serialized);
  const blocks = document?.root?.children;
  if (!Array.isArray(blocks)) return original;
  const buttons: { block: { buttonUrl: string }; href: string }[] = [];
  let changed = false;
  for (const block of blocks) {
    if (block?.type === "button" && typeof block.buttonUrl === "string") {
      const href = siteUrl(block.buttonUrl, origin);
      if (href !== block.buttonUrl) buttons.push({ block, href });
      continue;
    }
    if (block?.type === "file" || block?.type === "audio" || block?.type === "video") {
      const fields =
        block.type === "video" ? ["src", "thumbnailSrc", "customThumbnailSrc"] : ["src"];
      for (const field of fields) {
        const value = block[field];
        if (typeof value !== "string") continue;
        const href = siteUrl(value, origin);
        if (href === value) continue;
        block[field] = href;
        changed = true;
      }
      if (block.type !== "video") continue;
    } else if (block?.type !== "codeblock" && block?.type !== "image") continue;
    if (block.type === "image") {
      for (const field of ["src", "href"]) {
        const value = block[field];
        if (typeof value === "string" && /^\/(?!\/)/.test(value)) {
          block[field] = origin + value;
          changed = true;
        }
      }
    }
    if (typeof block.caption !== "string" || !/href/i.test(block.caption)) continue;
    const caption = captionLinks(block.caption, origin);
    if (caption === block.caption) continue;
    block.caption = caption;
    changed = true;
  }
  // The web renderer escapes the original button attribute before Ghost
  // resolves it. The stored Lexical URL is resolved independently.
  const rendering = changed ? JSON.stringify(document) : serialized;
  for (const { block, href } of buttons) block.buttonUrl = href;
  return { rendering, lexical: buttons.length ? JSON.stringify(document) : rendering };
}

function validate(node: DefaultTreeAdapterTypes.Element, origin: string, callout: boolean) {
  const tag = node.tagName;
  if (!inline.has(tag) && tag !== "span" && tag !== "p" && !(callout && calloutBlocks.has(tag)))
    throw new Error("Unsupported card HTML");
  for (const { name, value } of node.attrs) {
    if (tag === "a") {
      if (name === "href") {
        checkLink(value, origin);
        continue;
      }
      if (name === "title" || name === "rel" || (name === "target" && value === "_blank")) continue;
    }
    if (name === "dir" && /^(ltr|rtl|auto)$/.test(value)) continue;
    if (name === "style" && /^white-space: pre-wrap;?$/.test(value)) continue;
    if (name === "spellcheck" && value === "false") continue;
    if (name === "class" && value.split(/\s+/).every((token) => formatting.has(token))) continue;
    throw new Error("Unsupported card attribute");
  }
}

export function cardHtml(
  value: string,
  origin: string,
  field: "callout" | "caption" | "email",
  replace?: (value: string, isLink?: boolean) => string,
) {
  const fragment = parseFragment(value);
  function clean(nodes: DefaultTreeAdapterTypes.ChildNode[]): DefaultTreeAdapterTypes.ChildNode[] {
    return nodes.flatMap((node): DefaultTreeAdapterTypes.ChildNode[] => {
      if ("value" in node) {
        if (replace) node.value = replace(node.value);
        return [node];
      }
      if (!("tagName" in node)) throw new Error("Unsupported card content");
      const href = node.attrs.find((attr) => attr.name === "href");
      if (replace && href) href.value = replace(href.value, true);
      validate(node, origin, field === "callout");
      // Koenig wraps email personalization helpers in inline code while editing.
      const helper =
        field === "email" && node.tagName === "code" && /\{[^}]*\}/.test(serialize(node));
      node.childNodes = clean(node.childNodes);
      if (helper) return node.childNodes;
      if (field === "callout" && !inline.has(node.tagName)) return node.childNodes;
      return [node];
    });
  }
  fragment.childNodes = clean(fragment.childNodes);
  return serialize(fragment);
}
