import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { isUploadedImage } from "../media/path";
import { imageAttributes } from "./image-card";

// Ghost's OutboundLinkTagger skips services where adding a ref breaks links.
const excluded = new Set([
  "facebook.com",
  "www.facebook.com",
  "web.archive.org",
  "archive.org",
  "www.federalreserve.gov",
  "www.chicagomag.com",
  "bailii.org",
  "www.bailii.org",
]);

export function tagged(href: string, site: URL, newsletterRef?: string) {
  const url = URL.parse(href);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return;
  if (
    (url.origin === site.origin && !newsletterRef) ||
    excluded.has(url.hostname) ||
    url.hostname.endsWith(".doubleclick.net") ||
    url.hostname.endsWith(".substack.com") ||
    ["ref", "utm_source", "source"].some((name) => url.searchParams.has(name))
  )
    return url.href;
  const ref = encodeURIComponent(newsletterRef || site.hostname.replace(/^www\./, ""));
  // Keep the original query encoding, including literal slashes.
  return url.href.split("#")[0] + (url.search ? "&" : "?") + "ref=" + ref + url.hash;
}

// Pre-0012 posts have the original dimensions but no responsive markup.
// Upgrade only the old renderer's adjacent width/height attributes, without
// rewriting the stored document or changing its revision on a read.
function legacyImage(node: DefaultTreeAdapterTypes.Element, html: string, origin: string) {
  const locations = node.sourceCodeLocation?.attrs;
  if (!locations?.width || !locations.height || locations.srcset) return;
  const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
  if (attrs.class !== "kg-image" || !isUploadedImage(attrs.src, origin)) return;
  const width = Number(attrs.width);
  const height = Number(attrs.height);
  const start = locations.width.startOffset;
  const end = locations.height.endOffset;
  if (html.slice(start, end) !== `width="${width}" height="${height}"`) return;
  const parent = node.parentNode;
  const figure =
    parent && "tagName" in parent && parent.tagName === "a" ? parent.parentNode : parent;
  if (!figure || !("tagName" in figure) || figure.tagName !== "figure") return;
  const classes = figure.attrs.find((a) => a.name === "class")?.value.split(" ");
  if (!classes?.includes("kg-image-card")) return;
  const cardWidth = classes.includes("kg-width-wide")
    ? "wide"
    : classes.includes("kg-width-full")
      ? "full"
      : "regular";
  return { start, end, text: imageAttributes({ src: attrs.src, width, height, cardWidth }) };
}

// Run only on access-checked reader HTML. Preserve the rest of the stored
// markup byte for byte, including quotes and example links inside code.
export function readerHtml(html: string, origin: string) {
  if (!html.includes("<a ") && !html.includes('class="kg-image"')) return html;
  const site = new URL(origin);
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  let output = "";
  let cursor = 0;
  function visit(nodes: DefaultTreeAdapterTypes.ChildNode[]) {
    for (const node of nodes) {
      if (!("tagName" in node)) continue;
      if (node.tagName === "img") {
        const change = legacyImage(node, html, origin);
        if (change) {
          output += html.slice(cursor, change.start) + change.text;
          cursor = change.end;
        }
      }
      const position = node.sourceCodeLocation?.attrs?.href;
      if (node.tagName === "a" && position) {
        const href = node.attrs.find((a) => a.name === "href")?.value;
        const url = href && tagged(href, site);
        if (url) {
          // Match LinkReplacer's literal query separators, but keep entity-like
          // values and attribute delimiters from changing the destination.
          const safe = url.replace(/&(?!(?:[a-zA-Z0-9]+)=)/g, "&amp;").replaceAll('"', "&quot;");
          output += html.slice(cursor, position.startOffset) + 'href="' + safe + '"';
          cursor = position.endOffset;
        }
      }
      visit(node.childNodes);
    }
  }
  visit(fragment.childNodes);
  return output + html.slice(cursor);
}
