import { constantTimeEqual, generateRandomString, makeSignature } from "better-auth/crypto";
import { and, eq, exists, gt, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { failure, respond } from "./http";
import { clearVerificationEmailLimit, limit } from "./limits";
import { challenge, session } from "@ghostflare/database/staff";
import { readSession, type Login, type StaffContext } from "./staff";

const lifetime = 5 * 60 * 1000;
const digest = (ctx: StaffContext, id: string, code: string) =>
  makeSignature("staff-code:" + id + ":" + code, ctx.env.BETTER_AUTH_SECRET);

export async function sendCode(
  ctx: StaffContext,
  sessionId: string,
  person: { id: string; email: string },
) {
  const blocked = await limit(ctx, "send", person.id);
  if (blocked) return blocked;

  const code = generateRandomString(6, "0-9");
  const values = {
    digest: await digest(ctx, sessionId, code),
    attempts: 0,
    expiresAt: Date.now() + lifetime,
  };
  await ctx.db
    .insert(challenge)
    .values({ sessionId, ...values })
    .onConflictDoUpdate({ target: challenge.sessionId, set: values });

  // The pilot accepts only an explicitly configured, isolated sink. Neither
  // the code nor the mail body is returned in HTTP responses or logs.
  try {
    const sink = new URL(ctx.env.STAFF_MAIL_URL || "");
    if (sink.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(sink.hostname)) {
      throw new Error("No isolated mail sink");
    }
    const receipt = await fetch(sink, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        to: person.email,
        subject: `${code} is your Ghost sign in verification code`,
        text: `Your Ghost sign in verification code is ${code}. It expires in 5 minutes.`,
      }),
    });
    if (!receipt.ok) throw new Error("Delivery failed");
  } catch {
    return failure(
      500,
      "EmailError",
      "Failed to send email. Please check your site configuration and try again.",
    );
  }
}

// Both PUT verification and a token supplied inline at sign-in must consume
// the same five attempts. A resend replaces the digest and resets the budget.
export async function consumeCode(ctx: StaffContext, pending: Login, token: string) {
  const id = pending.session.id;
  const active = and(eq(challenge.sessionId, id), gt(challenge.expiresAt, Date.now()));
  const [attempt] = await ctx.db
    .update(challenge)
    .set({ attempts: sql`${challenge.attempts} + 1` })
    .where(and(active, lt(challenge.attempts, 5)))
    .returning({ digest: challenge.digest });
  if (!attempt) {
    if (await ctx.db.select().from(challenge).where(active).get()) {
      return failure(
        429,
        "TooManyRequestsError",
        "Too many verification attempts. Please request a new code.",
        {
          code: "STAFF_VERIFICATION_ATTEMPTS_RATE_LIMITED",
        },
      );
    }
    return false;
  }
  if (!constantTimeEqual(attempt.digest, await digest(ctx, id, token))) return false;

  // Atomic session deletion is the cutoff for concurrent submissions, resend
  // and revocation. Never make the pending cookie valid for protected reads.
  const [consumed] = await ctx.db
    .delete(session)
    .where(
      and(
        eq(session.id, id),
        eq(session.userId, pending.user.id),
        eq(session.state, "pending"),
        eq(session.origin, ctx.origin),
        gt(session.expiresAt, new Date()),
        exists(
          ctx.db
            .select()
            .from(challenge)
            .where(
              and(
                eq(challenge.sessionId, id),
                eq(challenge.digest, attempt.digest),
                gt(challenge.expiresAt, Date.now()),
              ),
            ),
        ),
      ),
    )
    .returning({ id: session.id });
  return !!consumed;
}

export async function verification(ctx: StaffContext, input: object) {
  const resend = ctx.request.method === "POST";
  const blocked = await limit(ctx, resend ? "resend" : "verify");
  if (blocked) return blocked;
  const pending = await readSession(ctx);
  if (resend) {
    if (pending?.session.state !== "pending")
      return failure(400, "BadRequestError", "Could not fetch user from the session.");
    return (await sendCode(ctx, pending.session.id, pending.user)) ?? respond(200, "OK");
  }

  const body = z.object({ token: z.string().min(1) }).safeParse(input);
  if (!body.success || pending?.session.state !== "pending") return respond(401, "Unauthorized");
  const consumed = await consumeCode(ctx, pending, body.data.token);
  if (consumed instanceof Response) return consumed;
  if (!consumed) return respond(401, "Unauthorized");
  const { headers } = await ctx.auth.api.verifiedSession({
    body: { userId: pending.user.id },
    headers: ctx.request.headers,
    returnHeaders: true,
  });
  await clearVerificationEmailLimit(ctx, pending.user.id);
  return respond(200, "OK", headers);
}
