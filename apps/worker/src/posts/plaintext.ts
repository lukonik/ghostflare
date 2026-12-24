import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

type Node = DefaultTreeAdapterTypes.ChildNode;

// Ghost aligns continuation lines and item text to the widest marker in
// each list. Keep this padding separate from prose whitespace cleanup.
export function listText(list: DefaultTreeAdapterTypes.Element, text: (nodes: Node[]) => string) {
  const start = Number(list.attrs.find(({ name }) => name === "start")?.value ?? 1);
  const items = list.childNodes.filter(
    (node): node is DefaultTreeAdapterTypes.Element => "tagName" in node && node.tagName === "li",
  );
  const marker = (index: number) => (list.tagName === "ol" ? ` ${start + index}. ` : " * ");
  const width = Math.max(marker(0).length, marker(items.length - 1).length);
  return items
    .map((item, index) => {
      const label = text(item.childNodes)
        .replace(/[ \t]+/g, " ")
        .trim();
      return marker(index).padEnd(width) + label.replaceAll("\n", "\n" + " ".repeat(width));
    })
    .join("\n");
}

function prose(nodes: Node[]) {
  const parts: string[] = [];
  function visit(nodes: Node[]) {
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
  visit(nodes);
  return parts
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Pass only HTML already authorized for this caller. The public API uses
// the anonymous projection, while Admin can read the full post.
export function contentText(html: string) {
  if (!html) return "";
  const { childNodes } = parseFragment(html);
  const blocks: string[] = [];
  let from = 0;
  for (const [index, node] of childNodes.entries()) {
    if (!("tagName" in node) || (node.tagName !== "ul" && node.tagName !== "ol")) continue;
    if (from < index) blocks.push(prose(childNodes.slice(from, index)));
    blocks.push(listText(node, prose));
    from = index + 1;
  }
  if (!from) return prose(childNodes);
  blocks.push(prose(childNodes.slice(from)));
  return blocks.filter(Boolean).join("\n\n");
}
