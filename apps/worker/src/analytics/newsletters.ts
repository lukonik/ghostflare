import {
  followNewsletterLink,
  getNewsletterBasicStats,
  getNewsletterClickStats,
  getNewsletterStats,
  newsletterLinks,
  NewsletterStatsInputError,
  recordEmailEvent,
} from "@ghostflare/database/newsletters";
import { constantTimeEqual } from "better-auth/crypto";
import { z } from "zod";
import { failure, forbidden, readBody, respond } from "../auth/http";
import type { StaffIdentity } from "../auth/roles";
import type { StaffContext, StaffEnv } from "../auth/staff";
import { deliveryEnabled } from "../posts/delivery";

// The test provider identifies a single envelope by the Idempotency-Key
// received at submission. It cannot supply a member address or a post ID.
const event = z.strictObject({
  messageId: z.string().regex(/^[a-f0-9]{24}$/),
  timestamp: z.iso.datetime(),
  event: z.enum(["delivered", "opened", "failed"]),
  severity: z.enum(["temporary", "permanent"]).optional(),
});

export async function newsletterEvent(request: Request, env: StaffEnv) {
  const secret = env.NEWSLETTER_EVENT_SECRET;
  if (!deliveryEnabled(env) || !secret || secret.length < 32) return respond(404, null);
  if (!constantTimeEqual(request.headers.get("Authorization") ?? "", "Bearer " + secret))
    return respond(403, null);
  const body = await readBody(request, 4096);
  if (body instanceof Response) return body;
  const parsed = event.safeParse(body);
  if (!parsed.success) return respond(400, null);
  const { messageId, timestamp, event: type, severity } = parsed.data;
  if ((type === "failed") !== !!severity) return respond(400, null);
  // Temporary bounces do not enter Ghost's failed_count. Neither kind
  // changes the outcome of a submission or makes it eligible for retry.
  if (severity === "temporary") return respond(204, null);
  try {
    const result = await recordEmailEvent(env.DB, messageId, type, timestamp);
    if (result !== "pending") return respond(204, null);
  } catch {
    // Do not log the provider payload. A transient write failure or a
    // receipt still in flight needs replay of the same observation.
  }
  const response = respond(503, null);
  response.headers.set("Retry-After", "5");
  return response;
}

export async function newsletterRedirect(request: Request, env: StaffEnv, id: string) {
  if (request.method !== "GET" && request.method !== "HEAD") return respond(405, null);
  const recipient = new URL(request.url).searchParams.get("m");
  const member =
    request.method === "GET" && z.uuid().safeParse(recipient).success ? recipient : null;
  const destination = await followNewsletterLink(env.DB, id, member);
  if (!destination) return respond(404, null);
  // Only stored destinations may redirect. Never forward the member token
  // through query parameters, a Referer header or a cached redirect.
  const response = respond(302, null);
  response.headers.set("Location", destination);
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function adminLinks(ctx: StaffContext, staff: StaffIdentity) {
  if (staff.role !== "Owner" && staff.role !== "Administrator") return forbidden("browse", "links");
  const filter = new URL(ctx.request.url).searchParams.get("filter");
  const post = /^post_id:('?)([\w-]+)\1$/.exec(filter ?? "")?.[2];
  if (filter && !post) return failure(400, "BadRequestError", "Invalid filter value received");
  const rows = await newsletterLinks(ctx.env.DB, post);
  const links = rows.map(({ id, from, to, post_id, count }) => ({
    post_id,
    link: { link_id: id, from: new URL(from, ctx.origin).href, to, edited: false },
    count,
  }));
  return respond(200, { links, meta: { pagination: { total: links.length, page: 1, pages: 1 } } });
}

export async function newsletterStats(ctx: StaffContext, action: string) {
  const options = Object.fromEntries(new URL(ctx.request.url).searchParams);
  const db = ctx.env.DB;
  try {
    switch (action) {
      case "GET /ghost/api/admin/stats/newsletter-stats":
        return respond(200, { stats: (await getNewsletterStats(db, options)).data });
      case "GET /ghost/api/admin/stats/newsletter-basic-stats": {
        const { data, meta } = await getNewsletterBasicStats(db, options);
        return respond(200, { stats: data, meta });
      }
      case "GET /ghost/api/admin/stats/newsletter-click-stats":
        return respond(200, { stats: (await getNewsletterClickStats(db, options)).data });
    }
  } catch (error) {
    if (error instanceof NewsletterStatsInputError)
      return failure(400, "BadRequestError", error.message);
    return failure(500, "InternalServerError", "Could not load newsletter statistics.");
  }
}
