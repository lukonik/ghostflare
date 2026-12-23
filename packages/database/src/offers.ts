import type { D1Database } from "@cloudflare/workers-types";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tiers } from "./tiers";

// Content reads never need the redemption code or provider coupon ID.
const offers = sqliteTable("offers", {
  id: text().primaryKey(),
  active: integer({ mode: "boolean" }).notNull(),
  name: text().notNull(),
  product_id: text(),
  interval: text({ enum: ["month", "year"] }).notNull(),
  currency: text(),
  discount_type: text({ enum: ["percent", "amount", "trial"] }).notNull(),
  discount_amount: integer().notNull(),
  duration: text({ enum: ["trial", "once", "repeating", "forever"] }).notNull(),
  duration_in_months: integer(),
  portal_title: text(),
  portal_description: text(),
  redemption_type: text({ enum: ["signup", "retention"] }).notNull(),
  created_at: text().notNull(),
});

// Ghost's repository treats a stored offer that fails domain validation as
// absent. The display limits apply before trimming, even for descriptions.
function validOffer(row: typeof offers.$inferSelect) {
  const { discount_amount: amount, discount_type: type, duration_in_months: months } = row;
  if (!row.name || row.name.length > 40 || !Number.isFinite(Date.parse(row.created_at)))
    return false;
  if ((row.portal_title?.length ?? 0) > 191 || (row.portal_description?.length ?? 0) > 191)
    return false;
  if (!Number.isInteger(amount) || amount < 0 || (type === "percent" && amount > 100)) return false;
  if (type === "amount" && !/^[a-z]{3}$/i.test(row.currency ?? "")) return false;
  if (type === "trial" && row.duration !== "trial") return false;
  if (row.duration === "repeating")
    return row.interval === "month" && Number.isInteger(months) && months !== null && months > 0;
  return true;
}

export async function readContentOffer(binding: D1Database, id: string) {
  // Lookup by ID includes archived offers. Eligibility for signup or
  // redemption is a separate decision from displaying the offer.
  const result = await drizzle(binding)
    .select({ offer: offers, tier: { id: tiers.id, name: tiers.name } })
    .from(offers)
    .leftJoin(tiers, eq(offers.product_id, tiers.id))
    .where(eq(offers.id, id))
    .get();
  if (!result || !validOffer(result.offer)) return null;
  const { offer, tier } = result;
  if ((offer.redemption_type === "signup") !== (tier !== null)) return null;

  const fixed = offer.discount_type === "amount";
  return {
    id: offer.id,
    name: offer.name.trim(),
    display_title: offer.portal_title?.trim() ?? "",
    display_description: offer.portal_description?.trim() ?? "",
    type: fixed ? "fixed" : offer.discount_type,
    cadence: offer.interval,
    amount: offer.discount_amount,
    duration: offer.duration,
    duration_in_months: offer.duration === "repeating" ? offer.duration_in_months : null,
    currency_restriction: fixed,
    currency: fixed ? offer.currency!.toUpperCase() : null,
    status: offer.active ? "active" : "archived",
    redemption_type: offer.redemption_type,
    tier,
  };
}
