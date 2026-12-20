import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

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

function tagged(href: string, site: URL) {
  const url = URL.parse(href);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return;
  if (
    url.origin === site.origin ||
    excluded.has(url.hostname) ||
    url.hostname.endsWith(".doubleclick.net") ||
    url.hostname.endsWith(".substack.com") ||
    ["ref", "utm_source", "source"].some((name) => url.searchParams.has(name))
  )
    return url.href;
  const ref = encodeURIComponent(site.hostname.replace(/^www\./, ""));
  // Keep the original query encoding, including literal slashes.
  return url.href.split("#")[0] + (url.search ? "&" : "?") + "ref=" + ref + url.hash;
}

// Run only on access-checked reader HTML. Preserve the rest of the stored
// markup byte for byte, including quotes and example links inside code.
export function readerHtml(html: string, origin: string) {
  if (!html.includes("<a ")) return html;
  const site = new URL(origin);
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  let output = "";
  let cursor = 0;
  function visit(nodes: DefaultTreeAdapterTypes.ChildNode[]) {
    for (const node of nodes) {
      if (!("tagName" in node)) continue;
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
