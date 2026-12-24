import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

type Node = DefaultTreeAdapterTypes.ChildNode;

// HTML parsing normally folds CRLF and CR to LF. The model keeps the
// original line endings in preformatted code, including in newsletter text.
export function parseArticle(html: string) {
  if (html.includes("\r")) {
    html = html.replace(/<pre\b[^>]*><code\b[^>]*>[^<]*/g, (sample) =>
      sample.replaceAll("\r", "&#13;"),
    );
  }
  return parseFragment(html);
}

function isList(node: Node): node is DefaultTreeAdapterTypes.Element & { tagName: "ol" | "ul" } {
  return "tagName" in node && (node.tagName === "ul" || node.tagName === "ol");
}

// Only lists inside an li drop the leading space on their markers. A first
// indented item can put a whole list directly inside another list instead.
export function listText(
  list: DefaultTreeAdapterTypes.Element,
  text: (nodes: Node[]) => string,
  nested = false,
): string {
  let number = Number(list.attrs.find(({ name }) => name === "start")?.value ?? 1);
  const rows: { marker: string; label: string }[] = [];
  let width = 0;
  for (const item of list.childNodes) {
    if (!("tagName" in item)) continue;
    if (isList(item)) {
      rows.push({ marker: "", label: listText(item, text) });
      continue;
    }
    if (item.tagName !== "li") continue;
    const marker = (nested ? "" : " ") + (list.tagName === "ol" ? number++ + ". " : "* ");
    width = Math.max(width, marker.length);
    const { childNodes } = item;
    const parts: string[] = [];
    let from = 0;
    function flush(end: number) {
      const nodes = childNodes.slice(from, end);
      // Only ordinary spacing collapses. NBSP next to a break is content.
      const label = text(nodes)
        .replace(/[ \t]+/g, " ")
        .replace(/^ | $/gm, "");
      if (label) parts.push(label);
    }
    for (const [index, child] of childNodes.entries()) {
      if (!isList(child)) continue;
      flush(index);
      const branch = listText(child, text, true);
      if (branch) parts.push(branch);
      from = index + 1;
    }
    flush(childNodes.length);
    rows.push({ marker, label: parts.join("\n") });
  }

  const indent = " ".repeat(width);
  return rows
    .map(({ marker, label }, index) => {
      const previous = rows[index - 1];
      const separator = !previous ? "" : !previous.marker && previous.label ? "\n\n" : "\n";
      return separator + marker.padEnd(width) + label.replaceAll("\n", "\n" + indent);
    })
    .join("");
}

function normalizeLines(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim().replace(/[ \t]+/g, " "))
    .join("\n");
}

function rawText(nodes: Node[]) {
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
  return parts.join("");
}

function prose(nodes: Node[], preserveBreaks = false) {
  const value = rawText(nodes);
  if (preserveBreaks) return normalizeLines(value);
  return value
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hasClass(node: DefaultTreeAdapterTypes.Element, name: string) {
  return node.attrs.some((attr) => attr.name === "class" && attr.value.split(/\s+/).includes(name));
}

function isCallout(node: Node | undefined) {
  return !!node && "tagName" in node && hasClass(node, "kg-callout-card");
}

// The web player contributes its labels but no caption. Ghost's template
// indentation survives in API plaintext, even between adjacent players.
function videoText(card: DefaultTreeAdapterTypes.Element) {
  const controls = rawText(card.childNodes).replace(/\s+/g, "");
  return (
    "\n".repeat(23) + controls.replace("/", "\n\n/").replace(/1×$/, "\n\n\n1×") + "\n".repeat(16)
  );
}

// The newsletter's spacer cell contributes a nonbreaking space and the
// linked poster has no label. Read its final href after click tracking.
function videoEmailText(card: DefaultTreeAdapterTypes.Element, text: (nodes: Node[]) => string) {
  const preview = card.childNodes.find((node) => "tagName" in node && node.tagName === "a");
  const href =
    preview && "tagName" in preview
      ? preview.attrs.find((attr) => attr.name === "href")?.value
      : "";
  const caption = card.childNodes.find(
    (node) => "tagName" in node && hasClass(node, "kg-card-figcaption"),
  );
  const nodes = caption && "childNodes" in caption ? caption.childNodes : [];
  const paragraph = nodes[0] && "tagName" in nodes[0] && nodes[0].tagName === "p";
  const label = normalizeLines(text(nodes)).replace(/\n\n$/, "");
  return (
    "\n".repeat(13) +
    "\u00a0" +
    "\n".repeat(5) +
    "[" +
    href +
    "]" +
    "\n".repeat(paragraph ? 7 : 5) +
    label +
    "\n"
  );
}

// The nested newsletter tables leave runs of newlines in both the plain
// article and the 500-character preheader. Preserve those boundaries even
// when the title or description row is absent. Read the final anchors so
// tracked messages use the actual destination of each link.
function fileTableText(table: DefaultTreeAdapterTypes.Element, text: (nodes: Node[]) => string) {
  let result = "\n".repeat(12);
  function visit(nodes: Node[]) {
    for (const node of nodes) {
      if (!("tagName" in node)) continue;
      if (node.tagName !== "a") {
        visit(node.childNodes);
        continue;
      }
      if (hasClass(node, "kg-file-title")) result += normalizeLines(text([node])) + "\n".repeat(6);
      else if (hasClass(node, "kg-file-description"))
        result += "\n" + normalizeLines(text([node])) + "\n".repeat(5);
      else if (hasClass(node, "kg-file-meta"))
        result += "\n" + normalizeLines(text([node])) + "\n".repeat(8);
      else result += text([node]).trim() + "\n".repeat(6);
    }
  }
  visit(table.childNodes);
  return result;
}

// Ghost's audio table has five linked regions, including an empty overlay.
// The table indentation survives as line breaks around their destinations.
function audioTableText(table: DefaultTreeAdapterTypes.Element, text: (nodes: Node[]) => string) {
  const links: string[] = [];
  function visit(nodes: Node[]) {
    for (const node of nodes) {
      if (!("tagName" in node)) continue;
      if (node.tagName === "a") links.push(normalizeLines(text([node])));
      else visit(node.childNodes);
    }
  }
  visit(table.childNodes);
  const [art, overlay, title, play, duration] = links;
  return (
    "\n".repeat(12) +
    art +
    "\n".repeat(3) +
    overlay +
    "\n".repeat(6) +
    title +
    "\n".repeat(10) +
    play +
    "\n".repeat(3) +
    duration +
    "\n".repeat(12)
  );
}

// Ghost separates major headings from preceding blocks with an extra
// newline. Keep explicit breaks inside a quote distinct from block spacing.
export function articleText(
  childNodes: Node[],
  emailText?: (nodes: Node[]) => string,
  paragraphText?: (node: DefaultTreeAdapterTypes.Element, text: string) => string,
) {
  // The outer div on an email CTA controls alignment. Its rules, body,
  // button and spacer paragraph contribute separate text blocks.
  if (emailText) {
    childNodes = childNodes.flatMap((node) =>
      "tagName" in node &&
      node.tagName === "div" &&
      (!node.attrs.length || hasClass(node, "align-center"))
        ? node.childNodes
        : [node],
    );
  }
  const text = emailText ?? prose;
  const blocks: string[] = [];
  function append(value: string, heading = false) {
    if (blocks.length) blocks.push(heading ? "\n\n\n" : "\n\n");
    if (value || blocks.length) blocks.push(value);
  }
  let from = 0;
  function flush(end: number) {
    if (from === end) return;
    const run = childNodes.slice(from, end);
    // The emoji and text divs are inline in Ghost's text conversion. Adjacent
    // callouts also share a line. Only literal breaks introduce newlines.
    if (run.some(isCallout)) {
      const inline = run.flatMap((node) => {
        if (!("tagName" in node)) return [node];
        if (emailText && hasClass(node, "kg-image-card")) {
          const [image, caption] = node.childNodes;
          return caption && "childNodes" in caption ? [image, ...caption.childNodes] : [image];
        }
        if (!isCallout(node)) return [node];
        return node.childNodes.flatMap((part) => ("childNodes" in part ? part.childNodes : [part]));
      });
      const value = (emailText ?? rawText)(inline)
        .replace(/[ \t]+/g, " ")
        .replace(/^ | $/gm, "");
      if (value.replaceAll("\n", "")) append(value);
      else if (value) blocks.push(value);
      return;
    }
    // Koenig puts a literal newline on either side of a gated block.
    // Removing the block leaves both newlines between the public paragraphs.
    if (
      !emailText &&
      run.some(
        (node) => node.nodeName === "#text" && "value" in node && node.value.startsWith("\n"),
      )
    ) {
      const value = prose(run, true);
      if (value.trim()) append(value);
      else blocks.push(value);
      return;
    }
    const value = text(run).trim();
    if (value) append(value);
  }
  for (const [index, node] of childNodes.entries()) {
    if (!("tagName" in node)) continue;
    if (hasClass(node, "kg-video-card")) {
      flush(index);
      const previous = childNodes[index - 1];
      if (emailText) blocks.push(videoEmailText(node, emailText));
      else if (previous && "tagName" in previous && hasClass(previous, "kg-video-card"))
        blocks.push(videoText(node));
      else append(videoText(node));
      from = index + 1;
      continue;
    }
    // Preserve every space inside pre, including indentation and trailing
    // blank lines. Web excerpts omit the caption. Email includes it.
    const pre = hasClass(node, "kg-code-card") ? node.childNodes[0] : node;
    if (pre && "tagName" in pre && pre.tagName === "pre") {
      flush(index);
      append(rawText(pre.childNodes));
      if (emailText && pre !== node) {
        const wrapper = node.childNodes[1];
        if (wrapper && "tagName" in wrapper) {
          const caption = emailText(wrapper.childNodes);
          // A blank paragraph or break still contributes its line breaks.
          if (caption.trim()) append(caption.trim());
          else blocks.push(caption.replace(/[ \t]/g, ""));
        }
      }
      from = index + 1;
      continue;
    }
    if (emailText && node.tagName === "table" && hasClass(node, "kg-audio-card")) {
      flush(index);
      append(audioTableText(node, emailText));
      from = index + 1;
      continue;
    }
    if (emailText && node.tagName === "table" && hasClass(node, "kg-file-card")) {
      flush(index);
      append(fileTableText(node, emailText));
      from = index + 1;
      continue;
    }
    if (emailText && node.tagName === "hr") {
      flush(index);
      append(emailText([node]).trim());
      from = index + 1;
      continue;
    }
    if (emailText && (hasClass(node, "kg-button-card") || hasClass(node, "btn-accent"))) {
      flush(index);
      append(normalizeLines(emailText(node.childNodes).trim()));
      from = index + 1;
      continue;
    }
    if (emailText && hasClass(node, "kg-image-card")) {
      const [image, caption] = node.childNodes;
      const first = caption && "tagName" in caption ? caption.childNodes[0] : undefined;
      const paragraph = first && "tagName" in first && first.tagName === "p";
      // An inline caption continues adjacent callouts. A caption that
      // starts a paragraph still has a block boundary of its own.
      if (!paragraph && (isCallout(childNodes[index - 1]) || isCallout(childNodes[index + 1])))
        continue;
      flush(index);
      // An image contributes no text of its own. A linked image contributes
      // its destination immediately before an inline caption.
      const href =
        image && "tagName" in image && image.tagName === "a"
          ? image.attrs.find((attr) => attr.name === "href")?.value
          : undefined;
      const link = href && href !== "#" ? href.replace(/^mailto:/i, "") : "";
      if (caption && "tagName" in caption) {
        const line = emailText(caption.childNodes).replace(/[ \t]+/g, " ");
        if (line.trim()) {
          const gap = paragraph ? "\n\n" : "";
          append((link + gap + line).trim());
        } else {
          if (link) append(link);
          blocks.push(line.replaceAll(" ", ""));
        }
      } else if (link) append(link);
      from = index + 1;
      continue;
    }
    if (emailText && node.tagName === "table" && hasClass(node, "kg-hr-card")) {
      flush(index);
      // The nested presentation cell contributes a nonbreaking space.
      append(emailText([node]).trim());
      append("\u00a0");
      from = index + 1;
      continue;
    }
    const heading = /^h[1-3]$/.test(node.tagName);
    if (!heading && !["ul", "ol", "blockquote", "p"].includes(node.tagName)) continue;
    flush(index);
    if (heading) {
      append(text(node.childNodes).trim(), true);
    } else if (node.tagName === "p") {
      // A retained empty paragraph still contributes a block boundary.
      const value = emailText
        ? normalizeLines(emailText(node.childNodes))
        : prose(node.childNodes, true);
      append(paragraphText ? paragraphText(node, value) : value);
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
      append(listText(node, emailText ?? rawText));
    }
    from = index + 1;
  }
  flush(childNodes.length);
  return blocks.join("");
}

// Pass only HTML already authorized for this caller. The public API uses
// the anonymous projection, while Admin can read the full post.
export function contentText(html: string) {
  return articleText(parseArticle(html).childNodes);
}
