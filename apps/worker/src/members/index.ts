import { randomBytes } from "node:crypto";
import { constantTimeEqual } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import ipaddr from "ipaddr.js";
import { z } from "zod";
import {
  pruneMembers,
  registerMember,
  session,
  useLink,
  verification,
} from "@ghostflare/database/members";
import { consumeBudget, memberLinkSettings, resetLimit } from "@ghostflare/database/staff";
import type { StaffEnv } from "../auth";
import { failure, originError, readBody } from "../auth/http";
import { memberAccount, portalNewsletters, signupNewsletters } from "./preferences";
import { memberComments } from "../comments";
import { stripeWebhook, type BillingEnv } from "./stripe";
import { newsletterEvent } from "../analytics/newsletters";
import {
  empty,
  identityToken,
  json,
  mac,
  memberCookies,
  members,
  privateHeaders,
  publicKeys,
  readMemberSession,
  type Members,
} from "./session";

export { currentMember } from "./session";
export { handleUnsubscribe, unsubscribeUrl } from "./preferences";

const badRequest = (message: string) => failure(400, "BadRequestError", message);

function integrityToken(ctx: Members) {
  const value = Date.now() + 300_000 + ":" + randomBytes(16).toString("hex");
  return value + ":" + mac(ctx.secret, value);
}

function validToken(ctx: Members, token: string) {
  const [timestamp, nonce, digest, extra] = token.split(":");
  if (
    extra !== undefined ||
    !/^[0-9a-f]{32}$/.test(nonce) ||
    !digest ||
    !(Number(timestamp) >= Date.now())
  )
    return false;
  return constantTimeEqual(mac(ctx.secret, timestamp + ":" + nonce), digest);
}

function memberBudget(ctx: Members, email?: string) {
  const ip = ctx.request.headers.get("cf-connecting-ip") || "local";
  const address = ipaddr.IPv6.isValid(ip) ? ipaddr.process(ip) : null;
  const subnet =
    address instanceof ipaddr.IPv6
      ? new ipaddr.IPv6([...address.parts.slice(0, 4), 0, 0, 0, 0]).toNormalizedString()
      : address?.toString() || ip;
  return mac(ctx.secret, "members-auth:" + subnet + ":" + (email || ""));
}

const requestSchema = z.object({
  email: z.string().optional(),
  emailType: z.string().optional(),
  name: z.string().optional(),
  newsletters: z.unknown().optional(),
  integrityToken: z.string().default(""),
  honeypot: z.unknown().optional(),
  autoRedirect: z.boolean().optional(),
  redirect: z.string().optional(),
});

function localURL(ctx: Members, referrer?: string | null) {
  if (!referrer) return;
  try {
    const url = new URL(referrer);
    if (url.origin === ctx.origin && !url.username && !url.password) return url;
  } catch {
    return;
  }
}

async function sendLink(ctx: Members, input: object) {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success || !validToken(ctx, parsed.data.integrityToken))
    return badRequest("Bad request.");
  const data = parsed.data;
  if (!data.email) return badRequest("Email is required.");
  const email = data.email.trim().toLowerCase();
  if (!z.email().safeParse(email).success) return badRequest("Email is not valid");
  const now = Date.now();
  await pruneMembers(ctx.env.DB);
  const blocked =
    (await consumeBudget(ctx.env.DB, memberBudget(ctx), now, {
      limit: 9,
      window: 43200000,
      start: 600000,
      cap: 43200000,
    })) ??
    (await consumeBudget(ctx.env.DB, memberBudget(ctx, email), now, {
      limit: 5,
      window: 2160000000,
      start: 600000,
      cap: 604800000,
    }));
  if (blocked) return failure(429, "TooManyRequestsError", "Too many sign-in attempts.");
  if (data.honeypot) return json({}, 201);
  const requested = data.emailType || "subscribe";
  if (!["signin", "signup", "subscribe"].includes(requested))
    return new Response("Bad Request.", { status: 400, headers: privateHeaders });
  // Check the requested action before looking up an existing account. Explicit
  // sign-in stays available when the publication stops accepting new signups.
  const { title, members_signup_access: policy } = await memberLinkSettings(ctx.env.DB);
  if (requested !== "signin" && policy !== "all") {
    return badRequest(
      policy === "paid"
        ? "This site only accepts paid members."
        : "This site is invite-only, contact the owner for access.",
    );
  }
  const newsletters =
    requested === "signin" ? undefined : await signupNewsletters(ctx.env, data.newsletters);
  if (newsletters instanceof Response) return newsletters;
  const adapter = (await ctx.auth.$context).internalAdapter;
  const existing = await adapter.findUserByEmail(email);
  // Sign-in never creates an account, and the response does not disclose
  // whether the email belongs to a member or only to a staff user.
  if (requested === "signin" && !existing) return json({}, 201);
  const action = existing ? "signin" : requested;
  const token = randomBytes(32).toString("hex");
  const identifier = mac(ctx.secret, "member-link:" + token);
  const url = new URL("/members/", ctx.origin);
  url.searchParams.set("token", token);
  url.searchParams.set("action", action);
  const referrer = localURL(ctx, data.redirect || ctx.request.headers.get("referer"));
  if (data.autoRedirect !== false && referrer) url.searchParams.set("r", referrer.href);
  await adapter.createVerificationValue({
    identifier,
    value: JSON.stringify({ email, name: data.name || "", action, newsletters }),
    expiresAt: new Date(now + 86400000),
  });
  const subject =
    action === "signin"
      ? "🔑 Secure sign in link for " + title
      : action === "signup"
        ? "🙌 Complete your sign up to " + title + "!"
        : "📫 Confirm your subscription to " + title;
  try {
    const sink = new URL(ctx.env.STAFF_MAIL_URL || "");
    if (sink.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(sink.hostname))
      throw new Error("Missing isolated mail sink");
    const receipt = await fetch(sink, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        to: email,
        subject,
        text: subject + "\n\n" + url.href + "\n\nThis link expires in 24 hours.",
      }),
    });
    if (!receipt.ok) throw new Error("Delivery failed");
  } catch {
    await ctx.db.delete(verification).where(eq(verification.identifier, identifier));
    return failure(
      500,
      "EmailError",
      "Failed to send email. Please check your site configuration and try again.",
    );
  }
  return json({}, 201);
}

async function exchange(ctx: Members, url: URL) {
  const query = url.searchParams;
  const result = localURL(ctx, query.get("r")) ?? new URL("/", ctx.origin);
  result.searchParams.delete("token");
  const headers = new Headers(privateHeaders);
  const value = await useLink(ctx.env.DB, mac(ctx.secret, "member-link:" + query.get("token")));
  let success = false;
  if (value) {
    const record = JSON.parse(value);
    // The stored challenge determines whether this may create an identity.
    // Neither the action nor the choices come from the redirect's query.
    if (record.action === "signup" || record.action === "subscribe")
      await registerMember(ctx.env.DB, record);
    const issued = await ctx.auth.api.finishSignIn({
      body: { email: record.email },
      returnHeaders: true,
    });
    if (issued.response.success) {
      memberCookies(headers, ctx.origin, issued.headers);
      result.searchParams.set("action", record.action);
      await resetLimit(ctx.env.DB, memberBudget(ctx, record.email)).catch(() => {});
      success = true;
    }
  }
  if (!success) result.searchParams.set("errorCode", "INVALID_TOKEN");
  result.searchParams.set("success", String(success));
  headers.set("Location", result.href);
  return new Response(null, { status: 302, headers });
}

export async function handleMembers(
  request: Request,
  env: StaffEnv & BillingEnv,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/members/")) return;
  if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN)
    return new Response("Members are not configured", { status: 503, headers: privateHeaders });
  const action = request.method + " " + url.pathname.replace(/\/$/, "");
  if (action === "POST /members/webhooks/stripe") return stripeWebhook(request, env);
  if (action === "POST /members/webhooks/newsletter") return newsletterEvent(request, env);
  const ctx = members(request, env);
  if (/^\/members\/api\/comments(?:\/|$)/.test(url.pathname)) return memberComments(ctx);
  if (action === "GET /members" && url.searchParams.has("token")) return exchange(ctx, url);
  switch (action) {
    case "GET /members/.well-known/jwks.json":
      return json(await publicKeys(ctx));
    case "GET /members/api/integrity-token":
      return new Response(integrityToken(ctx), { headers: privateHeaders });
    case "GET /members/portal/newsletters":
      return portalNewsletters(env);
    case "GET /members/api/member":
    case "PUT /members/api/member":
      return memberAccount(ctx, false);
    case "GET /members/api/member/newsletters":
    case "PUT /members/api/member/newsletters":
      return memberAccount(ctx, true);
    case "GET /members/api/session": {
      const member = (await readMemberSession(ctx))?.user;
      if (!member) return empty();
      return new Response(await identityToken(ctx, member.email), { headers: privateHeaders });
    }
    case "POST /members/api/send-magic-link":
    case "DELETE /members/api/session": {
      const error = originError(request, ctx.origin);
      if (error) return error;
      const input = await readBody(request);
      if (input instanceof Response) return input;
      if (request.method === "POST") return sendLink(ctx, input);
      const current = await readMemberSession(ctx);
      if (current) {
        const expected = request.headers.get("X-Ghostflare-Member");
        if (expected !== null && expected !== current.user.id)
          return failure(409, "ConflictError", "The signed-in member has changed.");
        const all = "all" in input && input.all === true;
        await ctx.db
          .delete(session)
          .where(all ? eq(session.userId, current.user.id) : eq(session.id, current.session.id));
      }
      const response = empty();
      memberCookies(response.headers, ctx.origin);
      return response;
    }
  }
}
