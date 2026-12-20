import type { MemberProfile } from "@ghostflare/database/members";
import { product } from "../auth/tiers";

// MemberBREADService.attachSubscriptionsToMember represents non-Stripe
// grants as zero-price subscriptions. They have no external customer or
// payment identifiers, no renewal and no card on file.
export function complimentary(member: MemberProfile, admin: boolean) {
  const tiers = member.tiers.map((tier) => ({ ...product(tier), expiry_at: null }));
  const plan = { id: "", nickname: "Complimentary", interval: "year", currency: "USD", amount: 0 };
  const subscriptions = tiers.map((tier) => ({
    id: "",
    tier,
    customer: { id: "", name: member.name, email: member.email },
    plan,
    status: "active",
    start_date: member.granted_at,
    default_payment_card_last4: "****",
    cancel_at_period_end: false,
    cancellation_reason: null,
    current_period_end: null,
    price: {
      ...plan,
      price_id: "",
      type: "recurring",
      ...(admin
        ? { tier: { id: "", tier_id: tier.id } }
        : { product: { id: "", product_id: tier.id } }),
    },
    offer: null,
    offer_redemptions: [],
    next_payment: {
      original_amount: 0,
      amount: 0,
      interval: "year",
      currency: "USD",
      discount: null,
    },
  }));
  return { tiers, subscriptions };
}
