import { imageSize } from "image-size";
import { parseFragment, serializeOuter, type DefaultTreeAdapterTypes } from "parse5";
import { assetType, thumbnailMimes } from "./assets";
import { failure } from "../auth/http";

// Static SVG thumbnails only. Rebuild the tree from an allowlist without
// scripts, foreign content, event handlers, animation, or external references.
const elements = new Set(
  "svg g circle ellipse rect line polyline polygon path text tspan title desc".split(" "),
);
const attributes = new Set(
  "version width height viewBox preserveAspectRatio x y x1 y1 x2 y2 cx cy r rx ry d points transform fill fill-rule stroke stroke-width stroke-linecap stroke-linejoin opacity font-size text-anchor".split(
    " ",
  ),
);
function clean(node: DefaultTreeAdapterTypes.Element) {
  node.attrs = node.attrs.filter(({ name, value, prefix }) => {
    if (prefix) return false;
    if (name === "xmlns") return value === "http://www.w3.org/2000/svg";
    if (name === "style")
      return value
        .split(";")
        .every(
          (rule) =>
            !rule.trim() ||
            (rule.length <= 128 &&
              /^(?:fill|stroke|stroke-width|opacity)\s*:\s*(?:[\w#.% -]+|rgba?\([\d.,% ]+\))$/i.test(
                rule.trim(),
              )),
        );
    return attributes.has(name) && /^[\w#.,%+ ()-]*$/.test(value) && !/url\s*\(/i.test(value);
  });
  node.childNodes = node.childNodes.filter((child) => {
    if (child.nodeName === "#text") return true;
    if (!("tagName" in child) || !elements.has(child.tagName)) return false;
    clean(child);
    return true;
  });
}

async function sanitizeSvg(file: File, zipped: boolean) {
  const stream = zipped
    ? file.stream().pipeThrough(new DecompressionStream("gzip"))
    : file.stream();
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.length;
    if (bytes > 512 * 1024) {
      await reader.cancel();
      return;
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  text += decoder.decode();
  const root = parseFragment(text).childNodes.find((node) => node.nodeName === "svg");
  if (!root || !("tagName" in root)) return;
  clean(root);
  const output = serializeOuter(root);
  if (!/<svg[^>]*>\s*\S[\s\S]*<\/svg>/.test(output)) return;
  const data = new Blob([output, text.slice(text.trimEnd().length).replace(/\r\n?/g, "\n")]);
  return zipped
    ? new Response(data.stream().pipeThrough(new CompressionStream("gzip"))).blob()
    : data;
}

export async function validateThumbnail(file: File, ext: string, standalone: boolean) {
  const invalid = () =>
    failure(
      415,
      "UnsupportedMediaTypeError",
      standalone ? "Please select a valid image." : "Please select a valid thumbnail.",
    );
  const type = assetType("thumbnail", ext);
  if (!type || !thumbnailMimes.has(file.type)) return invalid();
  // Both fields come from the client. Check either for SVG before applying
  // the binary image allowlist, even for a misleading .png extension.
  const svg = type === "image/svg+xml" || file.type === "image/svg+xml";
  try {
    if (svg) {
      const data = await sanitizeSvg(file, ext === "svgz");
      if (data) return { data, type };
    } else {
      const { type: detected } = imageSize(new Uint8Array(await file.arrayBuffer()));
      if (detected && assetType("thumbnail", detected) && detected !== "svg")
        return { data: file, type };
    }
  } catch {
    // Invalid image structure, including malformed compressed SVG.
  }
  return svg
    ? failure(415, "UnsupportedMediaTypeError", "Please select a valid SVG image")
    : invalid();
}
