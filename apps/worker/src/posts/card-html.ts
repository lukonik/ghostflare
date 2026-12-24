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

// Replace only the URL range. Re-serializing the fragment would change
// entities, quotes and whitespace in the author's editable HTML.
function htmlLinks(html: string, origin: string, email = false) {
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  // HTML recovery can reconstruct two anchors from a single opening tag.
  const edits = new Map<number, { end: number; href: string }>();
  const nodes = [...fragment.childNodes];
  for (const node of nodes) {
    if (!("tagName" in node)) continue;
    if (email && node.tagName === "code") continue;
    for (const child of node.childNodes) nodes.push(child);
    const attr = node.sourceCodeLocation?.attrs?.href;
    if (node.tagName !== "a" || !attr) continue;
    const source = html.slice(attr.startOffset, attr.endOffset);
    if (email) {
      // Ghost transforms quoted href attributes outside code samples.
      const match = /^href=(["'])(\/(?!\/)[\s\S]*)\1$/i.exec(source);
      if (match)
        edits.set(attr.startOffset + source.length - match[2].length - 1, {
          end: attr.endOffset - 1,
          href: siteUrl(match[2], origin),
        });
    } else {
      const prefix = /^href\s*=\s*["']?(?=\/(?!\/))/i.exec(source);
      if (prefix) {
        const start = attr.startOffset + prefix[0].length;
        edits.set(start, { end: start, href: origin });
      }
    }
  }
  let result = "";
  let from = 0;
  for (const [start, { end, href }] of [...edits].sort(([a], [b]) => a - b)) {
    result += html.slice(from, start) + href;
    from = end;
  }
  return result + html.slice(from);
}

export function resolveCardUrls(serialized: string, origin: string) {
  const original = { lexical: serialized, rendering: serialized };
  if (!/image|codeblock|button|file|audio|video|email|link|\\u/.test(serialized)) return original;
  const document = JSON.parse(serialized);
  const blocks = document?.root?.children;
  if (!Array.isArray(blocks)) return original;
  const buttons: { block: { buttonUrl: string }; href: string }[] = [];
  let changed = false;
  for (const block of blocks) {
    if (block?.type === "paragraph" && Array.isArray(block.children)) {
      for (const child of block.children) {
        if (child?.type !== "link" || typeof child.url !== "string" || !/^\/(?!\/)/.test(child.url))
          continue;
        child.url = siteUrl(child.url, origin);
        changed = true;
      }
      continue;
    }
    if (block?.type === "email" || block?.type === "email-cta") {
      if (typeof block.html === "string" && /href/i.test(block.html)) {
        const html = htmlLinks(block.html, origin, true);
        if (html !== block.html) {
          block.html = html;
          changed = true;
        }
      }
      if (block.type === "email-cta" && typeof block.buttonUrl === "string") {
        const href = siteUrl(block.buttonUrl, origin);
        if (href !== block.buttonUrl) {
          block.buttonUrl = href;
          changed = true;
        }
      }
      continue;
    }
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
    const caption = htmlLinks(block.caption, origin);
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

function nodeText(node: DefaultTreeAdapterTypes.ChildNode): string {
  if ("value" in node) return node.value;
  return "childNodes" in node ? node.childNodes.map(nodeText).join("") : "";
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
      if (field === "email" && replace && node.tagName === "a") {
        const title = node.attrs.find((attr) => attr.name === "title");
        if (title) title.value = replace(title.value);
      }
      validate(node, origin, field === "callout");
      // Koenig wraps email personalization helpers in inline code while editing.
      const helper =
        field === "email" && node.tagName === "code" && /\{[^}]*\}/.test(nodeText(node));
      node.childNodes = clean(node.childNodes);
      if (helper) return node.childNodes;
      if (field === "callout" && !inline.has(node.tagName)) return node.childNodes;
      return [node];
    });
  }
  fragment.childNodes = clean(fragment.childNodes);
  return serialize(fragment);
}
