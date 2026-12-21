import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

// Pass only HTML already authorized for this caller. The public API uses
// the anonymous projection, while Admin can read the full post.
export function contentText(html: string) {
  if (!html) return "";
  const parts: string[] = [];
  function visit(nodes: DefaultTreeAdapterTypes.ChildNode[]) {
    for (const node of nodes) {
      if ("value" in node) parts.push(node.value);
      if (!("tagName" in node)) continue;
      if (node.tagName === "figcaption" || node.tagName === "img") continue;
      if (node.tagName === "br") parts.push("\n");
      const block = /^(?:p|pre|h[1-6]|blockquote)$/.test(node.tagName);
      if (block) parts.push("\n\n");
      visit(node.childNodes);
      if (block) parts.push("\n\n");
    }
  }
  visit(parseFragment(html).childNodes);
  return parts
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
