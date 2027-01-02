import start from "@tanstack/react-start/server-entry";
import type { ExecutionContext, ScheduledController } from "@cloudflare/workers-types";
import { publishDue } from "@ghostflare/database";
import { staffContext } from "./auth/staff";
import { adminAccess, handleStaff, type StaffEnv } from "./auth";
import { trackerScript } from "./analytics/script";
import { newsletterRedirect } from "./analytics/newsletters";
import { handleMedia, type MediaEnv } from "./media";
import { handleThemes, type ThemeEnv } from "./themes";
import { handleMembers, handleUnsubscribe } from "./members";
import { adminPosts } from "./posts/admin";
import { notifyScheduledPosts } from "./webhooks/delivery";
import { deliverEmails, recoverEmails } from "./posts/delivery";
import { siteRoute } from "./private-site";
import { handleRedirects, publicRedirect } from "./redirects";
import { handleRouteExport } from "./route-export";
import { contentApi } from "./posts/content-api";
import { preview, previewSource, publicPage } from "./posts/public";

async function adminResponse(
  request: Request,
  env: ThemeEnv & MediaEnv,
  execution: ExecutionContext,
  version?: string,
) {
  const ctx = staffContext(request, env);
  const actor = await adminAccess(ctx, version);
  if (actor instanceof Response) return actor;
  if (new URL(request.url).pathname === "/ghost/api/admin/themes/source/preview/")
    return previewSource(request, env, actor);
  return (
    (await handleRedirects(request, env.THEMES, actor.role)) ??
    (await handleRouteExport(request, env, actor.role)) ??
    (await adminPosts(request, env, actor, execution)) ??
    (await handleMedia(request, env, actor)) ??
    (await handleThemes(request, env, actor)) ??
    (await handleStaff(ctx, actor)) ??
    new Response(null, { status: 404 })
  );
}

export default {
  queue: deliverEmails,

  async scheduled(controller: ScheduledController, env: StaffEnv) {
    try {
      await publishDue(
        env.DB,
        controller.scheduledTime,
        env.WEBHOOK_ORIGINS ? (posts) => notifyScheduledPosts(env, posts) : undefined,
      );
    } finally {
      // A failed schedule must not strand other committed editions.
      await recoverEmails(env);
    }
  },

  async fetch(request: Request, env: ThemeEnv & MediaEnv, execution: ExecutionContext) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === "/public/ghost-stats.min.js") return trackerScript(request);
    const redirect = /^\/r\/([a-f0-9]{24})\/?$/.exec(pathname);
    if (redirect) return newsletterRedirect(request, env, redirect[1]);
    const admin = /^\/ghost\/api\/(?:(v[234]|canary)\/)?admin\//.exec(pathname);
    if (admin || pathname.startsWith("/ghost/signup/")) {
      if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) {
        return new Response("Admin is not configured", { status: 503 });
      }
      const version = admin?.[1];
      if (!version) return adminResponse(request, env, execution);
      // Legacy clients sign for the original URL. Verify that audience but
      // apply exactly the same route permissions as for an unversioned call.
      const latest = new URL(request.url);
      latest.pathname = pathname.replace(`/api/${version}/`, "/api/");
      const response = await adminResponse(new Request(latest, request), env, execution, version);
      response.headers.set("Deprecation", `version="${version === "canary" ? "v4" : version}"`);
      response.headers.set(
        "Link",
        `<${new URL(latest.pathname + latest.search, env.ADMIN_ORIGIN)}>; rel="latest-version"`,
      );
      return response;
    }
    if (/^\/content\/(images|files|media)\//.test(pathname))
      return (await handleMedia(request, env)) ?? new Response(null, { status: 404 });
    if (
      pathname === "/unsubscribe/" ||
      (pathname === "/" && searchParams.get("action") === "unsubscribe")
    ) {
      if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) return new Response(null, { status: 503 });
      if (pathname === "/unsubscribe/" && request.method === "POST")
        return handleUnsubscribe(request, env);
      if (request.method !== "GET" && request.method !== "HEAD")
        return new Response(null, { status: 405 });
      const headers = new Headers({
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      });
      if (!searchParams.get("uuid"))
        return new Response("Email address not found.", { status: 400, headers });
      const params = new URLSearchParams();
      for (const name of ["uuid", "newsletter", "comments", "updatesandannouncements", "key"]) {
        const value = searchParams.get(name);
        if (value) params.set(name, value);
      }
      // Preserve Ghost's redirect. Keep the signed request out of public
      // templates, cache keys and subresource referrers on the next hop.
      const destination = new URL("/", env.ADMIN_ORIGIN);
      if (pathname === "/unsubscribe/") {
        params.set("action", "unsubscribe");
        destination.search = params.toString();
      } else {
        destination.pathname = "/members/portal/";
        destination.hash = "/portal/unsubscribe?" + params;
      }
      headers.set("Location", destination.href);
      return new Response(null, { status: 302, headers });
    }
    if (pathname === "/members/portal/") return start.fetch(request);
    if (
      pathname.startsWith("/members/") &&
      (pathname !== "/members/" || searchParams.has("token"))
    ) {
      if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) return new Response(null, { status: 503 });
      return (await handleMembers(request, env)) ?? new Response(null, { status: 404 });
    }
    if (pathname.startsWith("/ghost/api/content/")) return contentApi(request, env);
    if (pathname.startsWith("/ghost/") || pathname === "/ghost" || !env.ADMIN_ORIGIN)
      return start.fetch(request);
    return siteRoute(request, env, async (page, privateSite) => {
      if (pathname.startsWith("/p/") && pathname !== "/p/") return preview(page, env);
      if (page.method !== "GET" && page.method !== "HEAD")
        return new Response(null, { status: 405 });
      // A redirect is public routing, subject to the same private-site gate.
      return (await publicRedirect(page, env.THEMES)) ?? publicPage(page, env, privateSite);
    });
  },
};
