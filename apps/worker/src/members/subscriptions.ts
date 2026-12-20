import type { MemberProfile, PaidSubscription } from "@ghostflare/database/members";
import { product } from "../auth/tiers";

// MemberBREADService.attachSubscriptionsToMember represents non-Stripe
// grants as zero-price subscriptions. They have no external customer or
// payment identifiers, no renewal and no card on file.
function complimentary(member: MemberProfile, admin: boolean) {
  if (member.status !== "comped" || !member.complimentaryTier) return [];
  const tier = { ...product(member.complimentaryTier), expiry_at: null };
  const plan = { id: "", nickname: "Complimentary", interval: "year", currency: "USD", amount: 0 };
  return [
    {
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
    },
  ];
}

// Ghost uses the same subscription serializer for current_subscription
// without loading the customer, price, tier and offer relations.
function summary(sub: PaidSubscription) {
  return {
    id: sub.subscriptionId,
    customer: { id: sub.customerId, name: null, email: null },
    plan: {
      id: sub.priceId,
      nickname: sub.nickname || sub.interval,
      amount: sub.amount,
      interval: sub.interval,
      currency: sub.currency.toUpperCase(),
    },
    status: sub.status,
    start_date: sub.startDate,
    default_payment_card_last4: null,
    cancel_at_period_end: sub.cancelAtPeriodEnd,
    cancellation_reason: sub.cancellationReason,
    current_period_end: sub.currentPeriodEnd,
    trial_start_at: null,
    trial_end_at: null,
    discount_start: null,
    discount_end: null,
  };
}

export function memberSubscriptions(member: MemberProfile, admin: boolean) {
  const tiers = member.tiers.map((tier) => ({ ...product(tier), expiry_at: null }));
  const paid = member.paidSubscriptions.map((sub) => {
    const base = summary(sub);
    const { amount, interval, currency } = base.plan;
    const link = { id: sub.productId, name: sub.tier.name };
    return {
      ...base,
      // An ended subscription can remain in history without a current tier.
      tier: tiers.find((tier) => tier.id === sub.tier.id),
      price: {
        ...base.plan,
        nickname: sub.nickname,
        price_id: sub.localPriceId,
        type: "recurring",
        ...(admin
          ? { tier: { ...link, tier_id: sub.tier.id } }
          : { product: { ...link, product_id: sub.tier.id } }),
      },
      offer: null,
      offer_redemptions: [],
      next_payment: sub.entitled
        ? { original_amount: amount, amount, interval, currency, discount: null }
        : null,
    };
  });
  const [current] = member.paidSubscriptions;
  return {
    tiers,
    subscriptions: [...paid, ...complimentary(member, admin)],
    current_subscription: current ? summary(current) : null,
  };
}
