import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Manual review at 7663d15 plus access-code regeneration in #46 and Content reads in #54–56 and #58.
// A handler can implement just one branch or explicitly refuse it.
// Match complete verb/path pairs. An :id fallback or generic denial is not a resource handler.
const admin = {
  "auth/index.ts": [
    "GET /site",
    "POST /session",
    "DELETE /session",
    "POST /session/verify",
    "PUT /session/verify",
    "POST /authentication/invitation",
    "GET /authentication/invitation",
    "POST /authentication/setup",
    "GET /authentication/setup",
  ],
  "analytics/index.ts": [
    "GET /config",
    "GET /tinybird/token",
    "GET /stats/posts/:id/stats",
    "GET /stats/top-posts-views",
    "GET /stats/top-content",
    "POST /stats/posts-visitor-counts",
  ],
  "posts/admin.ts": [
    ...["posts", "pages"].flatMap(crud),
    // #103 implements the post type for both editors. Other slug types remain under G12d.
    "GET /slugs/:type/:name",
    "GET /slugs/:type/:name/:id",
  ],
  "comments/index.ts": [
    "GET /comments",
    "GET /comments/:id",
    "GET /comments/:id/replies",
    "GET /comments/post/:post_id",
    "POST /comments",
    "PUT /comments/:id",
  ],
  "auth/credentials.ts": [
    "GET /integrations",
    "GET /integrations/:id",
    "POST /integrations",
    "POST /integrations/:id/api_key/:keyid/refresh",
    "PUT /integrations/:id",
    "DELETE /integrations/:id",
    "GET /users/:id/token",
    "PUT /users/:id/token",
  ],
  "auth/settings.ts": ["GET /settings", "PUT /settings", "POST /settings/access_code/regenerate"],
  "auth/directory.ts": [
    "GET /users",
    "GET /users/:id",
    "GET /users/slug/:slug",
    "GET /users/email/:email",
    "PUT /users/:id",
    "GET /roles/",
  ],
  "posts/tags.ts": crud("tags"),
  "auth/tiers.ts": ["GET /tiers", "POST /tiers", "GET /tiers/:id", "PUT /tiers/:id"],
  "auth/audience.ts": [
    "GET /members",
    "POST /members",
    "GET /members/:id",
    "PUT /members/:id",
    "POST /members/:id/commenting/disable",
    "POST /members/:id/commenting/enable",
    "GET /newsletters",
    "POST /newsletters",
  ],
  "analytics/newsletters.ts": [
    "GET /stats/newsletter-stats",
    "GET /stats/newsletter-basic-stats",
    "GET /stats/newsletter-click-stats",
    "GET /links",
  ],
  "themes/index.ts": [
    "GET /themes/",
    "GET /themes/active",
    "POST /themes/upload",
    "PUT /themes/:name/activate",
  ],
  "media/index.ts": [
    "POST /images/upload",
    "POST /media/upload",
    "PUT /media/thumbnail/upload",
    "POST /files/upload",
  ],
  "auth/invites.ts": ["GET /invites", "GET /invites/:id", "POST /invites", "DELETE /invites/:id"],
  "webhooks/admin.ts": ["POST /webhooks", "PUT /webhooks/:id", "DELETE /webhooks/:id"],
  "posts/email-preview.ts": ["GET /email_previews/posts/:id"],
  "posts/newsletter.ts": ["GET /emails/:id", "GET /emails/:id/status", "PUT /emails/:id/retry"],
  "themes/settings-api.ts": ["GET /custom_theme_settings", "PUT /custom_theme_settings"],
};

function reads(name) {
  return ["GET /" + name, "GET /" + name + "/:id", "GET /" + name + "/slug/:slug"];
}

function crud(name) {
  return [...reads(name), "POST /" + name, "PUT /" + name + "/:id", "DELETE /" + name + "/:id"];
}

const content = {
  "posts/public.ts": [
    ...["posts", "pages", "authors", "tags"].flatMap(reads),
    "GET /settings",
    "GET /tiers",
    "GET /newsletters",
    "GET /recommendations",
    "GET /offers/:id",
    "GET /search-index/posts",
    "GET /search-index/authors",
    "GET /search-index/tags",
  ],
};
const members = {
  "members/index.ts": [
    "POST /webhooks/stripe",
    "GET /api/member/newsletters",
    "PUT /api/member/newsletters",
    "GET /api/session",
    "DELETE /api/session",
    "GET /api/integrity-token",
    "POST /api/send-magic-link",
    "GET /api/member/",
    "PUT /api/member/",
  ],
  "comments/index.ts": [
    "GET /api/comments/counts",
    "GET /api/comments/",
    "GET /api/comments/post/:post_id",
    "GET /api/comments/:id",
    "GET /api/comments/:id/replies",
    "POST /api/comments/",
    "PUT /api/comments/:id",
    "DELETE /api/comments/:id",
    "POST /api/comments/:id/like",
    "DELETE /api/comments/:id/like",
    "POST /api/comments/:id/dislike",
    "DELETE /api/comments/:id/dislike",
    "POST /api/comments/:id/report",
  ],
};

// Every declaration without a candidate has a proposed comparison. Match the narrower
// cases first, especially nested routes under members, posts and settings.
const missing = [
  [/^Apps /, "G17b"],
  [/^Content /, "G12b"],
  [/\/(gift_links|gifts)\b/, "G09f"],
  [/\/metafields\b/, "G16f"],
  [/\/(feedback|search-index)\b/, "G12i"],
  [/^Admin GET \/members\/upload$/, "G11b"],
  [/\/(automations|automated_emails|automation-enrollments)\b/, "G17d"],
  [/\/emails\/.*analytics$/, "G10c"],
  [
    /\/(recommendations|incoming_recommendations|mentions|notifications|actions|slack|featurebase)\b/,
    "G17e",
  ],
  [/\/announcement\b/, "G17c"],
  [/\/stats\b/, "G10b"],
  [/\/subscriptions\b|\/member\/offers$|\/create-stripe-(update|billing-portal)-session/, "G16e"],
  [/\/(stripe|stripe_connect|offers|create-stripe-checkout-session)\b/, "G09b"],
  [/^Members .*\/site$/, "G13a"],
  [/^Members .*\/(member|verify-otc|entitlements)\b/, "G16a"],
  [/\/posts\/export$/, "G11a"],
  [/\/(emails|newsletters|email_previews)\b/, "G08g"],
  [/\/(posts|pages|snippets|slugs|oembed)\b/, "G12d"],
  [/\/comments\b/, "G02e"],
  [/\/schedules\b/, "G07a"],
  [/\/segments\b/, "G08a"],
  [/\/settings\/routes|\/redirects\b/, "G12e"],
  [/\/settings\/access_code/, "G12g"],
  [/\/settings\/verifications|\/authentication\/setup/, "G13a"],
  [/\/identities\b/, "G02d"],
  [/\/(authentication|users)\b/, "G02a"],
  [/\/(members|labels)\b/, "G16c"],
  [/\/themes\b/, "G05c"],
  [/\/db\b/, "G11c"],
  [/\/exports\b/, "G11a"],
  [/\/presence\b/, "G14a"],
  [/\/upgrades\b/, "G13c"],
  [/\/links\b/, "G10c"],
];

// Files are read from the same Git objects as the inventory. Keep detailed output local.
export function census(pin, proposals) {
  function endpoints(file, variable = "router", prefix = "") {
    const source = execFileSync("git", ["show", pin + ":ghost/core/server/web/" + file], {
      cwd: fileURLToPath(new URL("../../upstream/ghost/", import.meta.url)),
      encoding: "utf8",
    });
    const calls = /^\s*(router|membersApp|appsRouter)\.(get|post|put|delete|patch)\(\s*'([^']+)'/gm;
    return [...source.matchAll(calls)]
      .filter((m) => m[1] === variable)
      .map(([, , method, path]) => method.toUpperCase() + " " + prefix + path);
  }
  function compare(name, paths, handlers, expected) {
    const distinct = new Set(paths);
    const owners = new Map();
    for (const [file, routes] of Object.entries(handlers)) {
      assert.ok(existsSync(new URL("../../apps/worker/src/" + file, import.meta.url)), file);
      for (const route of routes) {
        assert.ok(distinct.has(route) && !owners.has(route), name + " " + route);
        owners.set(route, file);
      }
    }
    assert.deepEqual([paths.length, distinct.size, owners.size], expected, name);
    for (const path of distinct) {
      const key = name + " " + path;
      const owner = owners.get(path);
      const proposal = !owner && missing.find(([pattern]) => pattern.test(key))?.[1];
      assert.ok(owner || proposals.has(proposal), key);
      if (process.argv.includes("--routes")) console.log(key, owner ?? "unmapped " + proposal);
    }
    return {
      declarations: paths.length,
      distinct: distinct.size,
      candidates: owners.size,
      unmapped: distinct.size - owners.size,
    };
  }
  const main = "api/endpoints/admin/routes.js";
  return {
    Admin: compare("Admin", endpoints(main), admin, [259, 258, 95]),
    Apps: compare("Apps", endpoints(main, "appsRouter", "/apps"), {}, [8, 8, 0]),
    Content: compare(
      "Content",
      endpoints("api/endpoints/content/routes.js"),
      content,
      [20, 20, 20],
    ),
    Members: compare(
      "Members",
      [
        ...endpoints("members/app.js", "membersApp"),
        ...endpoints("members/account/routes.ts", "router", "/api/member"),
        ...endpoints("comments/routes.js", "router", "/api/comments"),
        ...endpoints("announcement/routes.js", "router", "/api/announcement"),
      ],
      members,
      [44, 43, 22],
    ),
  };
}
