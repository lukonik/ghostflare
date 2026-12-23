import type { disposableGhost } from "./target";
import type { workerPublication } from "./worker-target";

type Publication =
  | ReturnType<typeof disposableGhost>
  | Awaited<ReturnType<typeof workerPublication>>;

const createdAt = "2025-02-03 12:00:00";
export const offerTier = { id: "000000000000000000000581", name: "Harbor Patrons" };

export const activeOffer = {
  id: "000000000000000000000582",
  name: "Early subscribers",
  display_title: "A spring subscription",
  display_description: "Save on your first year.",
  type: "percent",
  cadence: "year",
  amount: 12,
  duration: "once",
  duration_in_months: null,
  currency_restriction: false,
  currency: null,
  status: "active",
  redemption_type: "signup",
  tier: offerTier,
};

export async function offerSql(site: Publication, ...statements: string[]) {
  if ("db" in site) {
    await site.db.batch(statements.map((statement) => site.db.prepare(statement)));
  } else {
    site.fixtureSql(statements.join("; "));
  }
}

export async function seedActiveOffer(site: Publication) {
  // Use the same local product/offer fixture as Ghost's e2e-api/content test.
  // These rows belong to the disposable database and require no provider.
  const tiers = "db" in site ? "tiers" : "products";
  await offerSql(
    site,
    `INSERT INTO ${tiers} (id, name, slug, type, visibility, description, currency,
      monthly_price, yearly_price, created_at)
      VALUES ('${offerTier.id}', '${offerTier.name}', 'harbor-patrons', 'paid', 'public',
        'Fixture tier description', 'USD', 500, 5000, '${createdAt}')`,
    `INSERT INTO offers (id, name, code, product_id, stripe_coupon_id, interval, currency,
      discount_type, discount_amount, duration, duration_in_months, portal_title,
      portal_description, created_at)
      VALUES ('${activeOffer.id}', ' ${activeOffer.name} ', 'spring-fixture', '${offerTier.id}',
        'comparison-coupon', 'year', 'usd', 'percent', 12, 'once', 5,
        ' ${activeOffer.display_title} ', ' ${activeOffer.display_description} ', '${createdAt}')`,
  );
}
