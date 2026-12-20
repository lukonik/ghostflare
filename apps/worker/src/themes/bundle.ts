import { unzipSync } from "fflate";
import { Liquid, Output } from "liquidjs";
import { z } from "zod";
import { matchesSource } from "../source";

export type View = "index" | "post" | "page";
export interface ThemeContext {
  site: { title: string };
  post?: { title: string; html: string };
}
export interface Templates {
  index: string;
  post: string;
  page?: string;
}

// This minimal format has no includes, filesystem or dynamic code. Only scalar
// public fields and bounded filters are exposed, even in unused templates.
const engine = new Liquid({
  templates: Object.create(null),
  strictFilters: true,
  ownPropertyOnly: true,
  outputEscape: "escape",
  parseLimit: 128 * 1024,
  memoryLimit: 1024 * 1024,
});
const output =
  /^(?:site\.title|post\.(?:title|html))(?:\s*\|\s*(?:upcase|downcase|capitalize|strip)){0,3}$/;

export function render(template: string, context: ThemeContext) {
  if (!template.trim() || template.includes("{%") || template.split("{{", 258).length > 257) {
    throw new Error("Invalid template");
  }
  const parts = engine.parse(template);
  for (const part of parts) {
    if (part instanceof Output && !output.test(part.token.content.trim())) {
      throw new Error("Unsupported Liquid output");
    }
  }
  return engine.renderSync(parts, context, { templateLimit: 256 }) as string;
}

const manifest = z.looseObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
});

export function validate(bytes: Uint8Array) {
  const allowed = new Set([
    "package.json",
    "index.liquid",
    "post.liquid",
    "page.liquid",
    "default.liquid",
    "signup.liquid",
  ]);
  // Validate directory entries before decompression, including stored files
  // whose declared uncompressed size might disagree with their stored length.
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size, compression, attrs }) {
      const type = attrs >>> 28;
      if (
        !allowed.delete(name) ||
        (type !== 0 && type !== 8) ||
        !originalSize ||
        originalSize > 128 * 1024 ||
        (compression === 0 && size !== originalSize)
      ) {
        throw new Error("Invalid theme entry");
      }
      return true;
    },
  });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pkg = manifest.parse(JSON.parse(decoder.decode(files["package.json"])));
  const metadata = encodeURIComponent(JSON.stringify(pkg));
  if (metadata.length > 1536) throw new Error("Manifest too large");

  if (files["default.liquid"] || files["signup.liquid"]) {
    const source = {
      default: decoder.decode(files["default.liquid"]),
      index: decoder.decode(files["index.liquid"]),
      post: decoder.decode(files["post.liquid"]),
      page: decoder.decode(files["page.liquid"]),
      signup: decoder.decode(files["signup.liquid"]),
    };
    if (!matchesSource(source)) throw new Error("Invalid Source package");
    return { metadata, templates: source };
  }

  function read(view: View) {
    const text = decoder.decode(files[view + ".liquid"]);
    render(text, { site: { title: "Title" }, post: { title: "Post", html: "Body" } });
    return text;
  }
  const templates: Templates = { index: read("index"), post: read("post") };
  if (files["page.liquid"]) templates.page = read("page");
  return { metadata, templates };
}
