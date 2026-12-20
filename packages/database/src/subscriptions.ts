import type { D1Database } from "@cloudflare/workers-types";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Tier } from "./tiers";

export const subscriptions = sqliteTable("stripe_subscriptions", {
  subscriptionId: text("subscription_id").primaryKey(),
  memberId: text("member_id").notNull(),
  tierId: text("tier_id"),
  customerId: text("customer_id").notNull(),
  priceId: text("price_id").notNull(),
  productId: text("product_id").notNull(),
  status: text({
    enum: [
      "active",
      "trialing",
      "unpaid",
      "past_due",
      "incomplete",
      "incomplete_expired",
      "paused",
      "canceled",
    ],
  }).notNull(),
  entitled: integer({ mode: "boolean" }).notNull(),
  startDate: text("start_date").notNull(),
  currentPeriodEnd: text("current_period_end").notNull(),
  cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" }).notNull(),
  cancellationReason: text("cancellation_reason"),
  nickname: text(),
  interval: text({ enum: ["day", "week", "month", "year"] }).notNull(),
  currency: text().notNull(),
  amount: integer(),
});

type Snapshot = typeof subscriptions.$inferSelect;
export type PaidSubscription = Omit<Snapshot, "memberId" | "tierId"> & {
  tier: Tier;
  localPriceId: string;
};
export type SubscriptionEvent = Omit<Snapshot, "entitled" | "nickname" | "cancellationReason"> & {
  eventId: string;
  created: number;
  nickname?: string | null;
  cancellationReason?: string | null;
};

export class SubscriptionConflictError extends Error {}

export function stripeMemberId(db: D1Database, customerId: string) {
  return db
    .prepare("SELECT member_id FROM stripe_customers WHERE customer_id = ?")
    .bind(customerId)
    .first<string>("member_id");
}

export function stripeTierId(db: D1Database, productId: string) {
  return db
    .prepare(`SELECT coalesce(
      (SELECT tier_id FROM stripe_products WHERE product_id = ?),
      (SELECT tier_id FROM stripe_default_tier)) AS tier_id`)
    .bind(productId)
    .first<string>("tier_id");
}

const current =
  "SELECT version, customer_id, member_id FROM stripe_subscriptions WHERE subscription_id = ?";

export function stripeSubscriptionVersion(db: D1Database, subscriptionId: string) {
  return db.prepare(current).bind(subscriptionId).first<string>("version");
}

// The caller reads the version BEFORE fetching the current subscription from
// Stripe. Event time describes delivery input, not the retrieved state. Even
// two events in the same second, or an old retry, can carry a fresh snapshot.
// On a conflict the caller must fetch again, never replay its stale snapshot.
export async function applySubscriptionEvent(
  db: D1Database,
  event: SubscriptionEvent,
  expectedVersion: string | null,
) {
  const version = crypto.randomUUID();
  const [before, saved, , removed] = await db.batch<{
    version: string;
    customer_id: string;
    member_id: string;
  }>([
    db.prepare(current).bind(event.subscriptionId),
    db
      .prepare(`INSERT INTO stripe_subscriptions
        (subscription_id, version, customer_id, member_id, price_id, tier_id, product_id, status,
         start_date, current_period_end, cancel_at_period_end, cancellation_reason, nickname, interval, currency, amount)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16
      WHERE (SELECT version FROM stripe_subscriptions WHERE subscription_id = ?1) IS ?17
        AND NOT EXISTS (SELECT 1 FROM stripe_subscriptions
          WHERE subscription_id = ?1 AND (customer_id <> ?3 OR member_id <> ?4))
      ON CONFLICT (subscription_id) DO UPDATE SET
        version=excluded.version, price_id=excluded.price_id, tier_id=excluded.tier_id,
        product_id=excluded.product_id, status=excluded.status, start_date=excluded.start_date,
        current_period_end=excluded.current_period_end, cancel_at_period_end=excluded.cancel_at_period_end,
        cancellation_reason=excluded.cancellation_reason, nickname=excluded.nickname,
        interval=excluded.interval, currency=excluded.currency, amount=excluded.amount
      WHERE (price_id, tier_id, product_id, status, start_date, current_period_end, cancel_at_period_end,
         cancellation_reason, nickname, interval, currency, amount) IS NOT
        (excluded.price_id, excluded.tier_id, excluded.product_id, excluded.status, excluded.start_date,
         excluded.current_period_end, excluded.cancel_at_period_end, excluded.cancellation_reason,
         excluded.nickname, excluded.interval, excluded.currency, excluded.amount)
      RETURNING version, customer_id, member_id`)
      .bind(
        event.subscriptionId,
        version,
        event.customerId,
        event.memberId,
        event.priceId,
        event.tierId,
        event.productId,
        event.status,
        event.startDate,
        event.currentPeriodEnd,
        Number(event.cancelAtPeriodEnd),
        event.cancellationReason ?? null,
        event.nickname ?? null,
        event.interval,
        event.currency,
        event.amount,
        expectedVersion,
      ),
    db
      .prepare(`INSERT INTO stripe_events
      SELECT version, ?, ?, subscription_id, price_id, status, cancel_at_period_end, current_period_end
      FROM stripe_subscriptions WHERE subscription_id = ? AND version = ?`)
      .bind(event.eventId, event.created, event.subscriptionId, version),
    // A paid membership replaces the comp. Inactive and legacy complimentary
    // subscriptions only replace a staff grant on their own product.
    db
      .prepare(`DELETE FROM member_tiers WHERE member_uuid = (
      SELECT p.uuid FROM member_profile p JOIN stripe_subscriptions s ON p.id = s.member_id
      WHERE s.subscription_id = ? AND s.version IN (?, ?) AND s.customer_id = ? AND s.member_id = ?
        AND ((s.entitled AND lower(coalesce(s.nickname, '')) <> 'complimentary')
          OR s.tier_id = member_tiers.tier_id))
      RETURNING member_uuid`)
      .bind(event.subscriptionId, version, expectedVersion, event.customerId, event.memberId),
    db
      .prepare(`UPDATE member_user SET updated_at = max(updated_at + 1, ?)
      WHERE id = (SELECT p.uuid FROM member_profile p JOIN stripe_subscriptions s ON p.id = s.member_id
      WHERE s.subscription_id = ? AND (s.version = ? OR changes() = 1))`)
      .bind(Date.now(), event.subscriptionId, version),
    // Even an unchanged observation supersedes older in-flight retrievals.
    // Rotate only the token after all effects have checked for a real change.
    db
      .prepare(`UPDATE stripe_subscriptions SET version = ?
      WHERE subscription_id = ? AND customer_id = ? AND member_id = ? AND version = ?`)
      .bind(version, event.subscriptionId, event.customerId, event.memberId, expectedVersion),
  ]);
  const previous = before.results[0];
  if ((previous?.version ?? null) !== expectedVersion)
    throw new SubscriptionConflictError("Subscription changed during retrieval");
  if (
    previous &&
    (previous.customer_id !== event.customerId || previous.member_id !== event.memberId)
  )
    throw new SubscriptionConflictError("Subscription belongs to another customer");
  return saved.results.length === 1 || removed.results.length === 1;
}
