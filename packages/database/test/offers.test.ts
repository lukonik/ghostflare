import { afterEach, beforeEach, expect, test } from "vitest";
import { readContentOffer } from "../src";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const id = "0123456789abcdef01234567";

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
});
afterEach(() => runtime.dispose());

async function signup() {
  const tier = await db.prepare("SELECT id, name FROM tiers WHERE type='paid'").first();
  await db
    .prepare(`INSERT INTO offers
      (id, name, code, stripe_coupon_id, product_id, interval, currency, discount_type,
       discount_amount, duration, duration_in_months, portal_title)
      SELECT ?, ' Harbor ', 'harbor-code', 'provider-coupon', id, 'year', 'usd', 'percent',
             12, 'once', 3, ' Welcome! ' FROM tiers WHERE type='paid'`)
    .bind(id)
    .run();
  return tier;
}

test("signup reads expose the public offer and its current tier even after archival", async () => {
  expect(await readContentOffer(db, id)).toBeNull();
  const tier = await signup();
  const initial = {
    id,
    name: "Harbor",
    display_title: "Welcome!",
    display_description: "",
    type: "percent",
    cadence: "year",
    amount: 12,
    duration: "once",
    duration_in_months: null,
    currency_restriction: false,
    currency: null,
    status: "active",
    redemption_type: "signup",
    tier,
  };
  expect(await readContentOffer(db, id)).toStrictEqual(initial);
  await expect(
    db.batch([
      db.prepare("UPDATE offers SET active=0"),
      db.prepare("UPDATE offers SET product_id='unknown'"),
    ]),
  ).rejects.toThrow(/FOREIGN KEY/);
  expect(await readContentOffer(db, id)).toStrictEqual(initial);
  await db.batch([
    db.prepare("UPDATE offers SET active=0"),
    db.prepare("UPDATE tiers SET name='New Harbor', active=0 WHERE type='paid'"),
  ]);
  expect(await readContentOffer(db, id)).toStrictEqual({
    ...initial,
    status: "archived",
    tier: { ...tier, name: "New Harbor" },
  });
});

test("retention offers have no tier, and only fixed discounts expose currency", async () => {
  await db
    .prepare(`INSERT INTO offers
      (id, name, code, interval, currency, discount_type, discount_amount, duration,
       duration_in_months, redemption_type, portal_description)
      VALUES (?, 'Come back', 'return', 'month', 'eur', 'amount', 150, 'repeating',
              3, 'retention', ' Summer ')`)
    .bind(id)
    .run();
  const fixed = {
    id,
    name: "Come back",
    display_title: "",
    display_description: "Summer",
    type: "fixed",
    cadence: "month",
    amount: 150,
    duration: "repeating",
    duration_in_months: 3,
    currency_restriction: true,
    currency: "EUR",
    status: "active",
    redemption_type: "retention",
    tier: null,
  };
  expect(await readContentOffer(db, id)).toStrictEqual(fixed);
  await db
    .prepare("UPDATE offers SET discount_type='trial', duration='trial', discount_amount=14")
    .run();
  expect(await readContentOffer(db, id)).toStrictEqual({
    ...fixed,
    type: "trial",
    duration: "trial",
    duration_in_months: null,
    amount: 14,
    currency_restriction: false,
    currency: null,
  });
});

test("invalid stored offers are absent while valid zero and maximum values remain readable", async () => {
  await signup();
  for (const change of [
    "name=printf('%041d',1)",
    "portal_description=printf('%0191d',1) || ' '",
    "discount_amount=101",
    "discount_amount=2.5",
    "discount_amount=-1",
    "discount_type='amount', currency='12x'",
    "discount_type='trial'",
    "duration='repeating'",
    "duration='repeating', interval='month', duration_in_months=0",
    "product_id=NULL",
    "redemption_type='retention'",
  ]) {
    await db.prepare("UPDATE offers SET " + change).run();
    expect(await readContentOffer(db, id), change).toBeNull();
    await db.prepare("DELETE FROM offers").run();
    await signup();
  }
  await db
    .prepare(`UPDATE offers SET name=printf('%040d',1), portal_description=printf('%0191d',1),
    discount_amount=100`)
    .run();
  expect(await readContentOffer(db, id)).toMatchObject({ amount: 100 });
  await db.prepare("UPDATE offers SET discount_amount=0").run();
  expect(await readContentOffer(db, id)).toMatchObject({ amount: 0 });
});
