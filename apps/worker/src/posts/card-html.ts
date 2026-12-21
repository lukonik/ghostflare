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

export function checkLink(value: string, origin: string) {
  const url = new URL(value, origin);
  if (!["https:", "http:", "mailto:", "tel:"].includes(url.protocol))
    throw new Error("Unsupported card link");
}

function validate(node: DefaultTreeAdapterTypes.Element, origin: string) {
  const tag = node.tagName;
  if (!inline.has(tag) && tag !== "span" && tag !== "p") throw new Error("Unsupported card HTML");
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
      validate(node, origin);
      // Koenig wraps email personalization helpers in inline code while editing.
      const helper =
        field === "email" && node.tagName === "code" && /\{[^}]*\}/.test(serialize(node));
      node.childNodes = clean(node.childNodes);
      if (helper) return node.childNodes;
      // Callout's cleanDOM unwraps the nested editor's paragraph and span.
      if (field === "callout" && !inline.has(node.tagName)) return node.childNodes;
      return [node];
    });
  }
  fragment.childNodes = clean(fragment.childNodes);
  return serialize(fragment);
}
