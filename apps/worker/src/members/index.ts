import { randomBytes, randomInt } from "node:crypto";
import { constantTimeEqual } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import ipaddr from "ipaddr.js";
import { z } from "zod";
import {
  confirmMemberEmail,
  emailChangeSource,
  expiredSignInCode,
  expiredUnusedLink,
  getMemberByUuid,
  isCurrentEmailChange,
  pruneMembers,
  registerMember,
  session,
  useLink,
  useSignInCode,
  verification,
} from "@ghostflare/database/members";
import { consumeBudget, memberLinkSettings, resetLimit } from "@ghostflare/database/staff";
import type { StaffEnv } from "../auth";
import { failure, originError, readBody } from "../auth/http";
import {
  memberAccount,
  portalNewsletters,
  removeEmailSuppression,
  signupNewsletters,
} from "./preferences";
import { memberComments } from "../comments";
import { stripeWebhook, type BillingEnv } from "./stripe";
import { recommendationClick } from "./recommendation-clicks";
import { newsletterEvent } from "../analytics/newsletters";
import {
  empty,
  entitlementToken,
  identityToken,
  json,
  mac,
  memberCookies,
  members,
  privateHeaders,
  publicKeys,
  readMemberSession,
  verifyIdentity,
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

const enumerationLimit = {
  limit: 9,
  window: 43200000,
  start: 600000,
  cap: 43200000,
};

const requestSchema = z.object({
  email: z.string().optional(),
  emailType: z.string().optional(),
  name: z.string().optional(),
  newsletters: z.unknown().optional(),
  integrityToken: z.string().default(""),
  honeypot: z.unknown().optional(),
  includeOTC: z.unknown().optional(),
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
    (await consumeBudget(ctx.env.DB, memberBudget(ctx), now, enumerationLimit)) ??
    (await consumeBudget(ctx.env.DB, memberBudget(ctx, email), now, {
      limit: 5,
      window: 2160000000,
      start: 600000,
      cap: 604800000,
    }));
  if (blocked) return failure(429, "TooManyRequestsError", "Too many sign-in attempts.");
  if (data.honeypot) return json({}, 201);
  const requested = data.emailType || "subscribe";
  if (requested !== "signin" && requested !== "signup" && requested !== "subscribe")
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
  const otcRef =
    requested === "signin" && (data.includeOTC === true || data.includeOTC === "true")
      ? crypto.randomUUID()
      : undefined;
  if (requested === "signin" && !existing) return json({ otc_ref: otcRef }, 201);
  const action = existing ? "signin" : requested;
  const referrer = localURL(ctx, data.redirect || ctx.request.headers.get("referer"));
  return deliverLink(
    ctx,
    {
      action,
      email,
      uuid: existing?.user.id,
      name: data.name || "",
      newsletters,
    },
    title,
    data.autoRedirect === false ? undefined : referrer,
    otcRef,
  );
}

const text = (status: number, body: string) =>
  new Response(body, { status, headers: privateHeaders });

async function requestEmailChange(ctx: Members, input: object) {
  if (!("identity" in input) || !input.identity) return text(403, "No Permission.");
  const identity =
    typeof input.identity === "string" && (await verifyIdentity(ctx, input.identity));
  if (!identity) return text(401, "Unauthorized.");
  const { uuid, email: oldEmail } = identity;
  const expected = ctx.request.headers.get("X-Ghostflare-Member");
  if (expected !== null && (expected !== uuid || (await readMemberSession(ctx))?.user.id !== uuid))
    return failure(409, "ConflictError", "The signed-in member has changed.");
  const current = await emailChangeSource(ctx.env.DB, uuid, oldEmail);
  if (!current) return text(401, "Unauthorized.");

  // Charge only a verified member. A new IP, recipient or confirmed address
  // does not renew the member's five requests per hour.
  const now = Date.now();
  const hour = 3_600_000;
  const blocked = await consumeBudget(ctx.env.DB, mac(ctx.secret, "member-email:" + uuid), now, {
    limit: 5,
    window: hour,
    start: hour,
    cap: hour,
  });
  if (blocked) {
    const response = failure(
      429,
      "TooManyRequestsError",
      "Too many email change requests. Try again in an hour.",
    );
    response.headers.set("Retry-After", String(Math.max(1, Math.ceil((blocked - now) / 1000))));
    return response;
  }
  const email = "email" in input && typeof input.email === "string" ? input.email.trim() : "";
  if (!z.email().max(191).safeParse(email).success) return badRequest("Email is not valid");
  const adapter = (await ctx.auth.$context).internalAdapter;
  const existing = await adapter.findUserByEmail(email);
  if (existing && existing.user.id !== uuid) return text(201, "Created.");
  await pruneMembers(ctx.env.DB);
  const { title } = await memberLinkSettings(ctx.env.DB);
  return deliverLink(
    ctx,
    { action: "updateEmail", email, uuid, oldEmail, version: current.updatedAt.getTime() },
    title,
  );
}

const recipient = z.object({ uuid: z.string().min(1), email: z.email() });
const login = recipient.extend({
  action: z.enum(["signin", "signup", "subscribe"]),
  name: z.string(),
  newsletters: z.array(z.string()).optional(),
});
const changeEmail = recipient.extend({
  action: z.literal("updateEmail"),
  oldEmail: z.email(),
  version: z.int(),
});
const challenge = z.discriminatedUnion("action", [login, changeEmail]);
// A new signup has no UUID until the first open. A second pending link
// for the same address can then bind to that same reader.
type OutgoingLink =
  | z.infer<typeof changeEmail>
  | (Omit<z.infer<typeof login>, "uuid"> & { uuid?: string });

function memberUrl(ctx: Members, token: string, action: string, referrer?: URL) {
  const url = new URL("/members/", ctx.origin);
  url.searchParams.set("token", token);
  url.searchParams.set("action", action);
  if (referrer) url.searchParams.set("r", referrer.href);
  return url;
}

// The public reference locates the same row as the mailed link. Only the
// server can derive the actual bearer token from that reference.
const companionToken = (ctx: Members, ref: string) => mac(ctx.secret, "member-otc-link:" + ref);
const linkId = (ctx: Members, token: string) => mac(ctx.secret, "member-link:" + token);
const codeHash = (ctx: Members, ref: string, code: string) =>
  mac(ctx.secret, "member-otc:" + ref + ":" + code);

async function deliverLink(
  ctx: Members,
  record: OutgoingLink,
  title: string,
  referrer?: URL,
  otcRef?: string,
) {
  const { email, action } = record;
  const adapter = (await ctx.auth.$context).internalAdapter;
  const token = otcRef ? companionToken(ctx, otcRef) : randomBytes(32).toString("hex");
  const identifier = linkId(ctx, token);
  const url = memberUrl(ctx, token, action, referrer);
  const code = otcRef ? String(randomInt(1_000_000)).padStart(6, "0") : undefined;
  const otcHash = otcRef && code ? codeHash(ctx, otcRef, code) : undefined;
  await adapter.createVerificationValue({
    identifier,
    value: JSON.stringify({ ...record, otcHash }),
    expiresAt: new Date(Date.now() + 86400000),
  });
  const subject = {
    signin: code
      ? "🔑 Sign in to " + title + " with code " + code
      : "🔑 Secure sign in link for " + title,
    signup: "🙌 Complete your sign up to " + title + "!",
    subscribe: "📫 Confirm your subscription to " + title,
    updateEmail: "📫 Confirm your email update for " + title + "!",
  }[action];
  const message = code
    ? [
        "Hey there,",
        "Your verification code for " + title + ": " + code,
        "Or use this link to securely sign in:",
        url.href,
        "For your security, the link will expire in 24 hours time.",
        "See you soon!",
        "---",
        "Sent to " +
          email +
          "\nIf you did not make this request, you can safely ignore this email.",
      ].join("\n\n")
    : action === "updateEmail"
      ? [
          "Hey there,",
          "Please confirm your email address with this link:",
          url.href,
          "For your security, the link will expire in 24 hours time.",
          "---",
          "Sent to " +
            email +
            "\nIf you did not make this request, you can simply delete this message. This email address will not be used.",
        ].join("\n\n")
      : subject + "\n\n" + url.href + "\n\nThis link expires in 24 hours.";
  try {
    const sink = new URL(ctx.env.STAFF_MAIL_URL || "");
    if (sink.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(sink.hostname))
      throw new Error("Missing isolated mail sink");
    const receipt = await fetch(sink, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: email, subject, text: message }),
    });
    if (!receipt.ok) throw new Error("Delivery failed");
  } catch {
    await ctx.db.delete(verification).where(eq(verification.identifier, identifier));
    if (action === "updateEmail") return text(500, "Internal Server Error.");
    return failure(
      500,
      "EmailError",
      "Failed to send email. Please check your site configuration and try again.",
    );
  }
  return action === "updateEmail" ? text(201, "Created.") : json({ otc_ref: otcRef }, 201);
}

const codeRequest = z.object({
  integrityToken: z.string(),
  otc: z.string().regex(/^\d{6}$/),
  otcRef: z.uuid(),
  redirect: z.string().nullish(),
  autoRedirect: z.boolean().optional(),
});

const codeProof = (ctx: Members, ref: string, timestamp: string, purpose: "return" | "expired") =>
  mac(ctx.secret, "member-otc-" + purpose + ":" + ref + ":" + timestamp);

const signInCode = login.extend({ action: z.literal("signin"), otcHash: z.string() });
const expiredCode = Symbol("expired sign-in code");

async function verifyCode(ctx: Members, input: object) {
  const data = codeRequest.safeParse(input).data;
  if (!data || !validToken(ctx, data.integrityToken)) return badRequest("Bad request.");
  const { otcRef, otc } = data;
  const now = Date.now();
  const ipKey = mac(ctx.secret, "member-otc-ip:" + memberBudget(ctx));
  if (await consumeBudget(ctx.env.DB, ipKey, now, enumerationLimit))
    return failure(
      429,
      "TooManyRequestsError",
      "Too many verification attempts across multiple codes.",
      {
        code: "OTC_TOTAL_ATTEMPTS_RATE_LIMITED",
      },
    );
  const hour = 3_600_000;
  const refKey = mac(ctx.secret, "member-otc-ref:" + otcRef);
  if (
    await consumeBudget(ctx.env.DB, refKey, now, { limit: 5, window: hour, start: hour, cap: hour })
  )
    return failure(429, "TooManyRequestsError", "Too many attempts for this verification code.", {
      code: "OTC_CODE_ATTEMPTS_RATE_LIMITED",
    });

  const identifier = linkId(ctx, companionToken(ctx, otcRef));
  const row = await ctx.db
    .select()
    .from(verification)
    .where(eq(verification.identifier, identifier))
    .get();
  const record = row && signInCode.safeParse(JSON.parse(row.value)).data;
  const expired = row && row.expiresAt.getTime() < now;
  if (
    !constantTimeEqual(codeHash(ctx, otcRef, otc), record?.otcHash ?? "0".repeat(64)) ||
    !record ||
    (expired && (await expiredSignInCode(ctx.env.DB, identifier)) !== row.value)
  )
    return failure(400, "BadRequestError", "Invalid verification code.", { code: "INVALID_OTC" });
  const active = await readMemberSession(ctx);
  if (active && active.user.id !== record.uuid)
    return failure(409, "ConflictError", "The signed-in member has changed.");

  // A code return carries only the reference and a short-lived proof. Removing
  // the proof must never turn the redirect into a reusable email link.
  const referrer =
    data.autoRedirect === false
      ? undefined
      : localURL(ctx, data.redirect || ctx.request.headers.get("referer"));
  const url = memberUrl(ctx, otcRef, "signin", referrer);
  const timestamp = String(Math.floor(now / 1000));
  // A failure proof cannot authorize a sign-in, even if the clock changes.
  const proof = codeProof(ctx, otcRef, timestamp, expired ? "expired" : "return");
  url.searchParams.set("otc_verification", timestamp + ":" + proof);
  return json({ redirectUrl: url.href });
}

async function redeemCode(ctx: Members, query: URLSearchParams) {
  const ref = query.get("token")!;
  const proof = query.get("otc_verification")!;
  const [timestamp, digest] = proof.split(":");
  const age = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (
    query.getAll("token").length !== 1 ||
    query.getAll("otc_verification").length !== 1 ||
    query.getAll("action").length !== 1 ||
    query.get("action") !== "signin" ||
    !z.uuid().safeParse(ref).success ||
    !/^\d+:[a-f0-9]{64}$/.test(proof) ||
    age < 0 ||
    age > 300
  )
    return;
  const expired = constantTimeEqual(codeProof(ctx, ref, timestamp, "expired"), digest);
  if (!expired && !constantTimeEqual(codeProof(ctx, ref, timestamp, "return"), digest)) return;
  const active = await readMemberSession(ctx);
  const identifier = linkId(ctx, companionToken(ctx, ref));
  if (expired)
    return (await expiredSignInCode(ctx.env.DB, identifier, active?.user.id))
      ? expiredCode
      : undefined;
  return useSignInCode(ctx.env.DB, identifier, active?.user.id);
}

// A pending signup has no UUID until the first successful open. Only the
// stored, unused challenge can distinguish expiry from an invalid token.
const pendingSignup = login.extend({ action: z.literal("signup"), uuid: z.never().optional() });

async function expiredSignup(ctx: Members, identifier: string) {
  const value = await expiredUnusedLink(ctx.env.DB, identifier);
  return !!value && pendingSignup.safeParse(JSON.parse(value)).success;
}

async function expiredEmailChange(ctx: Members, identifier: string) {
  const value = await expiredUnusedLink(ctx.env.DB, identifier);
  const pending = value && changeEmail.safeParse(JSON.parse(value)).data;
  return pending ? isCurrentEmailChange(ctx.env.DB, pending) : false;
}

async function exchange(ctx: Members, url: URL) {
  const query = url.searchParams;
  const headers = new Headers(privateHeaders);
  const identifier = query.has("otc_verification") ? null : linkId(ctx, query.get("token")!);
  const value = identifier ? await useLink(ctx.env.DB, identifier) : await redeemCode(ctx, query);
  const record =
    typeof value === "string" ? challenge.safeParse(JSON.parse(value)).data : undefined;
  const change = record?.action === "updateEmail" || query.getAll("action").includes("updateEmail");
  const result = (!change && localURL(ctx, query.get("r"))) || new URL("/", ctx.origin);
  result.searchParams.delete("token");
  result.searchParams.delete("otc_verification");
  let success = false;
  if (change) {
    if (
      query.getAll("action").length !== 1 ||
      query.get("action") !== "updateEmail" ||
      query.getAll("token").length !== 1
    )
      return badRequest("Invalid verification link.");
    if (!value && identifier && (await expiredEmailChange(ctx, identifier))) {
      headers.set(
        "Location",
        ctx.origin + "/?action=updateEmail&errorCode=TOKEN_EXPIRED&success=false",
      );
      return new Response(null, { status: 302, headers });
    }
    if (record?.action !== "updateEmail" || !(await confirmMemberEmail(ctx.env.DB, record)))
      return badRequest("Invalid verification link.");
  }
  if (record) {
    // The stored challenge determines whether this may create an identity.
    // Neither the action nor the choices come from the redirect's query.
    if (record.action === "signup" || record.action === "subscribe")
      await registerMember(ctx.env.DB, record, record.uuid);
    const issued = await ctx.auth.api.finishSignIn({
      body: { uuid: record.uuid, email: record.email },
      returnHeaders: true,
    });
    if (issued.response.success) {
      memberCookies(headers, ctx.origin, issued.headers);
      result.searchParams.set("action", record.action);
      await resetLimit(ctx.env.DB, memberBudget(ctx, record.email)).catch(() => {});
      success = true;
    }
  }
  if (!success && change) return badRequest("Invalid verification link.");
  if (value === expiredCode) {
    result.searchParams.set("action", "signin");
    result.searchParams.set("errorCode", "TOKEN_EXPIRED");
  } else if (
    !value &&
    identifier &&
    result.href === ctx.origin + "/" &&
    query.getAll("token").length === 1 &&
    query.getAll("action").length === 1 &&
    query.get("action") === "signup" &&
    (await expiredSignup(ctx, identifier))
  ) {
    result.searchParams.set("action", "signup");
    result.searchParams.set("errorCode", "TOKEN_EXPIRED");
  } else if (!success) result.searchParams.set("errorCode", "INVALID_TOKEN");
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
  const click = /^POST \/members\/api\/recommendations\/([^/]+)\/clicked$/.exec(action);
  if (click) return recommendationClick(ctx, click[1]);
  if (action === "GET /members" && url.searchParams.has("token")) return exchange(ctx, url);
  switch (action) {
    case "GET /members/.well-known/jwks.json":
      return json(await publicKeys(ctx));
    case "GET /members/api/integrity-token":
      return new Response(integrityToken(ctx), { headers: privateHeaders });
    case "GET /members/portal/newsletters":
      return portalNewsletters(ctx);
    case "GET /members/api/member":
    case "PUT /members/api/member":
      return memberAccount(ctx, false);
    case "DELETE /members/api/member/suppression":
      return removeEmailSuppression(ctx);
    case "GET /members/api/member/newsletters":
    case "PUT /members/api/member/newsletters":
      return memberAccount(ctx, true);
    case "GET /members/api/session": {
      const member = (await readMemberSession(ctx))?.user;
      if (!member) return empty();
      return new Response(await identityToken(ctx, member), { headers: privateHeaders });
    }
    case "GET /members/api/entitlements": {
      const current = await readMemberSession(ctx);
      if (!current) return empty();
      const member = await getMemberByUuid(env.DB, current.user.id);
      if (!member) return empty();
      // Ghost ends the response with the token and no Content-Type.
      const token = await entitlementToken(ctx, member);
      return new Response(new TextEncoder().encode(token), { headers: privateHeaders });
    }
    case "POST /members/api/member/email":
    case "POST /members/api/send-magic-link":
    case "POST /members/api/verify-otc":
    case "DELETE /members/api/session": {
      const error = originError(request, ctx.origin);
      if (error) return error;
      const input = await readBody(request);
      if (input instanceof Response) return input;
      if (action === "POST /members/api/member/email") return requestEmailChange(ctx, input);
      if (action === "POST /members/api/verify-otc") return verifyCode(ctx, input);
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
