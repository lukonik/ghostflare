import type { R2Bucket, R2Object } from "@cloudflare/workers-types";
import { installedSource, type SourceFiles } from "../source";
import { currentStaff, type StaffEnv } from "../auth";
import { authorizationError, denied, failure, originError, respond } from "../auth/http";
import { validate } from "./bundle";
import { compileTheme, type Templates, type ThemeContext } from "./liquid";
import { sourceDefinitions } from "./settings";
import { activeKey, customThemeSettings, reactivateSource } from "./settings-api";
export { sourceSettings } from "./settings-api";

export interface ThemeEnv extends StaffEnv {
  THEMES: R2Bucket;
  USE_STRUCTURED_DATA?: string;
}

const prefix = "installed/";
const maxRequest = 512 * 1024;
const source = {
  name: "source",
  version: "1.7.7",
  config: { posts_per_page: 12, card_assets: true, custom: sourceDefinitions },
};

function describe(name: string, manifest: unknown, active?: string) {
  return {
    name,
    package: manifest,
    active: name === active,
    ...(name === active ? { templates: [] } : {}),
  };
}

function uploaded(object: R2Object, active?: string) {
  const name = object.key.slice(prefix.length);
  return describe(name, JSON.parse(decodeURIComponent(object.customMetadata!.manifest)), active);
}

async function lookup(bucket: R2Bucket, name: string) {
  if (name === source.name) return describe(name, source, name);
  const object = await bucket.head(prefix + name);
  return object && uploaded(object, name);
}

function installed(theme: ReturnType<typeof describe>) {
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
  return installed(uploaded(object, await (await bucket.get(activeKey))?.text()));
}

export async function handleThemes(request: Request, env: ThemeEnv) {
  const url = new URL(request.url);
  const match =
    /^\/ghost\/api\/admin\/themes(?:\/(active|upload|([a-z0-9][a-z0-9_-]{0,63})\/activate))?\/?$/.exec(
      url.pathname,
    );
  const settings = /^\/ghost\/api\/admin\/custom_theme_settings\/?$/.test(url.pathname);
  if (!match && !settings) return;
  const refused =
    authorizationError(request) ?? originError(request, env.ADMIN_ORIGIN ?? url.origin);
  if (refused) return refused;
  const staff = await currentStaff(request, env);
  if (!staff) return denied();

  const bucket = env.THEMES;
  if (!match) return customThemeSettings(request, bucket, staff.role);
  const [, action, name] = match;
  // All editorial roles may browse. Reading the active theme is a distinct
  // permission, and only administrators may replace or activate a theme.
  if (staff.role !== "Owner" && staff.role !== "Administrator") {
    const permission = name ? "activate" : action === "upload" ? "add" : "read_active";
    if (name || action === "upload" || (action === "active" && staff.role === "Contributor"))
      return failure(
        403,
        "NoPermissionError",
        `You do not have permission to ${permission} themes`,
      );
  }
  if (request.method === "POST" && action === "upload") {
    if (url.searchParams.has("copy_settings_from"))
      return failure(422, "ValidationError", "Custom theme settings cannot be copied.");
    return upload(request, bucket);
  }
  if (request.method === "PUT" && name) {
    const theme = await lookup(bucket, name);
    if (!theme)
      return failure(
        422,
        "ValidationError",
        name + " cannot be activated because it was not found in the theme directory.",
      );
    // The public renderer selects bundled Source when no R2 override exists.
    if (name === source.name) {
      if (!(await reactivateSource(bucket)))
        return failure(409, "ConflictError", "Theme settings changed. Please try again.");
    } else await bucket.put(activeKey, name);
    return installed(theme);
  }
  if (request.method === "GET" && (!action || action === "active")) {
    const active = (await (await bucket.get(activeKey))?.text()) ?? source.name;
    if (action === "active") {
      const theme = await lookup(bucket, active);
      return respond(200, { themes: theme ? [theme] : [] });
    }
    const themes = [describe(source.name, source, active)];
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor, include: ["customMetadata"] });
      themes.push(...page.objects.map((object) => uploaded(object, active)));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return respond(200, { themes });
  }
}

export async function activeTheme(env: ThemeEnv) {
  const name = await (await env.THEMES.get(activeKey))?.text();
  if (!name) return;
  const object = await env.THEMES.get(prefix + name);
  if (!object) return null;
  const files = await object.json<Templates | SourceFiles>();
  if ("default" in files) {
    const source = await installedSource(files);
    if (!source) return null;
    return { name, source, version: object.etag };
  }
  try {
    return { name, templates: compileTheme(files) };
  } catch {
    return null;
  }
}

export function renderTheme(
  request: Request,
  template: ReturnType<typeof compileTheme>["post"],
  context: ThemeContext,
) {
  let html;
  try {
    html = template.render(context);
  } catch {
    // A large post repeated in a template can exhaust its render budget.
    return new Response("Theme unavailable", { status: 503 });
  }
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
