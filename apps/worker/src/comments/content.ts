import sanitizeHtml from "sanitize-html";
import { parseFragment } from "parse5";

// Comment.onSaving uses a much narrower vocabulary than an article. Reuse
// Ghost's pinned parser and transform links even on staff-authored imports.
export function commentHtml(input: string) {
  const html = sanitizeHtml(input, {
    allowedTags: ["p", "br", "a", "blockquote"],
    allowedAttributes: { a: ["href", "target", "rel"] },
    selfClosing: ["br"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        target: "_blank",
        rel: "ugc noopener noreferrer nofollow",
      }),
    },
  });
  // Match Ghost's first interior run of empty paragraphs, but scan each
  // run only once, even for a large paste ending in a nonempty paragraph.
  let collapsed = false;
  return html
    .replace(/(?:<p>\s*<\/p>)+/g, (run, offset) => {
      if (!offset || offset + run.length === html.length) return "";
      if (collapsed) return run;
      collapsed = true;
      return "<p></p>";
    })
    .trim();
}

// Only sanitized persisted comments reach this function. Decode character
// references once, without turning escaped opening brackets into tags.
export function commentSnippet(html: string) {
  const text = html.replace(/<\/?(?:p|blockquote|br)\b[^>]*>/g, " ").replace(/<[^>]*>/g, "");
  return parseFragment(text)
    .childNodes.map((node) => ("value" in node ? node.value : ""))
    .join("")
    .trim()
    .replace(/\s+/g, " ");
}
