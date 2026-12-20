import start from "@tanstack/react-start/server-entry";
import { contentKey } from "@ghostflare/database";
import { handleStaff } from "./auth";
import { siteTitle } from "@ghostflare/database/staff";
import { handleThemes, renderTheme, type ThemeEnv } from "./themes";
import { handleMembers } from "./members";
import { adminPosts } from "./posts/admin";
import { contentPosts, preview } from "./posts/public";

export default {
  async fetch(request: Request, env: ThemeEnv) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/ghost/api/admin/")) {
      if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) {
        return new Response("Admin is not configured", { status: 503 });
      }
      const response =
        (await adminPosts(request, env)) ??
        (await handleThemes(request, env)) ??
        (await handleStaff(request, env));
      if (!response) return new Response(null, { status: 404 });
      return response;
    }
    if (pathname.startsWith("/members/")) {
      if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) return new Response(null, { status: 503 });
      return (await handleMembers(request, env)) ?? new Response(null, { status: 404 });
    }
    if (pathname.startsWith("/ghost/api/content/")) return contentPosts(request, env);
    if (pathname.startsWith("/p/")) return preview(request, env);
    if (pathname === "/" && env.ADMIN_ORIGIN) {
      const themed = await renderTheme(request, env, "index", {
        site: { title: await siteTitle(env.DB) },
      });
      if (themed) return themed;
      const key = await contentKey(env.DB);
      const page = await start.fetch(request);
      const html = (await page.text()).replace(
        "</head>",
        `<meta name="ghost-content-api" data-key="${key}"></head>`,
      );
      return new Response(html, { headers: page.headers, status: page.status });
    }
    if (pathname !== "/" && !pathname.startsWith("/ghost"))
      return new Response("Page not found", { status: 404 });
    return start.fetch(request);
  },
};
