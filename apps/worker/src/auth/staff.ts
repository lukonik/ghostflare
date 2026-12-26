import type { D1Database, Queue } from "@cloudflare/workers-types";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { betterAuth } from "better-auth/minimal";
import { drizzle } from "drizzle-orm/d1";
import ipaddr from "ipaddr.js";
import { z } from "zod";
import { account, session, user, verification } from "@ghostflare/database/staff";
import type { AnalyticsEnv } from "../analytics/provider";

export interface StaffEnv extends AnalyticsEnv {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  ADMIN_ORIGIN?: string;
  ADMIN_EMAIL_AUTOMATIONS?: string;
  STAFF_MAIL_URL?: string;
  BULK_MAIL_URL?: string;
  WEBHOOK_ORIGINS?: string;
  WEBHOOK_ALLOW_INTERNAL?: string;
  NEWSLETTER_EVENT_SECRET?: string;
  NEWSLETTER_QUEUE?: Queue<{ emailId: string }>;
  DEFAULT_EMAIL_ADDRESS?: string;
  STAFF_REQUIRE_EMAIL_MFA?: string;
  STAFF_DEVICE_VERIFICATION?: string;
}

export const cookieName = "ghost-admin-api-session";
const lifetime = 180 * 24 * 60 * 60;

// Keep IPv4-mapped addresses in the same budget as their IPv4 form, and
// group other IPv6 addresses by /64 as Ghost's BackoffLimiter does.
function clientAddress(request: Request) {
  const ip = request.headers.get("cf-connecting-ip") || "local";
  if (!ipaddr.IPv6.isValid(ip)) return ip;
  const address = ipaddr.process(ip);
  if (!(address instanceof ipaddr.IPv6)) return address.toString();
  return new ipaddr.IPv6([...address.parts.slice(0, 4), 0, 0, 0, 0]).toNormalizedString();
}

// A server-only Better Auth endpoint. Only the successful consumer of a
// pending session can issue this replacement. No Better Auth HTTP routes are
// mounted, including sign-up and direct password sign-in.
const verifiedSession = createAuthEndpoint(
  { method: "POST", body: z.object({ userId: z.string() }) },
  async (ctx) => {
    const adapter = ctx.context.internalAdapter;
    const user = await adapter.findUserById(ctx.body.userId);
    if (!user) throw new Error("Missing staff identity");
    const session = await adapter.createSession(user.id, false, { state: "verified" }, true);
    await setSessionCookie(ctx, { session, user }, false);
    return ctx.json({ success: true });
  },
);

export function staffContext(request: Request, env: StaffEnv) {
  const origin = new URL(env.ADMIN_ORIGIN || request.url).origin;
  const secure = origin.startsWith("https:");
  const db = drizzle(env.DB);
  const auth = betterAuth({
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user, account, session, verification },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 10,
      maxPasswordLength: 256,
    },
    user: {
      additionalFields: {
        role: { type: "string", input: false },
        status: { type: "string", input: false },
        lastSeen: { type: "date", input: false, required: false },
      },
    },
    session: {
      expiresIn: lifetime,
      disableSessionRefresh: true,
      additionalFields: {
        origin: { type: "string", input: false, defaultValue: origin },
        state: { type: "string", input: false, defaultValue: "pending" },
      },
    },
    advanced: {
      // Ghost uses the same cookie name on both HTTP and HTTPS.
      useSecureCookies: false,
      cookiePrefix: "ghost-staff",
      cookies: {
        session_token: {
          name: cookieName,
          attributes: {
            path: "/ghost",
            httpOnly: true,
            secure,
            sameSite: secure ? "none" : "lax",
            expires: new Date(Date.now() + lifetime * 1000),
          },
        },
      },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    plugins: [{ id: "ghost-staff", endpoints: { verifiedSession } }],
    logger: { disabled: true },
    telemetry: { enabled: false },
  });

  return {
    request,
    env,
    origin,
    db,
    auth,
    mfa: env.STAFF_REQUIRE_EMAIL_MFA === "true",
    ip: clientAddress(request),
  };
}

export type StaffContext = ReturnType<typeof staffContext>;

export function sessionCookie(request: Request) {
  const cookies = (request.headers.get("cookie") || "")
    .split(";")
    .map((value) => value.trim())
    .filter((value) => value.startsWith(cookieName + "="));
  return cookies.length === 1 ? cookies[0] : null;
}

export async function readSession(ctx: StaffContext) {
  const cookie = sessionCookie(ctx.request);
  if (!cookie) return null;
  const current = await ctx.auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!current || current.session.origin !== ctx.origin || current.user.status !== "active")
    return null;
  return current;
}

export type Login = NonNullable<Awaited<ReturnType<typeof readSession>>>;
