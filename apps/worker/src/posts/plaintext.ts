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

function normalizeLines(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim().replace(/[ \t]+/g, " "))
    .join("\n");
}

function prose(nodes: Node[], preserveBreaks = false) {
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
  if (preserveBreaks) return normalizeLines(parts.join(""));
  return parts
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Ghost separates major headings from preceding blocks with an extra
// newline. Keep explicit breaks inside a quote distinct from block spacing.
export function articleText(childNodes: Node[], emailText?: (nodes: Node[]) => string) {
  const text = emailText ?? prose;
  const blocks: string[] = [];
  function append(value: string, heading = false) {
    if (blocks.length) blocks.push(heading ? "\n\n\n" : "\n\n");
    if (value || blocks.length) blocks.push(value);
  }
  let from = 0;
  function flush(end: number) {
    if (from === end) return;
    const value = text(childNodes.slice(from, end)).trim();
    if (value) append(value);
  }
  for (const [index, node] of childNodes.entries()) {
    if (!("tagName" in node)) continue;
    const heading = /^h[1-3]$/.test(node.tagName);
    if (!heading && !["ul", "ol", "blockquote", "p"].includes(node.tagName)) continue;
    flush(index);
    if (heading) {
      append(text(node.childNodes).trim(), true);
    } else if (node.tagName === "p") {
      // A retained empty paragraph still contributes a block boundary.
      append(emailText ? normalizeLines(emailText(node.childNodes)) : prose(node.childNodes, true));
    } else if (node.tagName === "blockquote") {
      if (emailText) {
        const lines = text(node.childNodes)
          .trim()
          .replace(/[ \t]+/g, " ")
          .split("\n");
        append(lines.map((line) => "> " + line.trim()).join("\n"));
      } else {
        append(prose(node.childNodes, true));
      }
    } else {
      append(listText(node, text));
    }
    from = index + 1;
  }
  flush(childNodes.length);
  return blocks.join("");
}

// Pass only HTML already authorized for this caller. The public API uses
// the anonymous projection, while Admin can read the full post.
export function contentText(html: string) {
  return articleText(parseFragment(html).childNodes);
}
