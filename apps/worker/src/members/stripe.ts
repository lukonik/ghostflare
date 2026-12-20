import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  applySubscriptionEvent,
  stripeMemberId,
  stripeSubscriptionVersion,
  stripeTierId,
  SubscriptionConflictError,
} from "@ghostflare/database/members";
import type { StaffEnv } from "../auth";
import { privateHeaders } from "./session";

export interface BillingEnv {
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_RESTRICTED_KEY?: string;
  STRIPE_API_URL?: string;
}

type Publication = StaffEnv & BillingEnv;
const reply = (status: number) => new Response(null, { status, headers: privateHeaders });
const limit = 100 * 1024;

// Ghost mounts express.raw before its member JSON parser. Authenticate the
// original bytes, including whitespace. During rotation either v1 can match.
async function verifiedBody(request: Request, secret?: string) {
  const signature = request.headers.get("stripe-signature");
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!signature || !request.body || type !== "application/json") return reply(400);
  if (!secret) return reply(401);
  const fields = signature.split(",").map((field) => field.trim());
  const timestamps = fields.filter((field) => field.startsWith("t="));
  const timestamp = timestamps[0]?.slice(2);
  if (
    timestamps.length !== 1 ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300
  )
    return reply(401);

  if (Number(request.headers.get("content-length")) > limit) return reply(413);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return reply(413);
    }
    chunks.push(value);
  }
  if (!length) return reply(400);
  const bytes = Buffer.concat(chunks);
  const digest = createHmac("sha256", secret)
    .update(timestamp + ".")
    .update(bytes)
    .digest();
  const matches = fields.some(
    (field) =>
      /^v1=[a-f0-9]{64}$/.test(field) &&
      timingSafeEqual(digest, Buffer.from(field.slice(3), "hex")),
  );
  return matches ? bytes.toString("utf8") : reply(401);
}

const id = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\w-]+$/);
const seconds = z.int().nonnegative().max(253402300799);
const envelope = z.object({ id, type: z.string(), created: seconds, api_version: z.string() });
const notification = z.object({
  id,
  customer: id,
  items: z.object({ data: z.array(z.object({})) }),
});
const price = z.object({
  id,
  product: id,
  nickname: z.string().nullish(),
  type: z.literal("recurring"),
  unit_amount: z.int().nonnegative().nullable(),
  currency: z.string().regex(/^[a-z]{3}$/i),
  recurring: z.object({ interval: z.enum(["day", "week", "month", "year"]) }),
});
const subscription = z.object({
  id,
  customer: id,
  status: z.enum([
    "active",
    "trialing",
    "past_due",
    "unpaid",
    "canceled",
    "paused",
    "incomplete",
    "incomplete_expired",
  ]),
  cancel_at_period_end: z.boolean(),
  start_date: seconds,
  current_period_end: seconds,
  items: z.object({ data: z.tuple([z.object({ price })]) }),
  metadata: z.object({ cancellation_reason: z.string().nullish() }).nullish(),
  cancellation_details: z.object({ reason: z.string().nullish() }).nullish(),
});

// The isolated provider is available only on a loopback publication. Never
// forward a Stripe credential to an override, a redirect or an event URL.
async function retrieve(env: Publication, subscriptionId: string) {
  let origin = "https://api.stripe.com";
  const headers = new Headers({ "Stripe-Version": "2020-08-27" });
  if (env.STRIPE_API_URL) {
    const local = /^http:\/\/127\.0\.0\.1:\d+\/?$/;
    if (!local.test(env.STRIPE_API_URL) || !local.test(env.ADMIN_ORIGIN ?? "")) return reply(503);
    origin = new URL(env.STRIPE_API_URL).origin;
  } else {
    if (!env.STRIPE_RESTRICTED_KEY) return reply(503);
    headers.set("Authorization", "Bearer " + env.STRIPE_RESTRICTED_KEY);
  }
  const response = await fetch(origin + "/v1/subscriptions/" + subscriptionId, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return reply(response.status === 401 ? 401 : 502);
  return subscription.parse(await response.json());
}

// saveSubscriptionChange and MemberRepository.linkSubscription look up the
// customer locally, then read the subscription again, even on a retry. Neither
// the event's old status nor a member ID in metadata is an entitlement.
export async function stripeWebhook(request: Request, env: Publication) {
  const body = await verifiedBody(request, env.STRIPE_WEBHOOK_SECRET);
  if (body instanceof Response) return body;
  try {
    const payload = JSON.parse(body);
    const event = envelope.parse(payload);
    if (!/^customer\.subscription\.(created|updated|deleted)$/.test(event.type)) return reply(200);
    const notice = notification.parse(payload.data?.object);
    if (notice.items.data.length !== 1) return reply(200);
    const memberId = await stripeMemberId(env.DB, notice.customer);
    if (!memberId) return reply(200);

    const version = await stripeSubscriptionVersion(env.DB, notice.id);
    const current = await retrieve(env, notice.id);
    if (current instanceof Response) return current;
    if (current.id !== notice.id || current.customer !== notice.customer) return reply(502);
    const { price } = current.items.data[0];
    const tierId = await stripeTierId(env.DB, price.product);
    // ProductRepository.getDefaultProduct selects the lowest monthly price.
    // If no active default exists, withdraw the old grant and allow a retry.
    if (!tierId && !version) return reply(503);
    await applySubscriptionEvent(
      env.DB,
      {
        eventId: event.id,
        created: event.created,
        subscriptionId: current.id,
        customerId: current.customer,
        memberId,
        tierId,
        priceId: price.id,
        productId: price.product,
        nickname: price.nickname ?? null,
        interval: price.recurring.interval,
        currency: price.currency,
        amount: price.unit_amount,
        status: current.status,
        startDate: new Date(current.start_date * 1000).toISOString(),
        currentPeriodEnd: new Date(current.current_period_end * 1000).toISOString(),
        cancelAtPeriodEnd: current.cancel_at_period_end,
        cancellationReason:
          current.metadata?.cancellation_reason ||
          (current.cancellation_details?.reason === "payment_failed" ? "Payment failed" : null),
      },
      version,
    );
    return reply(tierId ? 200 : 503);
  } catch (error) {
    // Do not acknowledge an unreadable event or failed write. A concurrent
    // sync may have won while we were fetching. Retry with a fresh snapshot.
    return reply(error instanceof SubscriptionConflictError ? 503 : 500);
  }
}
