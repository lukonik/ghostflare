import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { exportJWK, exportPKCS8, generateKeyPair, importPKCS8, SignJWT } from "jose";
import { z } from "zod";
import {
  account,
  memberStore,
  session,
  signingKey,
  user,
  verification,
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
    body: z.object({ email: z.email() }),
  },
  async (ctx) => {
    const adapter = ctx.context.internalAdapter;
    const member = (await adapter.findUserByEmail(ctx.body.email))?.user;
    if (!member) return ctx.json({ success: false });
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
export async function identityToken(ctx: Members, email: string) {
  const { kid, encryptedKey } = await loadKey(ctx);
  const key = await importPKCS8(
    await symmetricDecrypt({ key: ctx.secret, data: encryptedKey }),
    alg,
  );
  const issuer = ctx.origin + "/members/api";
  return new SignJWT({ scope: "members:identity", kid })
    .setProtectedHeader({ alg, typ: "JWT", kid })
    .setIssuer(issuer)
    .setAudience(issuer)
    .setSubject(email)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key);
}
