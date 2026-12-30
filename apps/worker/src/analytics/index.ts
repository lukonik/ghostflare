import {
  analyticsPosts,
  createAuthorRepository,
  createTagRepository,
  type AnalyticsPost,
} from "@ghostflare/database";
import { publicationSettings } from "@ghostflare/database/staff";
import { topCommenters } from "./commenters";
import { newsletterStats } from "./newsletters";
import { forbidden, readBody, respond } from "../auth/http";
import type { AdminIdentity } from "../auth/roles";
import type { StaffContext } from "../auth/staff";
import { segment } from "../posts/tags";
import { missingRecord } from "../posts/admin";
import { analyticsPostId, analyticsUuid } from "./identity";
import { analyticsConfig, analyticsToken, reportRows, type AnalyticsConfig } from "./provider";

type Provider = AnalyticsConfig | null;

// stats.postsVisitorCounts uses the staff UUID as input and key. Neither
// that capability nor arbitrary client-supplied strings go to the provider.
async function visitorCounts({ request, env }: StaffContext, config: Provider) {
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const requested = "postUuids" in body ? body.postUuids : null;
  const counts = new Map<string, number>();
  if (config && Array.isArray(requested)) {
    const uuids = requested.filter((id): id is string => typeof id === "string");
    const posts = await analyticsPosts(env.DB, { uuids });
    const keys = new Map(posts.map((post) => [analyticsUuid(post.id), post.uuid]));
    const ids = [...keys.keys()];
    // Bound the length of each GET URL even for a batch of hundreds of posts.
    for (let i = 0; i < ids.length; i += 100) {
      const params = new URLSearchParams({ post_uuids: ids.slice(i, i + 100).join(",") });
      for (const row of await reportRows(config, "api_post_visitor_counts", params)) {
        const key = keys.get(row.post_uuid ?? "");
        if (key) counts.set(key, row.visits);
      }
    }
  }
  return respond(200, { stats: [{ data: { visitor_counts: Object.fromEntries(counts) } }] });
}

const dates = ["date_from", "date_to", "timezone"];
const filters = [
  ...dates,
  "member_status",
  "post_type",
  "pathname",
  "device",
  "location",
  "source",
  "gift_link",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
];

function select(query: URLSearchParams, fields: string[]) {
  const params = new URLSearchParams();
  for (const key of fields) {
    const value = query.get(key);
    if (value || (key === "source" && value === "")) params.set(key, value);
  }
  return params;
}

function reportPostIds(rows: Awaited<ReturnType<typeof reportRows>>) {
  return rows.flatMap(({ post_uuid }) => analyticsPostId(post_uuid ?? "") ?? []);
}

async function archiveTitle({ env }: StaffContext, path: string) {
  const match = /^\/(tag|author)\/([^/]+)\/?$/.exec(path);
  if (!match) return;
  const slug = segment(match[2]);
  const resource =
    match[1] === "tag"
      ? await createTagRepository(env.DB).findBySlug(slug, { public: true, visibility: "public" })
      : await createAuthorRepository(env.DB).findBySlug(slug);
  return resource?.name;
}

async function topContent(ctx: StaffContext, config: Provider, query: URLSearchParams) {
  if (!config) return [];
  const params = select(query, filters);
  const filter = query.get("post_uuid");
  if (filter) {
    const id =
      analyticsPostId(filter) ?? (await analyticsPosts(ctx.env.DB, { uuids: [filter] }))[0]?.id;
    if (!id) return [];
    params.set("post_uuid", analyticsUuid(id));
  }
  const rows = await reportRows(config, "api_top_pages", params);
  const slugs = rows.flatMap(({ pathname }) => {
    const slug = /^\/([^/]+)\/?$/.exec(pathname ?? "")?.[1];
    return slug ? [segment(slug)] : [];
  });
  const posts = await analyticsPosts(ctx.env.DB, { ids: reportPostIds(rows), slugs });
  const byUuid = new Map(posts.map((post) => [analyticsUuid(post.id), post]));
  const byPath = new Map(
    posts.filter((post) => post.status === "published").map((post) => [post.slug, post]),
  );
  const type = params.get("post_type");
  const result = [];
  for (const row of rows) {
    if (!row.pathname) continue;
    const path = row.pathname.replace(/^\/|\/$/g, "");
    const post = byUuid.get(row.post_uuid ?? "");
    const current = byPath.get(segment(path));
    const archive = current ? undefined : await archiveTitle(ctx, row.pathname);
    const url_exists = !!current || !!archive;
    if (post && (!type || post.type === type)) {
      result.push({
        ...row,
        post_id: post.id,
        // Staff join reports by Admin UUID, while Tinybird receives only the reporting key.
        post_uuid: post.uuid,
        title: post.title,
        post_type: post.type,
        url_exists,
      });
    } else if (type !== "post") {
      result.push({
        ...row,
        title: current?.title || archive || path || "Homepage",
        resourceType: current?.type,
        post_type: null,
        url_exists,
      });
    }
  }
  return result;
}

// The single-post card reports its busiest path since publication. This
// differs from both the selected time range and the all-time batch query.
async function postStats(ctx: StaffContext, config: Provider, id: string) {
  const [post] = await analyticsPosts(ctx.env.DB, { ids: [id] });
  // post.read resolves the resource before getPostStats runs.
  if (!post) return null;
  if (post.status !== "published" || !post.publishedAt) return [];
  const params = new URLSearchParams({
    post_uuid: analyticsUuid(id),
    date_from: post.publishedAt.slice(0, 10),
  });
  const rows = config ? await reportRows(config, "api_top_pages", params) : [];
  return [
    {
      id,
      recipient_count: post.sentCount,
      opened_count: post.openedCount || null,
      open_rate: post.sentCount ? (post.openedCount / post.sentCount) * 100 : null,
      member_delta: 0,
      free_members: 0,
      paid_members: 0,
      visitors: rows[0]?.visits ?? 0,
    },
  ];
}

function rankedPost(post: AnalyticsPost, views: number, origin: string) {
  return {
    post_id: post.id,
    title: post.title,
    published_at: post.publishedAt,
    feature_image: post.featureImage ? new URL(post.featureImage, origin).href : null,
    status: post.status,
    authors: post.authors,
    views,
    sent_count: post.sentCount,
    opened_count: post.openedCount || null,
    open_rate: post.sentCount ? (post.openedCount / post.sentCount) * 100 : null,
    clicked_count: post.clickedCount,
    click_rate: post.sentCount ? (post.clickedCount / post.sentCount) * 100 : null,
    members: 0,
    free_members: 0,
    paid_members: 0,
  };
}

async function topPosts(ctx: StaffContext, config: Provider, query: URLSearchParams) {
  const count = Number(query.get("limit"));
  const limit = Number.isSafeInteger(count) && count > 0 ? Math.min(count, 100) : 5;
  const params = select(query, dates);
  if (!params.has("timezone")) params.set("timezone", "UTC");
  params.set("post_type", "post");
  params.set("limit", String(limit));
  const rows = config ? await reportRows(config, "api_top_pages", params) : [];
  const posts = await analyticsPosts(ctx.env.DB, { ids: reportPostIds(rows), latest: limit });
  const published = posts.filter(
    (post) => post.type === "post" && post.status === "published" && post.publishedAt,
  );
  const byUuid = new Map(published.map((post) => [analyticsUuid(post.id), post]));
  // Preserve provider order (including multiple paths for one post). Ghost
  // fills unused positions with the newest unranked publications, even when
  // the period is empty or the service is unreachable.
  const ranked = rows.flatMap((row) => {
    const post = byUuid.get(row.post_uuid ?? "");
    return post ? [rankedPost(post, row.visits, ctx.origin)] : [];
  });
  const seen = new Set(ranked.map((post) => post.post_id));
  for (const post of published) {
    if (ranked.length >= limit) break;
    if (!seen.has(post.id)) ranked.push(rankedPost(post, 0, ctx.origin));
  }
  return ranked.slice(0, limit);
}

export async function adminAnalytics(ctx: StaffContext, staff: AdminIdentity, action: string) {
  if (action === "GET /ghost/api/admin/stats/comments/top-commenters")
    return topCommenters(ctx, staff);
  if (action.startsWith("GET /ghost/api/admin/stats/newsletter-"))
    return newsletterStats(ctx, action);
  const config = analyticsConfig(ctx.env);
  if (action === "GET /ghost/api/admin/config")
    return respond(200, {
      config: {
        stats: config?.stats,
        labs: { automations: ctx.env.ADMIN_EMAIL_AUTOMATIONS === "true" },
      },
    });
  if (action === "GET /ghost/api/admin/tinybird/token") {
    // Tinybird.token requires members.browse. The stats endpoints below use
    // stat.browse or post.read, both granted to all six verified staff roles.
    if (!["Owner", "Administrator", "Super Editor"].includes(staff.role))
      return forbidden("browse", "members");
    return respond(200, { tinybird: config ? await analyticsToken(config) : null });
  }
  const provider = config && (await publicationSettings(ctx.env.DB)).web_analytics ? config : null;
  const query = new URL(ctx.request.url).searchParams;
  const post = /^GET \/ghost\/api\/admin\/stats\/posts\/([\w-]+)\/stats$/.exec(action);
  if (post) {
    const stats = await postStats(ctx, provider, post[1]);
    return stats ? respond(200, { stats }) : missingRecord("post");
  }
  switch (action) {
    case "GET /ghost/api/admin/stats/top-content":
      return respond(200, { stats: await topContent(ctx, provider, query) });
    case "GET /ghost/api/admin/stats/top-posts-views":
      return respond(200, { stats: await topPosts(ctx, provider, query) });
    case "POST /ghost/api/admin/stats/posts-visitor-counts":
      return visitorCounts(ctx, provider);
  }
}
