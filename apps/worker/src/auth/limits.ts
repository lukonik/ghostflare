import { consumeBudget, pruneExpired, resetLimit } from "@ghostflare/database/staff";
import { makeSignature } from "better-auth/crypto";
import { failure } from "./http";
import type { StaffContext } from "./staff";

const hour = 3_600_000;
const week = 7 * 24 * hour;
const tenMinutes = 600_000;

// A login IP's count survives long enough to reach the maximum backoff.
function loginWindow() {
  let total = 0;
  let previous = 0;
  let next = tenMinutes;
  while (next < week) {
    total += next;
    [previous, next] = [next, previous + next];
  }
  return total + week;
}

// Count includes the last allowed request, which opens the first wait.
const policies = {
  privateBlog: { limit: 100, window: hour, start: hour, cap: hour },
  global: { limit: 100, window: hour, start: hour, cap: hour },
  ip: { limit: 5, window: loginWindow(), start: tenMinutes, cap: week },
  email: { limit: 10, window: hour, start: tenMinutes, cap: hour },
  // Ten free retries, then the eleventh request starts a six-minute wait.
  emailPreview: { limit: 11, window: hour, start: 360_000, cap: 360_000 },
  send: { limit: 5, window: hour, start: hour, cap: hour },
  resend: { limit: 5, window: hour, start: hour, cap: hour },
  verify: { limit: 5, window: hour, start: hour, cap: hour },
};
type Policy = keyof typeof policies;

const key = (ctx: StaffContext, policy: Policy, id: string) =>
  makeSignature("staff-limit:" + policy + ":" + id, ctx.env.BETTER_AUTH_SECRET);

export async function clearLimit(ctx: StaffContext, policy: Policy, id: string) {
  await resetLimit(ctx.env.DB, await key(ctx, policy, id));
}

export async function clearVerificationEmailLimit(ctx: StaffContext, userId: string) {
  try {
    await clearLimit(ctx, "send", userId);
  } catch {
    // Ghost allows a verified sign-in to complete if the reset alone failed.
  }
}

// Port BackoffLimiter's atomic request budget. A blocked request must not
// advance the Fibonacci wait. No per-isolate counters or client-provided IPs.
export async function limit(ctx: StaffContext, policy: Policy, id = ctx.ip) {
  const now = Date.now();
  if (policy === "global" || policy === "privateBlog") await pruneExpired(ctx.env.DB, now);
  const hash = await key(ctx, policy, id);
  const until = await consumeBudget(ctx.env.DB, hash, now, policies[policy]);
  if (until === null) return;
  const remaining = Math.max(0, (until || now) - now);
  const minutes = Math.round(remaining / 60000);
  const wait =
    minutes < 1
      ? "a few seconds"
      : minutes === 1
        ? "a minute"
        : minutes < 45
          ? `${minutes} minutes`
          : minutes < 90
            ? "an hour"
            : `${Math.round(minutes / 60)} hours`;
  const type = "TooManyRequestsError";
  switch (policy) {
    case "emailPreview":
      return failure(429, type, "Only 10 test emails can be sent per hour");
    case "privateBlog":
      return failure(429, type, `Too many private sign-in attempts try again in ${wait}`);
    case "send":
      return failure(429, type, `Too many verification emails requested, try again in ${wait}`, {
        context: "Too many attempts.",
      });
    case "global":
      return failure(429, type, `Too many attempts try again in ${wait}`, {
        context: "Only 100 tries per IP address every 3600 seconds.",
        help: "Too many attempts.",
      });
    case "ip":
    case "email":
      return failure(
        429,
        type,
        `Too many login attempts. Please wait ${wait} before trying again, or reset your password.`,
        { context: "Too many login attempts.", help: "Too many login attempts." },
      );
    default:
      return failure(429, type, "Too many attempts.");
  }
}
