import type { R2Bucket } from "@cloudflare/workers-types";
import { extname } from "node:path";
import { parse as parseQuery, stringify as formatQuery } from "node:querystring";
import type { AdminIdentity } from "./auth";
import { failure, respond } from "./auth/http";

// The THEMES bucket also holds private settings. This key is outside the
// installed/ namespace enumerated by the theme browser.
const key = "settings/redirects.yaml";
const maxFile = 16 * 1024;
const maxRequest = 32 * 1024;
const maxRules = 64;
const empty = "# See https://docs.ghost.org/themes/routing/#redirects\n301: {}\n302: {}\n";

// Accept one 302 mapping with two-space indentation. Only a literal slug
// and an optional final lowercase capture are recognized. No uploaded
// string is ever compiled as a pattern. Targets always end in a slash,
// while sources never do, so accepted rules cannot redirect in a loop.
const capture = "/([a-z]+)";
const reserved = /^\/(?:ghost|content|members|p|r|private|unsubscribe|public)(?:\/|$)/;

function parse(source: string) {
  const rules = new Map<string, string>();
  const lines = [];
  for (const line of source.split(/\r?\n/)) {
    if (/^ *(?:#[ -~]*)?$/.test(line)) continue;
    if (!lines.length) {
      if (line !== "302:") return;
    } else {
      if (rules.size >= maxRules || !line.startsWith("  ^")) return;
      const [from, to, extra] = line.slice(3).split("$: ");
      if (!to || extra !== undefined || rules.has(from)) return;
      const substitute = from.endsWith(capture);
      if (substitute !== to.endsWith("$1/")) return;
      const path = substitute ? from.slice(0, -capture.length) : from;
      const prefix = substitute ? to.slice(0, -3) : to;
      if (!/^\/[a-z0-9-]{1,128}$/.test(path) || !/^\/[a-z0-9-]{1,128}\/$/.test(prefix)) return;
      if (reserved.test(path) || reserved.test(prefix)) return;
      rules.set(from, prefix);
    }
    lines.push(line);
  }
  if (rules.size) return { rules, yaml: lines.join("\n") + "\n" };
}

const tooLarge = () => failure(413, "RequestEntityTooLargeError", "Redirect upload too large.");
const invalid = () =>
  failure(400, "BadRequestError", "Could not parse YAML: expected temporary same-site redirects.");

async function upload(request: Request, bucket: R2Bucket) {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!request.body) return failure(422, "ValidationError", "Please select a JSON file.");
  if (contentType.split(";")[0].trim().toLowerCase() !== "multipart/form-data")
    return failure(
      415,
      "UnsupportedMediaTypeError",
      "Request body must be sent with a Content-Type of multipart/form-data.",
    );
  let source;
  try {
    // Bound the envelope before parsing, including streams without a stated length.
    const reader = request.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxRequest) {
        await reader.cancel();
        return tooLarge();
      }
      chunks.push(value);
    }
    const form = await new Response(new Blob(chunks), {
      headers: { "Content-Type": contentType },
    }).formData();
    // Ghost accepts one named file, alongside ordinary text fields.
    let file: File | undefined;
    for (const [field, entry] of form) {
      if (!(entry instanceof File) || !entry.name) continue;
      if (field !== "redirects" || file)
        return failure(400, "BadRequestError", "The request could not be understood.", {
          code: "LIMIT_UNEXPECTED_FILE",
        });
      file = entry;
    }
    if (!file) return failure(422, "ValidationError", "Please select a JSON file.");
    if (extname(file.name).toLowerCase() !== ".yaml" || !yamlMime.has(file.type))
      return failure(
        415,
        "UnsupportedMediaTypeError",
        "Please select a valid JSON file to import.",
      );
    if (file.size > maxFile) return tooLarge();
    source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return invalid();
  }
  const checked = parse(source);
  if (!checked) return invalid();
  // A single unconditional object replacement follows full validation.
  // No isolate-local routing state or second activation write can drift.
  await bucket.put(key, checked.yaml);
  const response = respond(200, {});
  response.headers.set("X-Cache-Invalidate", "/*");
  return response;
}

const yamlMime = new Set([
  "text/plain",
  "text/yaml",
  "application/octet-stream",
  "application/yaml",
  "application/x-yaml",
]);

export async function redirectsYaml(bucket: R2Bucket) {
  const file = await bucket.get(key);
  return file ? file.text() : empty;
}

export async function handleRedirects(
  request: Request,
  bucket: R2Bucket,
  role: AdminIdentity["role"],
) {
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  const read = path === "/ghost/api/admin/redirects/download" && request.method === "GET";
  if (!read && !(path === "/ghost/api/admin/redirects/upload" && request.method === "POST")) return;
  if (role !== "Owner" && role !== "Administrator")
    return failure(
      403,
      "NoPermissionError",
      "You do not have permission to " + (read ? "download" : "upload") + " redirects",
    );
  if (!read) return upload(request, bucket);
  const content = await redirectsYaml(bucket);
  const response = respond(200, content);
  response.headers.set("Content-Type", "application/yaml; charset=utf-8");
  response.headers.set("Content-Disposition", 'Attachment; filename="redirects.yaml"');
  return response;
}

export async function publicRedirect(request: Request, bucket: R2Bucket) {
  const { pathname, search } = new URL(request.url);
  const parts = /^(\/[a-z0-9-]{1,128})(?:\/([a-z]+))?$/.exec(pathname);
  if (!parts || reserved.test(pathname)) return;
  const file = await bucket.get(key);
  if (!file) return;
  const [, path, slug] = parts;
  const rule = parse(await file.text())?.rules.get(path + (slug ? capture : ""));
  if (!rule) return;
  const query = formatQuery(parseQuery(search.slice(1)));
  const location = rule + (slug ? slug + "/" : "") + (query ? "?" + query : "");
  return new Response(request.method === "HEAD" ? null : "Found. Redirecting to " + location, {
    status: 302,
    headers: {
      Location: location,
      "Cache-Control": "public, max-age=0",
      "Content-Type": "text/plain; charset=utf-8",
      Vary: "Accept",
    },
  });
}
