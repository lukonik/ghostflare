import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import {
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  importJWK,
  importPKCS8,
  jwtVerify,
  SignJWT,
} from "jose";
import { z } from "zod";
import {
  account,
  memberStore,
  session,
  signingKey,
  user,
  verification,
  type MemberProfile,
} from "@ghostflare/database/members";
import type { StaffEnv } from "../auth";

const cookie = "ghost-members-ssr";
const lifetime = 184 * 24 * 60 * 60;

export const privateHeaders = { "Cache-Control": "no-cache, private, no-store, must-revalidate" };
export const json = (value: object, status = 200) =>
  Response.json(value, { status, headers: privateHeaders });
export const empty = () => new Response(null, { status: 204, headers: privateHeaders });

export function mac(key: string, data: string) {
  return createHmac("sha256", key).update(data).digest("hex");
}

// Server-only. Called only after consuming an email challenge, never mounted
// on the public router. An existing staff account is not a member identity.
const finishSignIn = createAuthEndpoint(
  {
    method: "POST",
    body: z.object({ uuid: z.string().min(1), email: z.email() }),
  },
  async (ctx) => {
    const adapter = ctx.context.internalAdapter;
    // An address can now belong to someone else. A challenge must still
    // identify the same member, at the address that received this link.
    const member = await adapter.findUserById(ctx.body.uuid);
    if (!member || member.email.toLowerCase() !== ctx.body.email.toLowerCase())
      return ctx.json({ success: false });
    const session = await adapter.createSession(member.id, false);
    await setSessionCookie(ctx, { user: member, session }, false);
    return ctx.json({ success: true });
  },
);

export function members(request: Request, env: StaffEnv) {
  const origin = new URL(env.ADMIN_ORIGIN || request.url).origin;
  const db = memberStore(env.DB);
  const secret = mac(env.BETTER_AUTH_SECRET, "ghostflare/members");
  const auth = betterAuth({
    baseURL: origin,
    secret,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user, account, session, verification },
    }),
    session: { expiresIn: lifetime, disableSessionRefresh: true },
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: "ghost-members",
      useSecureCookies: false,
      cookies: { session_token: { name: cookie } },
    },
    plugins: [{ id: "ghost-members", endpoints: { finishSignIn } }],
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
  return { request, env, db, secret, origin, auth };
}

export type Members = ReturnType<typeof members>;

// Ghost exposes a cookie and a .sig companion. Reassemble Better Auth's
// signed value only when both occur exactly once, omitting all staff cookies.
export function memberHeaders(request: Request) {
  const parts = (request.headers.get("cookie") || "").split(";").map((part) => part.trim());
  const get = (name: string) => {
    const matches = parts.filter((part) => part.startsWith(name + "="));
    return matches.length === 1 ? matches[0].slice(name.length + 1) : "";
  };
  const value = get(cookie);
  const signature = get(cookie + ".sig");
  const headers = new Headers();
  if (/^[a-zA-Z0-9_-]+$/.test(value) && /^[a-zA-Z0-9%_+/=-]+$/.test(signature)) {
    headers.set("cookie", cookie + "=" + value + "." + signature);
  }
  return headers;
}

export function memberCookies(headers: Headers, origin: string, signed?: Headers) {
  const value = signed
    ?.get("set-cookie")
    ?.split(";")[0]
    .slice(cookie.length + 1);
  const [session, signature] = value?.split(".") ?? ["", ""];
  if (signed && (!session || !signature)) throw new Error("Member cookie was not issued");
  const expires = new Date(signed ? Date.now() + lifetime * 1000 : 0).toUTCString();
  const scope =
    "; Path=/; Expires=" +
    expires +
    "; HttpOnly; SameSite=Lax" +
    (origin.startsWith("https:") ? "; Secure" : "");
  headers.append("Set-Cookie", cookie + "=" + session + scope);
  headers.append("Set-Cookie", cookie + ".sig=" + signature + scope);
}

export async function readMemberSession(ctx: Members) {
  const headers = memberHeaders(ctx.request);
  if (!headers.has("cookie")) return null;
  return ctx.auth.api.getSession({ headers });
}

export async function currentMember(request: Request, env: StaffEnv) {
  if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) return null;
  const person = (await readMemberSession(members(request, env)))?.user;
  return person ? { id: person.id, email: person.email, name: person.name } : null;
}

const alg = "RS512";
async function loadKey(ctx: Members) {
  const read = () => ctx.db.select().from(signingKey).get();
  const existing = await read();
  if (existing) return existing;
  const kid = crypto.randomUUID();
  const pair = await generateKeyPair(alg, { extractable: true, modulusLength: 2048 });
  const encryptedKey = await symmetricEncrypt({
    key: ctx.secret,
    data: await exportPKCS8(pair.privateKey),
  });
  const publicKey = JSON.stringify({ ...(await exportJWK(pair.publicKey)), kid, alg, use: "sig" });
  await ctx.db
    .insert(signingKey)
    .values({ id: 1, kid, encryptedKey, publicKey })
    .onConflictDoNothing();
  const key = await read();
  if (!key) throw new Error("Missing member signing key");
  return key;
}

export async function publicKeys(ctx: Members) {
  return { keys: [JSON.parse((await loadKey(ctx)).publicKey)] };
}

// ghost/core/server/services/members/members-api/services/token-service.js
type MemberClaims =
  | { scope: "members:identity"; member_uuid: string }
  | {
      scope: "members:entitlements:read";
      member_uuid: string;
      paid: boolean;
      active_tier_ids: string[];
      jti: string;
    };

async function signMemberToken(ctx: Members, email: string, claims: MemberClaims) {
  const { kid, encryptedKey } = await loadKey(ctx);
  const key = await importPKCS8(
    await symmetricDecrypt({ key: ctx.secret, data: encryptedKey }),
    alg,
  );
  const issuer = ctx.origin + "/members/api";
  return new SignJWT({ ...claims, kid })
    .setProtectedHeader({ alg, typ: "JWT", kid })
    .setIssuer(issuer)
    .setAudience(issuer)
    .setSubject(email)
    .setIssuedAt()
    .setExpirationTime(claims.scope === "members:identity" ? "10m" : "5m")
    .sign(key);
}

export function identityToken(ctx: Members, member: { id: string; email: string }) {
  return signMemberToken(ctx, member.email, { scope: "members:identity", member_uuid: member.id });
}

export function entitlementToken(ctx: Members, member: MemberProfile) {
  // The profile's tiers are the distinct current grants. Historical
  // subscriptions can still appear on the account after access ends.
  return signMemberToken(ctx, member.email, {
    scope: "members:entitlements:read",
    member_uuid: member.uuid,
    paid: member.status !== "free",
    active_tier_ids: member.tiers.map((tier) => tier.id),
    jti: crypto.randomUUID(),
  });
}

// The email alone cannot identify a member after an address is reassigned.
// Verify the site's own identity token before using either signed claim.
export async function verifyIdentity(ctx: Members, token: string) {
  const key = await ctx.db.select().from(signingKey).get();
  if (!key) return;
  const issuer = ctx.origin + "/members/api";
  const verified = await jwtVerify(token, await importJWK(JSON.parse(key.publicKey), alg), {
    issuer,
    audience: issuer,
    algorithms: [alg],
    requiredClaims: ["exp", "iat"],
    maxTokenAge: "10m",
  }).catch(() => null);
  if (!verified || verified.protectedHeader.kid !== key.kid) return;
  const { scope, sub, member_uuid } = verified.payload;
  if (scope !== "members:identity" || typeof sub !== "string" || typeof member_uuid !== "string")
    return;
  return { uuid: member_uuid, email: sub };
}
