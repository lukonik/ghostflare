import type { R2Bucket, R2Object } from "@cloudflare/workers-types";
import { currentStaff, type StaffEnv } from "../auth";
import { authorizationError, denied, failure, originError, respond } from "../auth/http";
import { render, validate, type Templates, type ThemeContext, type View } from "./bundle";

export interface ThemeEnv extends StaffEnv {
  THEMES: R2Bucket;
}

const prefix = "installed/";
const activeKey = "active";
const maxRequest = 512 * 1024;

function describe(object: R2Object, active?: string) {
  const name = object.key.slice(prefix.length);
  return {
    name,
    package: JSON.parse(decodeURIComponent(object.customMetadata!.manifest)),
    active: name === active,
    ...(name === active ? { templates: [] } : {}),
  };
}

function installed(object: R2Object, active?: string) {
  const theme = describe(object, active);
  const response = respond(200, { themes: [theme] });
  if (theme.active) response.headers.set("X-Cache-Invalidate", "/*");
  return response;
}

async function upload(request: Request, bucket: R2Bucket) {
  if (!request.body) return failure(400, "BadRequestError", "Missing multipart upload.");
  let file;
  try {
    // Bound the stream itself. Returning before reading any bytes can reset
    // the connection while the client is still sending the upload.
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    const reader = request.body.getReader();
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > maxRequest) {
        await reader.cancel();
        return failure(413, "RequestEntityTooLargeError", "Theme upload too large.");
      }
      chunks.push(chunk.value);
    }
    const data = await new Response(new Blob(chunks), {
      headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
    }).formData();
    const files = data.getAll("file");
    if (files.length === 1) file = files[0];
  } catch {
    return failure(400, "BadRequestError", "Invalid multipart upload.");
  }
  if (!file || typeof file === "string" || !/^[a-z0-9][a-z0-9_-]{0,63}\.zip$/i.test(file.name))
    return failure(422, "ValidationError", "Please select a valid theme ZIP file.");
  const name = file.name.slice(0, -4).toLowerCase();
  if (name === "source" || name === "casper")
    return failure(
      422,
      "ValidationError",
      "Please rename your zip, it's not allowed to override the default theme.",
    );
  let bundle;
  try {
    bundle = validate(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return failure(
      422,
      "ThemeValidationError",
      `Theme "${name}" is not compatible or contains errors.`,
    );
  }
  // Publish the validated templates and listing metadata in one atomic PUT.
  // An overwrite of the active name is immediately visible on the next read.
  const object = await bucket.put(prefix + name, JSON.stringify(bundle.templates), {
    customMetadata: { manifest: bundle.metadata },
  });
  return installed(object, await (await bucket.get(activeKey))?.text());
}

export async function handleThemes(request: Request, env: ThemeEnv) {
  const url = new URL(request.url);
  const match =
    /^\/ghost\/api\/admin\/themes(?:\/(active|upload|([a-z0-9][a-z0-9_-]{0,63})\/activate))?\/?$/.exec(
      url.pathname,
    );
  if (!match) return;
  const refused =
    authorizationError(request) ?? originError(request, env.ADMIN_ORIGIN ?? url.origin);
  if (refused) return refused;
  if (!(await currentStaff(request, env))) return denied();

  const bucket = env.THEMES;
  const [, action, name] = match;
  if (request.method === "POST" && action === "upload") {
    if (url.searchParams.has("copy_settings_from"))
      return failure(422, "ValidationError", "Custom theme settings cannot be copied.");
    return upload(request, bucket);
  }
  if (request.method === "PUT" && name) {
    const object = await bucket.head(prefix + name);
    if (!object)
      return failure(
        422,
        "ValidationError",
        name + " cannot be activated because it was not found in the theme directory.",
      );
    await bucket.put(activeKey, name);
    return installed(object, name);
  }
  if (request.method === "GET" && (!action || action === "active")) {
    const active = await (await bucket.get(activeKey))?.text();
    if (action === "active") {
      const object = active && (await bucket.head(prefix + active));
      return respond(200, { themes: object ? [describe(object, active)] : [] });
    }
    const themes = [];
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor, include: ["customMetadata"] });
      themes.push(...page.objects.map((object) => describe(object, active)));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return respond(200, { themes });
  }
}

export async function renderTheme(
  request: Request,
  env: ThemeEnv,
  view: View,
  context: ThemeContext,
) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const active = await (await env.THEMES.get(activeKey))?.text();
  if (!active) return null;
  const bundle = await env.THEMES.get(prefix + active);
  if (!bundle) return new Response("Theme unavailable", { status: 503 });
  const templates = await bundle.json<Templates>();
  const html = render(templates[view] ?? templates.post, context);
  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
