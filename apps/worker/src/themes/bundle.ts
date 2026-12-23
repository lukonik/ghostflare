import { unzipSync } from "fflate";
import { z } from "zod";
import { matchesSource } from "../source";
import { compileTheme, type Templates } from "./liquid";

const templatePath = /^(layouts|partials)\/([a-z][a-z0-9_-]{0,63})\.liquid$/;

const manifest = z.looseObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
});

// Installed archives already store package.json in R2 metadata. Use the same
// page size for the upload expansion check and every subsequent compilation.
const pageSize = z.object({
  config: z.object({
    posts_per_page: z
      .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
      .pipe(z.int().positive()),
  }),
});

export function compileUpload(templates: Templates, pkg: unknown) {
  const parsed = pageSize.safeParse(pkg);
  return compileTheme(templates, parsed.success ? parsed.data.config.posts_per_page : 5);
}

export function validate(bytes: Uint8Array) {
  const allowed = new Set([
    "package.json",
    "index.liquid",
    "post.liquid",
    "page.liquid",
    "default.liquid",
    "signup.liquid",
  ]);
  const seen = new Set<string>();
  let expanded = 0;
  // Validate directory entries before decompression, including stored files
  // whose declared uncompressed size might disagree with their stored length.
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size, compression, attrs }) {
      const type = attrs >>> 28;
      if (seen.has(name) || seen.size >= 32) throw new Error("Invalid theme file list");
      seen.add(name);
      if (
        (name === "layouts/" || name === "partials/") &&
        !originalSize &&
        (type === 0 || type === 4)
      )
        return false;
      expanded += originalSize;
      if (
        (!allowed.has(name) && !templatePath.test(name)) ||
        expanded > 512 * 1024 ||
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
    if (Object.keys(files).length !== allowed.size || !matchesSource(source))
      throw new Error("Invalid Source package");
    return { metadata, templates: source };
  }

  const layouts: Record<string, string> = {};
  const partials: Record<string, string> = {};
  const templates: Templates = {
    index: decoder.decode(files["index.liquid"]),
    post: decoder.decode(files["post.liquid"]),
    layouts,
    partials,
  };
  if (files["page.liquid"]) templates.page = decoder.decode(files["page.liquid"]);
  for (const [path, data] of Object.entries(files)) {
    const match = templatePath.exec(path);
    if (match) {
      const group = match[1] === "layouts" ? layouts : partials;
      group[match[2]] = decoder.decode(data);
    }
  }
  compileUpload(templates, pkg);
  return { metadata, templates };
}
