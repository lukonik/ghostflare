import { isAPIError } from "better-auth/api";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { adminTiers } from "./tiers";
import { adminComments } from "../comments";
import { adminAnalytics } from "../analytics";
import { adminLinks } from "../analytics/newsletters";
import { authorizationError, denied, failure, originError, readBody, respond } from "./http";
import { clearLimit, clearVerificationEmailLimit, limit } from "./limits";
import { directory } from "./directory";
import { audience } from "./audience";
import { emailPreview } from "../posts/email-preview";
import { adminEmail } from "../posts/newsletter";
import { invitation } from "./invites";
import { setup } from "./owner";
import { settings } from "./settings";
import { isStaffRole, type StaffIdentity } from "./roles";
import { session, user } from "@ghostflare/database/staff";
import {
  cookieName,
  readSession,
  sessionCookie,
  staffContext,
  type Login,
  type StaffContext,
  type StaffEnv,
} from "./staff";
import { consumeCode, sendCode, verification } from "./verification";

export type { StaffEnv } from "./staff";
export type { StaffRole, StaffIdentity } from "./roles";

const credentials = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  token: z.string().optional(),
});

async function signIn(ctx: StaffContext, input: object) {
  const { request, db, auth } = ctx;
  const body = credentials.safeParse(input);
  const email = body.success ? body.data.username.trim().toLowerCase() : "";
  const blocked =
    (await limit(ctx, "global")) ?? (await limit(ctx, "ip")) ?? (await limit(ctx, "email", email));
  if (blocked) return blocked;
  if (!body.success) return failure(401, "UnauthorizedError", "Access Denied.");

  const { password, token } = body.data;
  const previous = await readSession(ctx);
  let login;
  try {
    login = await auth.api.signInEmail({
      body: { email, password },
      headers: request.headers,
      returnHeaders: true,
    });
  } catch (error) {
    if (!isAPIError(error) || error.statusCode >= 500) throw error;
    return failure(422, "ValidationError", "Your email or password is incorrect.");
  }
  const { response, headers } = login;
  const person = response.user;
  const issued = eq(session.token, response.token);
  if (person.status !== "active") {
    await db.delete(session).where(issued);
    return person.status === "inactive"
      ? failure(403, "NoPermissionError", "Your account was suspended.")
      : failure(422, "ValidationError", "Your email or password is incorrect.");
  }
  await Promise.all([clearLimit(ctx, "ip", ctx.ip), clearLimit(ctx, "email", email)]);

  // Claim the first-login exemption once, even for two simultaneous sign-ins.
  const seen = { lastSeen: new Date(), updatedAt: new Date() };
  const identity = eq(user.id, person.id);
  const [first] = await db
    .update(user)
    .set(seen)
    .where(and(identity, isNull(user.lastSeen)))
    .returning({ id: user.id });
  if (!first) await db.update(user).set(seen).where(identity);
  let verified = !!first || ctx.env.STAFF_DEVICE_VERIFICATION === "false";
  if (previous) {
    const sameUser = previous.user.id === person.id;
    if (sameUser && token && previous.session.state === "pending") {
      const consumed = await consumeCode(ctx, previous, token);
      if (consumed instanceof Response) {
        await db.delete(session).where(issued);
        return consumed;
      }
      verified ||= consumed;
    }
    const [old] = await db
      .delete(session)
      .where(eq(session.id, previous.session.id))
      .returning({ state: session.state });
    if (sameUser && (old?.state === "verified" || (old?.state === "trusted" && !ctx.mfa))) {
      verified = true;
    }
  }
  if (verified) {
    await db.update(session).set({ state: "verified" }).where(issued);
    await clearVerificationEmailLimit(ctx, person.id);
    return respond(201, "Created", headers);
  }
  const pending = await db.select({ id: session.id }).from(session).where(issued).get();
  if (!pending) return failure(401, "UnauthorizedError", "Session no longer valid.");
  const failed = await sendCode(ctx, pending.id, person);
  if (failed) {
    await db.delete(session).where(issued);
    return failed;
  }
  return failure(
    403,
    "Needs2FAError",
    "User must verify session to login.",
    {
      code: ctx.mfa ? "2FA_TOKEN_REQUIRED" : "2FA_NEW_DEVICE_DETECTED",
      context:
        "A 6-digit sign-in verification code has been sent to your email to keep your account safe.",
    },
    headers,
  );
}

async function signOut(ctx: StaffContext, current: Login) {
  const active = eq(session.id, current.session.id);
  if (ctx.mfa) {
    await ctx.db.delete(session).where(active);
  } else {
    // Ghost keeps the same device trusted for this user only. A trusted
    // cookie can skip a future challenge, never the password or action gate.
    await ctx.db.update(session).set({ state: "trusted" }).where(active);
  }
  const response = respond(204, null);
  const cookie = ctx.mfa ? cookieName + "=" : sessionCookie(ctx.request);
  const expires = ctx.mfa ? new Date(0) : current.session.expiresAt;
  const scope = ctx.origin.startsWith("https:") ? "Secure; SameSite=None" : "SameSite=Lax";
  response.headers.set(
    "Set-Cookie",
    `${cookie}; Path=/ghost; Expires=${expires.toUTCString()}; HttpOnly; ${scope}`,
  );
  return response;
}

function authorized(login: Login | null): login is Login & { user: StaffIdentity } {
  return login?.session.state === "verified" && isStaffRole(login.user.role);
}

export async function currentStaff(request: Request, env: StaffEnv): Promise<StaffIdentity | null> {
  if (authorizationError(request)) return null;
  const ctx = staffContext(request, env);
  if (originError(request, ctx.origin)) return null;
  const current = await readSession(ctx);
  if (!authorized(current)) return null;
  const { id, name, email, role } = current.user;
  return { id, name, email, role };
}

export async function handleStaff(request: Request, env: StaffEnv): Promise<Response | undefined> {
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  if (request.method === "GET" && /^\/ghost\/signup\/[\w-]+$/.test(path)) {
    const response = respond(302, null);
    response.headers.set("Location", "/ghost/#" + path.slice("/ghost".length));
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  const action = request.method + " " + path;
  const ctx = staffContext(request, env);
  if (action === "GET /ghost/api/admin/site") return setup(ctx, true);
  if (action === "GET /ghost/api/admin/authentication/setup") return setup(ctx);
  switch (action) {
    case "GET /ghost/api/admin/authentication/invitation":
    case "POST /ghost/api/admin/authentication/invitation":
      return invitation(ctx);
    case "POST /ghost/api/admin/authentication/setup":
    case "POST /ghost/api/admin/session":
    case "POST /ghost/api/admin/session/verify":
    case "PUT /ghost/api/admin/session/verify": {
      const input = await readBody(request);
      if (input instanceof Response) return input;
      const badOrigin = originError(request, ctx.origin);
      if (badOrigin) return badOrigin;
      if (path.endsWith("/setup")) return setup(ctx, false, input);
      if (path.endsWith("/verify")) return verification(ctx, input);
      return signIn(ctx, input);
    }
  }
  if (
    action === "DELETE /ghost/api/admin/session" ||
    path === "/ghost/api/admin/settings" ||
    /^\/ghost\/api\/admin\/(users|roles|invites|members|newsletters|tiers|email_previews|emails|links|comments|config|stats|tinybird)(?:\/|$)/.test(
      path,
    )
  ) {
    const refused = authorizationError(request) ?? originError(request, ctx.origin);
    if (refused) return refused;
    const current = await readSession(ctx);
    if (!authorized(current)) return denied();
    if (action === "DELETE /ghost/api/admin/session") return signOut(ctx, current);
    if (path === "/ghost/api/admin/settings") return settings(ctx, current.user);
    if (action === "GET /ghost/api/admin/links") return adminLinks(ctx, current.user);
    if (/^\/ghost\/api\/admin\/(config|stats|tinybird)(?:\/|$)/.test(path))
      return adminAnalytics(ctx, current.user, action);
    if (/^\/ghost\/api\/admin\/comments(?:\/|$)/.test(path))
      return adminComments(ctx, current.user);
    // Ghost grants email_preview.read to every staff role. This route has
    // no delivery action, and it never looks up a recipient by address.
    const preview = /^\/ghost\/api\/admin\/email_previews\/posts\/([\w-]+)$/.exec(path);
    if (preview && request.method === "GET") return emailPreview(ctx, preview[1]);
    const email = /^\/ghost\/api\/admin\/emails\/([\w-]+)(?:\/(status|retry))?$/.exec(path);
    if (email) return adminEmail(ctx, current.user, email[1], email[2]);
    const tierPath = /^\/ghost\/api\/admin\/tiers(?:\/([\w-]+))?$/.exec(path);
    if (tierPath) return adminTiers(ctx, current.user, tierPath[1]);
    if (/^\/ghost\/api\/admin\/(members|newsletters)(?:\/|$)/.test(path))
      return audience(ctx, current.user, path);
    return directory(ctx, current.user, path);
  }
}
