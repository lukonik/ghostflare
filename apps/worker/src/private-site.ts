import { createHmac, timingSafeEqual } from "node:crypto";
import { privateSiteSettings, publicationSettings } from "@ghostflare/database/staff";
import { limit } from "./auth/limits";
import { staffContext, type StaffEnv } from "./auth/staff";
import { escapeHtml } from "./posts/card-html";

const lifetime = 30 * 24 * 60 * 60;
const cacheControl =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";

// The site grant is independent of staff and member sessions. Bind it to
// the current code and publication so rotation takes effect on the next read.
function signature(env: StaffEnv, code: string, issued: string) {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(JSON.stringify(["ghost-private", env.ADMIN_ORIGIN, code, issued]))
    .digest("hex");
}

export function hasSiteAccess(request: Request, env: StaffEnv, code: string | null) {
  if (!code?.trim() || !env.BETTER_AUTH_SECRET) return false;
  const cookies = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("ghost-private="));
  if (cookies.length !== 1) return false;
  const match = /^ghost-private=(\d+)\.([0-9a-f]{64})$/.exec(cookies[0]);
  if (!match) return false;
  const age = Date.now() - Number(match[1]);
  return (
    age >= 0 &&
    age < lifetime * 1000 &&
    timingSafeEqual(Buffer.from(match[2]), Buffer.from(signature(env, code, match[1])))
  );
}

function redirect(location: string) {
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": cacheControl },
  });
}

function destination(url: URL) {
  try {
    const target = new URL(decodeURIComponent(url.searchParams.get("r") ?? "/"), url.origin);
    const path = target.pathname + target.search;
    if (!path.startsWith("//") && new URL(path, url.origin).origin === url.origin) return path;
  } catch {
    // A malformed return path still allows access to the home page.
  }
  return "/";
}

async function submittedCode(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/x-www-form-urlencoded" || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 100 * 1024) {
      await reader.cancel();
      return new Response(null, { status: 413, headers: { "Cache-Control": cacheControl } });
    }
    body += decoder.decode(value, { stream: true });
  }
  const codes = new URLSearchParams(body + decoder.decode()).getAll("password");
  return codes.length === 1 ? codes[0] : null;
}

async function accessPage(request: Request, env: StaffEnv, url: URL, code: string | null) {
  const post = request.method === "POST";
  if (post) {
    const supplied = await submittedCode(request);
    if (supplied instanceof Response) return supplied;
    const blocked = await limit(staffContext(request, env), "privateBlog");
    if (blocked) return blocked;
    if (code?.trim() && supplied === code) {
      const issued = String(Date.now());
      const response = redirect(destination(url));
      const secure = url.protocol === "https:" ? "; Secure; SameSite=None" : "; SameSite=Lax";
      response.headers.set(
        "Set-Cookie",
        `ghost-private=${issued}.${signature(env, code, issued)}; Max-Age=${lifetime}; Path=/; HttpOnly${secure}`,
      );
      return response;
    }
  }
  const site = await publicationSettings(env.DB);
  const title = escapeHtml(site.title);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="generator" content="Ghost 6.85"><title>${title}</title>
    <style>
      body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#15171a;text-align:center}
      main{min-height:100svh;display:grid;place-content:center;padding:0 20px;box-sizing:border-box}
      h1{font-size:clamp(32px,6vw,48px);letter-spacing:-.04em;line-height:1.1;margin:0}
      p{max-width:30em;color:#62666b;margin:12px auto}
      form{display:flex;align-items:center;border:1px solid #ccc;border-radius:8px;padding:5px;margin:28px auto 0;width:min(360px,85vw)}
      input,button{font:inherit;border:none;padding:10px;border-radius:5px}
      input{flex:1;min-width:0}button{background:#15171a;color:white;font-weight:600;cursor:pointer;padding-inline:18px}
      [role=alert]{color:#b42318}nav{margin-top:36px;font-size:14px;color:#62666b}a{color:inherit;margin:0 10px}
    </style></head><body><main><h1>${title}</h1>
    ${site.description ? "<p>" + escapeHtml(site.description) + "</p>" : ""}
    <form method="post"><input name="password" type="password" placeholder="Access code" aria-label="Access code" autofocus data-1p-ignore>
    <button type="submit">Enter &rarr;</button></form>
    ${post ? '<p role="alert">Incorrect access code.</p>' : ""}
    <nav><a href="/members/portal/#/portal/signup">Subscribe</a> | <a href="/ghost/">Site owner login</a></nav>
    </main></body></html>`;
  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "Cache-Control": cacheControl,
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

// Resolve before routing a slug, preview or archive and before any cache hit.
// A private feed link authorizes only its own feed, never another page.
export async function siteRoute(
  request: Request,
  env: StaffEnv,
  render: (request: Request, privateSite: boolean) => Promise<Response>,
) {
  const url = new URL(request.url);
  const { pathname } = url;
  const site = await privateSiteSettings(env.DB);
  if (!site.is_private) {
    if (pathname === "/private/") return redirect(url.origin + "/");
    return render(request, false);
  }
  if (!env.BETTER_AUTH_SECRET) return new Response(null, { status: 503 });
  const granted = hasSiteAccess(request, env, site.password);
  if (pathname === "/private/") {
    if (granted) return redirect(url.origin + "/");
    if (["POST", "GET", "HEAD"].includes(request.method))
      return accessPage(request, env, url, site.password);
    return new Response(null, { status: 405 });
  }
  if (pathname === "/robots.txt")
    return new Response("User-agent: *\nDisallow: /", {
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  const challenge = () => redirect("/private/?r=" + encodeURIComponent(url.pathname + url.search));
  const feed = /^(.*)\/([a-f0-9]{30})\/rss\/?$/.exec(pathname);
  if (feed && feed[2] === site.public_hash) {
    url.pathname = feed[1] + "/rss/";
    if (!/^(?:\/(?:tag|author)\/[^/]+)?\/rss\/$/.test(url.pathname)) return challenge();
    request = new Request(url, request);
  } else {
    if (!granted) return challenge();
    if (/\/rss\/$/i.test(pathname))
      return new Response("Page not found.", {
        status: 404,
        headers: { "Cache-Control": cacheControl },
      });
  }
  const page = await render(request, true);
  if (page.status === 404 && !granted) return challenge();
  const response = new Response(page.body, page);
  response.headers.set("Cache-Control", cacheControl);
  return response;
}
