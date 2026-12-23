import { createHash } from "node:crypto";
import { lookupContentKeyType } from "@ghostflare/database";
import type { StaffEnv } from "../auth";
import { failure, privateCacheControl } from "../auth/http";
import { cachedPublic } from "./cache";
import { contentResponse } from "./public";
import { segment } from "./tags";

const prefix = "/ghost/api/content/";
const publicCache = "public, max-age=0";
const missingCache =
  "no-cache, max-age=0, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";

// Match the Content router before running its per-route key middleware.
// Unknown routes and unsupported methods have no authentication challenge.
function contentRoute(url: URL) {
  const path = url.pathname.slice(prefix.length);
  const entry = /^(posts|pages|authors|tags)(?:\/(slug\/)?([^/]+))?\/?$/i.exec(path);
  if (entry) return { resource: entry[1].toLowerCase(), bySlug: !!entry[2], value: entry[3] };
  const offer = /^offers\/([^/]+)\/?$/i.exec(path);
  if (offer) return { resource: "offers", bySlug: false, value: offer[1] };
  if (
    /^(?:settings|tiers|newsletters|recommendations|search-index\/(?:posts|authors|tags))\/?$/i.test(
      path,
    )
  )
    return { resource: path.toLowerCase().replace(/\/$/, ""), bySlug: false, value: undefined };
}

async function authenticate(request: Request, env: StaffEnv, url: URL) {
  const keys = url.searchParams.getAll("key");
  if (keys.length > 1 || [...url.searchParams.keys()].some((name) => /^key\[\d*\]/.test(name)))
    return failure(400, "BadRequestError", "Invalid Request", { code: "INVALID_REQUEST" });
  // Ghost converts the query string literal "false" before authentication.
  const key = keys[0] === "false" ? undefined : keys[0];
  if (key) {
    const keyType = await lookupContentKeyType(env.DB, key);
    if (!keyType)
      return failure(401, "UnauthorizedError", "Unknown Content API Key", {
        code: "UNKNOWN_CONTENT_API_KEY",
      });
    if (keyType !== "content")
      return failure(401, "UnauthorizedError", "Invalid API Key type", {
        code: "INVALID_API_KEY_TYPE",
      });
  }
  // Browser cookies do not identify a Content API member. The pilot
  // identity token has the Members API audience and cannot be used here.
  if (/^GhostMembers\s+\S/.test(request.headers.get("authorization") ?? "")) {
    const denied = failure(
      401,
      "UnauthorizedError",
      "You are not authorised to make this request.",
      {
        code: "invalid_token",
      },
    );
    denied.headers.set("X-Ghostflare-Cache", "BYPASS");
    return denied;
  }
  if (!key)
    return failure(403, "NoPermissionError", "Authorization failed", {
      context:
        "Unable to determine the authenticated member or integration. Check the supplied Content API Key and ensure cookies are being passed through if member auth is failing.",
    });
}

async function read(request: Request, env: StaffEnv) {
  const url = new URL(request.url);
  const route = contentRoute(url);
  if (!route || (request.method !== "GET" && request.method !== "HEAD"))
    return failure(404, "NotFoundError", "Resource not found");
  const denied = await authenticate(request, env, url);
  if (denied) return denied;

  if (!url.pathname.endsWith("/") && !/\.(md|txt)$/.test(url.pathname))
    return new Response(null, {
      status: 301,
      headers: {
        Location: url.pathname + "/" + url.search,
        "Cache-Control": "public, max-age=31536000",
      },
    });
  // Ghost validates format options before the lookup identifier.
  const { resource } = route;
  if (resource === "posts" || (resource === "pages" && route.value)) {
    const formats = url.searchParams.get("formats")?.trim().toLowerCase();
    if (
      formats &&
      formats
        .split(",")
        .some((name) => !["html", "plaintext", "mobiledoc", "lexical"].includes(name))
    ) {
      const action = route.value ? "read " + resource.slice(0, -1) : "list posts";
      return failure(422, "ValidationError", "Validation error, cannot " + action + ".", {
        context: "Validation (AllowedValues) failed for formats",
      });
    }
  }

  // Static segments are case insensitive. Keep the identifier's original case.
  url.pathname = prefix + resource + "/";
  if (route.value) {
    const value = segment(route.value);
    const valid = route.bySlug ? /^[a-z0-9_-]+$/.test(value) : /^(?:[a-f\d]{24}|me)$/i.test(value);
    if (!valid) {
      const field = route.bySlug ? "slug" : "id";
      const check = route.bySlug ? "isSlug" : "matches";
      return failure(
        422,
        "ValidationError",
        "Validation error, cannot read " + route.resource.slice(0, -1) + ".",
        {
          context: "Validation (" + check + ") failed for " + field + " undefined." + field,
        },
      );
    }
    // Pass the decoded, validated identifier to each repository.
    url.pathname += (route.bySlug ? "slug/" : "") + value + "/";
  }
  return cachedPublic(
    request,
    env,
    async () => withValidator(await contentResponse(url, env)),
    // Offer, directory and author profile changes do not rotate the public
    // revision. Compute validators from fresh D1 reads for those resources.
    ["search-index/authors", "newsletters", "recommendations", "offers"].includes(resource)
      ? null
      : resource === "pages"
        ? "pages-v3" // Older entries can have different relation projections.
        : "content-v1",
  );
}

// Generate the weak validator from the exact JSON bytes on a cache miss.
// Compare it only after authentication and the revision-aware cache lookup.
async function withValidator(response: Response) {
  const bytes = await response.arrayBuffer();
  const digest = createHash("sha1").update(new Uint8Array(bytes)).digest("base64").slice(0, 27);
  response.headers.set("ETag", 'W/"' + bytes.byteLength.toString(16) + "-" + digest + '"');
  response.headers.set("Content-Length", String(bytes.byteLength));
  return new Response(bytes, response);
}

function isFresh(request: Request, etag: string) {
  const match = request.headers.get("if-none-match");
  if (!match || /(?:^|,)\s*no-cache\s*(?:,|$)/i.test(request.headers.get("cache-control") ?? ""))
    return false;
  return (
    match === "*" ||
    match.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag.slice(2))
  );
}

export async function contentApi(request: Request, env: StaffEnv) {
  // Ghost installs cors() on the router before authentication or redirects.
  if (request.method === "OPTIONS") {
    const headers = new Headers({
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,HEAD,PUT,PATCH,POST,DELETE",
      "Access-Control-Max-Age": "86400",
      "Content-Version": "v6.85",
      "Cache-Control": publicCache,
      Vary: "Access-Control-Request-Headers",
    });
    const requested = request.headers.get("Access-Control-Request-Headers");
    if (requested) headers.set("Access-Control-Allow-Headers", requested);
    return new Response(null, { status: 204, headers });
  }

  let response = await read(request, env);
  if (response.status !== 301 && !response.headers.has("etag"))
    response = await withValidator(response);
  const { headers, status } = response;
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Content-Version", "v6.85");
  if (status !== 301) {
    // All successful keyed reads use the anonymous projection, including
    // requests with cookies. Never publish the internal Cache API lifetime.
    const anonymousMiss =
      status === 404 &&
      request.method === "GET" &&
      !request.headers.has("cookie") &&
      !request.headers.has("authorization");
    const policy =
      status === 200 ? publicCache : anonymousMiss ? missingCache : privateCacheControl;
    headers.set("Cache-Control", headers.has("set-cookie") ? privateCacheControl : policy);
    const etag = headers.get("etag");
    if (status === 200 && etag && isFresh(request, etag)) {
      headers.delete("Content-Type");
      headers.delete("Content-Length");
      headers.delete("Vary");
      return new Response(null, { status: 304, headers });
    }
    headers.set("Vary", "Accept-Encoding");
  }
  return request.method === "HEAD" ? new Response(null, response) : response;
}
