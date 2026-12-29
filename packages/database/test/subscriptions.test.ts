import { afterEach, beforeEach, expect, test } from "vitest";
import {
  addTier,
  createPostRepository,
  editTier,
  listTiers,
  publicRevision,
  setMemberTiers,
  TierInputError,
} from "../src";
import {
  addAdminMember,
  applySubscriptionEvent,
  browseMembers,
  getMember,
  getMemberByUuid,
  stripeMemberId,
  stripeSubscriptionVersion,
  stripeTierId,
  SubscriptionConflictError,
  type NewsletterAudience,
  type SubscriptionEvent,
} from "../src/members";
import { content } from "./content";
import {
  databaseRuntime,
  migrate,
  migrateThroughAuthors,
  migrateThroughPreferences,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrateThroughPreferences(db);
  await migrate(db, "0016_tiers.sql");
});

afterEach(async () => runtime.dispose());

async function setup(comp = false) {
  const [free, paid] = await listTiers(db);
  const second = (await addTier(db, { name: "Beacon", currency: "USD" }, "owner"))!;
  // Exercise the upgrade with existing people and grants.
  await db
    .prepare(`INSERT INTO member_user (id,name,email,created_at,updated_at)
    VALUES ('reader','Reader','reader@example.test',1,1)`)
    .run();
  await db.prepare("INSERT INTO member_newsletters SELECT 'reader',id FROM newsletters").run();
  if (comp)
    await db
      .prepare("INSERT INTO member_tiers (member_uuid,tier_id) VALUES ('reader',?)")
      .bind(paid.id)
      .run();
  await migrate(db, "0017_paid_subscriptions.sql");
  await migrate(db, "0018_newsletter_audience.sql");
  await migrate(db, "0019_newsletter_delivery.sql");
  await migrate(db, "0020_comments.sql");
  const member = (await getMemberByUuid(db, "reader"))!;
  expect(member).toMatchObject({
    status: comp ? "comped" : "free",
    paidSubscriptions: [],
    subscribed: true,
  });
  await db.batch([
    db
      .prepare("INSERT INTO stripe_customers (customer_id,member_id) VALUES ('cus',?)")
      .bind(member.id),
    db
      .prepare("INSERT INTO stripe_products (product_id,tier_id) VALUES ('prod',?), ('prod2',?)")
      .bind(paid.id, second.id),
  ]);
  const event: SubscriptionEvent = {
    eventId: "evt",
    created: 1750000000,
    subscriptionId: "sub",
    memberId: member.id,
    customerId: "cus",
    priceId: "monthly",
    productId: "prod",
    tierId: paid.id,
    amount: 500,
    currency: "usd",
    interval: "month",
    status: "active",
    startDate: "2026-03-03T10:00:00.000Z",
    currentPeriodEnd: "2026-04-03T10:00:00.000Z",
    cancelAtPeriodEnd: false,
  };
  const send = async (patch: Partial<SubscriptionEvent> = {}) => {
    const next = { ...event, ...patch };
    const version = await stripeSubscriptionVersion(db, next.subscriptionId);
    return applySubscriptionEvent(db, next, version);
  };
  return { member, free, paid, second, event, send };
}

const changes = async () =>
  (await db.prepare("SELECT tier_id, action FROM member_tier_events ORDER BY id").all()).results;
const count = () => db.prepare("SELECT COUNT(*) AS total FROM stripe_events").first("total");

test("directory exclusions page by current status even when paid and complimentary access overlap", async () => {
  const { paid, second, send } = await setup();
  await addAdminMember(db, { email: "free@example.test", name: null, tiers: [] }, "owner");
  await addAdminMember(
    db,
    { email: "comp@example.test", name: null, tiers: [paid.id], newsletters: [] },
    "owner",
  );
  await send({ nickname: "Complimentary" });
  const premium = {
    subscriptionId: "sub2",
    productId: "prod2",
    priceId: "yearly",
    tierId: second.id,
  };
  await send(premium);

  async function excluding(value: "free" | "paid" | "comped", expected: string[]) {
    for (let offset = 0; offset <= expected.length; offset++) {
      const { members, total } = await browseMembers(db, {
        status: { value, exclude: true },
        order: "email asc",
        limit: 1,
        offset,
      });
      expect(total).toBe(expected.length);
      expect(members.map((member) => member.email)).toEqual(expected.slice(offset, offset + 1));
    }
  }

  await excluding("paid", ["comp@example.test", "free@example.test"]);
  await excluding("comped", ["free@example.test", "reader@example.test"]);
  await excluding("free", ["comp@example.test", "reader@example.test"]);
  await send({ ...premium, status: "canceled" });
  await excluding("paid", ["comp@example.test", "free@example.test", "reader@example.test"]);
  await excluding("comped", ["free@example.test"]);
});

test("newsletter groups union overlapping tiers and use current access for paid, complimentary and free", async () => {
  const { paid, second, send } = await setup(true);
  const audience = { newsletterSlug: "default-newsletter" };
  const recipients = async (segments?: NewsletterAudience["segments"], paidOnly = false) => {
    const { members, total } = await browseMembers(db, {
      limit: 10,
      offset: 0,
      audience: { ...audience, segments, paidOnly },
    });
    expect(total).toBe(members.length);
    return members.map((m) => m.status).sort();
  };
  expect(await recipients(["comped"])).toEqual(["comped"]);
  expect(await recipients(["paid"])).toEqual([]);
  await addAdminMember(db, { email: "free@example.test", name: null, tiers: [] }, "owner");
  await addAdminMember(db, { email: "comp@example.test", name: null, tiers: [paid.id] }, "owner");
  await addAdminMember(
    db,
    { email: "other@example.test", name: null, tiers: [paid.id], newsletters: [] },
    "owner",
  );
  await send({ nickname: "Complimentary" });
  expect(await recipients(["comped"])).toEqual(["comped", "comped"]);
  expect(await recipients(["paid"])).toEqual([]);
  const premium = {
    subscriptionId: "sub2",
    productId: "prod2",
    priceId: "yearly",
    tierId: second.id,
  };
  await send(premium);
  expect(await recipients()).toEqual(["comped", "free", "paid"]);
  expect(await recipients([])).toEqual([]);
  expect(await recipients(["free", "nonFree"])).toEqual(["comped", "free", "paid"]);
  expect(await recipients(["nonFree"])).toEqual(["comped", "paid"]);
  expect(await recipients(["paid"])).toEqual(["paid"]);
  expect(await recipients(["comped"])).toEqual(["comped"]);
  expect(await recipients([{ tierSlug: second.slug }])).toEqual(["paid"]);
  expect(await recipients([{ tierId: paid.id }, { tierSlug: second.slug }])).toEqual([
    "comped",
    "paid",
  ]);
  expect(await recipients(["free", { tierId: second.id }])).toEqual(["free", "paid"]);
  expect(await recipients(["free", { tierId: second.id }], true)).toEqual(["paid"]);
  await send({ ...premium, status: "canceled" });
  expect(await recipients([{ tierSlug: second.slug }])).toEqual([]);
  expect(await recipients(["comped"])).toEqual(["comped", "comped"]);
  await send({ status: "canceled" });
  expect(await recipients(["free"])).toEqual(["free", "free"]);
  await db.prepare("UPDATE newsletters SET visibility = 'paid'").run();
  expect(await recipients()).toEqual(["comped"]);
  expect(await recipients(["free"])).toEqual([]);
});

test("a paid web button follows subscription entitlement on a public post", async () => {
  const { member, send } = await setup();
  const posts = createPostRepository(db);
  const lead = "<p>Departure board</p>";
  const link = '<a href="/cabins/">Choose a cabin</a>';
  const block =
    '<!--kg-gated-block:begin nonMember:false memberSegment:"status:-free" -->' +
    link +
    "<!--kg-gated-block:end-->";
  const post = await posts.create(
    {
      id: "boarding",
      title: "Boarding",
      slug: "boarding",
      authorId: "owner",
      ...content("Departure board"),
      html: lead + block,
      visibility: "public",
    },
    "owner",
  );
  const check = async (visible: boolean) => {
    expect(await posts.findPublicBySlug(post.slug, member)).toMatchObject({
      access: true,
      html: visible ? lead + link : lead,
    });
    expect(await posts.findContentById(post.id)).toMatchObject({ access: true, html: lead });
  };
  await check(false);
  await send();
  await check(true);
  await send({ eventId: "cancel", cancelAtPeriodEnd: true });
  await check(true);
  await send({ eventId: "expired", status: "canceled" });
  await check(false);
});

test("activation, cancellation at period end, renewal and expiry use live snapshots, including on retry", async () => {
  const { member, paid, event, send } = await setup();
  const posts = createPostRepository(db);
  const html = "<p>preview</p><!--members-only--><p>private</p>";
  const post = await posts.create(
    {
      id: "post",
      title: "Pier",
      slug: "pier",
      authorId: "owner",
      ...content("private"),
      html,
      visibility: "tiers",
      tiers: [paid.id],
    },
    "owner",
  );
  const revision = await publicRevision(db);
  const check = async (access: boolean) => {
    expect(await posts.findPublicBySlug(post.slug, member)).toMatchObject({
      access,
      html: access ? html : "<p>preview</p>",
    });
    expect(await posts.listPublic({ page: 1, limit: 1, reader: member })).toMatchObject({
      posts: [{ access }],
    });
    expect(await posts.findPublicById(post.id, "anonymous")).toMatchObject({ access: false });
    const current = (await getMember(db, member.id))!;
    expect(current).toEqual(await getMemberByUuid(db, member.uuid));
    expect(current).toMatchObject({
      status: access ? "paid" : "free",
      tiers: access ? [paid] : [],
      newsletters: member.newsletters,
    });
    return current;
  };
  await check(false);
  expect(await send()).toBe(true);
  const first = await check(true);
  expect(first.paidSubscriptions).toEqual([
    {
      customerId: "cus",
      subscriptionId: "sub",
      status: "active",
      entitled: true,
      tier: paid,
      priceId: "monthly",
      localPriceId: expect.stringMatching(/^[0-9a-f]{24}$/),
      productId: "prod",
      nickname: null,
      amount: 500,
      interval: "month",
      currency: "usd",
      startDate: event.startDate,
      currentPeriodEnd: event.currentPeriodEnd,
      cancelAtPeriodEnd: false,
      cancellationReason: null,
    },
  ]);
  expect(await send()).toBe(false);
  expect(await send({ eventId: "duplicate" })).toBe(false);
  expect(await check(true)).toEqual(first);
  expect(await count()).toBe(1);
  expect(
    await send({ eventId: "cancel", cancelAtPeriodEnd: true, cancellationReason: "pause" }),
  ).toBe(true);
  expect((await check(true)).paidSubscriptions[0]).toMatchObject({
    cancelAtPeriodEnd: true,
    cancellationReason: "pause",
  });
  const currentPeriodEnd = "2026-05-03T10:00:00.000Z";
  expect(await send({ currentPeriodEnd })).toBe(true);
  expect((await check(true)).paidSubscriptions[0]).toMatchObject({
    currentPeriodEnd,
    cancelAtPeriodEnd: false,
  });
  expect(await send({ status: "canceled", currentPeriodEnd })).toBe(true);
  expect(await send({ status: "canceled", currentPeriodEnd })).toBe(false);
  expect((await check(false)).paidSubscriptions).toMatchObject([
    { status: "canceled", entitled: false },
  ]);
  expect(await count()).toBe(4);
  expect(await changes()).toEqual([
    { tier_id: paid.id, action: "added" },
    { tier_id: paid.id, action: "removed" },
  ]);
  expect(await publicRevision(db)).toBe(revision);
});

test("paid status replaces a comp, preserves overlapping subscriptions and protects active products from staff edits", async () => {
  const { member, paid, second, send } = await setup(true);
  for (const status of ["trialing", "active", "past_due", "unpaid"] as const) {
    await send({ status });
    expect(await getMember(db, member.id)).toMatchObject({
      status: "paid",
      tiers: [paid],
      complimentaryTier: null,
      granted_at: null,
    });
  }
  expect(await setMemberTiers(db, member.id, [paid.id], "owner")).toBe(true);
  await expect(setMemberTiers(db, member.id, [], "owner")).rejects.toThrow(TierInputError);
  await expect(setMemberTiers(db, member.id, [second.id], "owner")).rejects.toThrow(TierInputError);
  expect(await setMemberTiers(db, member.id, [], "writer")).toBe(false);
  await send({ subscriptionId: "other" });
  expect(await changes()).toEqual([{ tier_id: paid.id, action: "added" }]);
  expect(await getMember(db, member.id)).toMatchObject({
    tiers: [paid],
    paidSubscriptions: [{ subscriptionId: "other" }, { subscriptionId: "sub" }],
  });
  const yearly = {
    tierId: second.id,
    productId: "prod2",
    priceId: "yearly",
    amount: 5000,
    interval: "year",
  } as const;
  await send(yearly);
  expect(await getMember(db, member.id)).toMatchObject({ status: "paid", tiers: [paid, second] });
  await send({ subscriptionId: "other", status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({
    status: "paid",
    tiers: [second],
    paidSubscriptions: [{ subscriptionId: "sub" }, { subscriptionId: "other" }],
  });
  await editTier(db, second.id, { active: false, yearly_price: 9200 }, "owner");
  expect(await getMember(db, member.id)).toMatchObject({
    status: "paid",
    paidSubscriptions: [
      { amount: 5000, tier: { active: false, yearly_price: 9200 } },
      { status: "canceled" },
    ],
  });
  await send({ ...yearly, status: "paused" });
  expect(await getMember(db, member.id)).toMatchObject({ status: "free", tiers: [] });
  expect(await changes()).toEqual([
    { tier_id: paid.id, action: "added" },
    { tier_id: second.id, action: "added" },
    { tier_id: paid.id, action: "removed" },
    { tier_id: second.id, action: "removed" },
  ]);
});

test("failed related writes roll back the grant, snapshot, version and events, so the same delivery can retry", async () => {
  const { member, second, event } = await setup(true);
  const change = { ...event, tierId: second.id, productId: "prod2", priceId: "yearly" };
  const initial = await changes();
  await db
    .prepare(
      "CREATE TRIGGER abort_member BEFORE UPDATE ON member_user BEGIN SELECT RAISE(ABORT,'failed member'); END",
    )
    .run();
  await expect(applySubscriptionEvent(db, change, null)).rejects.toThrow("failed member");
  expect(await stripeSubscriptionVersion(db, event.subscriptionId)).toBeNull();
  expect(await getMember(db, member.id)).toEqual(member);
  expect(await count()).toBe(0);
  expect(await changes()).toEqual(initial);
  expect(await db.prepare("SELECT * FROM stripe_prices").first()).toBeNull();
  await db.prepare("DROP TRIGGER abort_member").run();
  expect(await applySubscriptionEvent(db, change, null)).toBe(true);
  expect(await getMember(db, member.id)).toMatchObject({
    status: "paid",
    tiers: [second],
    complimentaryTier: null,
  });
  expect(await count()).toBe(1);
  expect(await db.prepare("PRAGMA foreign_key_check").first()).toBeNull();
});

test("two outstanding fetches cannot overwrite the winning snapshot, including after a cancel", async () => {
  const { event, send, member } = await setup();
  const deliveries = await Promise.allSettled([
    applySubscriptionEvent(db, event, null),
    applySubscriptionEvent(db, event, null),
  ]);
  expect(deliveries.filter((item) => item.status === "fulfilled")).toHaveLength(1);
  expect(deliveries.find((item) => item.status === "rejected")?.reason).toBeInstanceOf(
    SubscriptionConflictError,
  );
  const before = await stripeSubscriptionVersion(db, "sub");
  await send({ status: "canceled" });
  await expect(applySubscriptionEvent(db, event, before)).rejects.toThrow(
    SubscriptionConflictError,
  );
  expect(await getMember(db, member.id)).toMatchObject({ status: "free", tiers: [] });
  expect(await count()).toBe(2);
});

test("untrusted customer and price links cannot grant or transfer access", async () => {
  const { free, member, paid, second, send } = await setup();
  expect(await stripeMemberId(db, "cus")).toBe(member.id);
  expect(await stripeTierId(db, "prod")).toBe(paid.id);
  expect(await stripeMemberId(db, "unknown")).toBeNull();
  expect(await stripeTierId(db, "unknown")).toBe(paid.id);
  await expect(
    db
      .prepare("INSERT INTO stripe_products(product_id,tier_id) VALUES ('fake',?)")
      .bind(free.id)
      .run(),
  ).rejects.toThrow("Unknown paid tier");
  const other = (await addAdminMember(
    db,
    { name: "Other", email: "other@example.test", tiers: [] },
    "owner",
  ))!;
  for (const patch of [
    { memberId: other.id },
    { tierId: second.id },
    { productId: "unknown", tierId: second.id },
    { productId: "unknown", tierId: null },
    { customerId: "unknown" },
  ])
    await expect(send(patch)).rejects.toThrow();
  expect(await count()).toBe(0);
  await send();
  await db.prepare("INSERT INTO stripe_customers VALUES ('other',?)").bind(other.id).run();
  await expect(
    send({ customerId: "other", memberId: other.id, priceId: "intruder", status: "canceled" }),
  ).rejects.toThrow(SubscriptionConflictError);
  expect(await count()).toBe(1);
  expect(await getMember(db, member.id)).toMatchObject({ status: "paid", tiers: [paid] });
  expect(await getMember(db, other.id)).toEqual(other);
  await expect(send({ productId: "prod2", tierId: second.id })).rejects.toThrow();
  expect(
    await db.prepare("SELECT * FROM stripe_prices WHERE price_id='intruder'").first(),
  ).toBeNull();
  expect(await browseMembers(db, { limit: 1, offset: 0 })).toEqual({ total: 2, members: [other] });
  expect((await browseMembers(db, { limit: 1, offset: 1 })).members[0]).toEqual(
    await getMember(db, member.id),
  );
});

test("a large subscription history cannot displace the active plan or truncate member reads", async () => {
  const { member, paid, send } = await setup();
  await send();
  await db
    .prepare(`INSERT INTO stripe_subscriptions
    (subscription_id, version, customer_id, member_id, price_id, tier_id, product_id, status,
     start_date, current_period_end, cancel_at_period_end, interval, currency, amount)
    SELECT 'sub_' || key, 'version_' || key, customer_id, member_id, price_id, tier_id, product_id,
      'canceled', start_date, current_period_end, 0, interval, currency, amount
    FROM stripe_subscriptions, json_each(?) WHERE subscription_id = 'sub'`)
    .bind(JSON.stringify(Array(101).fill(null)))
    .run();
  const page = await browseMembers(db, { limit: 1, offset: 0 });
  expect(page.total).toBe(1);
  const [reader] = page.members;
  expect(reader).toEqual(await getMemberByUuid(db, member.uuid));
  expect(reader.tiers).toEqual([paid]);
  expect(reader.paidSubscriptions).toHaveLength(102);
  expect(reader.paidSubscriptions[0].subscriptionId).toBe("sub");
  expect(reader.paidSubscriptions[1].subscriptionId).toBe("sub_100");
  await send({ status: "canceled" });
  expect((await getMember(db, member.id))?.paidSubscriptions[0].subscriptionId).toBe("sub_100");
});

test("an inactive subscription unlinks only its own comp product, including on retry after a staff grant", async () => {
  const { member, paid, second, send } = await setup(true);
  for (const status of ["incomplete", "incomplete_expired", "paused", "canceled"] as const) {
    await send({ status });
    const current = (await getMember(db, member.id))!;
    expect(current).toMatchObject({ status: "free", tiers: [], complimentaryTier: null });
    if (status.startsWith("incomplete")) expect(current.paidSubscriptions).toEqual([]);
    await setMemberTiers(db, member.id, [second.id], "owner");
    expect(await send({ status })).toBe(false);
    expect(await getMember(db, member.id)).toMatchObject({ status: "comped", tiers: [second] });
    await setMemberTiers(db, member.id, [paid.id], "owner");
    expect(await send({ status })).toBe(true);
    expect(await getMember(db, member.id)).toMatchObject({ status: "free", tiers: [] });
    await setMemberTiers(db, member.id, [paid.id], "owner");
  }
  expect(await count()).toBe(4);
});

test("a product can change to a previously unseen yearly price and end without reseeding", async () => {
  const { member, send, paid } = await setup();
  await send();
  const yearly = { priceId: "new-yearly", amount: 5000, interval: "year" } as const;
  await send(yearly);
  const active = (await getMember(db, member.id))!;
  expect(active).toMatchObject({ status: "paid", tiers: [paid], paidSubscriptions: [yearly] });
  await send({ ...yearly, status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({
    status: "free",
    tiers: [],
    paidSubscriptions: [
      { ...yearly, status: "canceled", localPriceId: active.paidSubscriptions[0].localPriceId },
    ],
  });
  expect(await changes()).toEqual([
    { tier_id: paid.id, action: "added" },
    { tier_id: paid.id, action: "removed" },
  ]);
});

test("an unknown product withdraws prior access when no active paid default exists, including on cancellation", async () => {
  const { member, paid, second, send } = await setup();
  await send();
  await editTier(db, paid.id, { active: false }, "owner");
  await editTier(db, second.id, { active: false }, "owner");
  expect(await stripeTierId(db, "unknown-product")).toBeNull();
  const unknown = { priceId: "unknown-price", productId: "unknown-product", tierId: null };
  await send(unknown);
  expect(await getMember(db, member.id)).toMatchObject({
    status: "free",
    tiers: [],
    paidSubscriptions: [],
  });
  await send({ ...unknown, status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({
    status: "free",
    tiers: [],
    paidSubscriptions: [],
  });
  expect(await changes()).toEqual([
    { tier_id: paid.id, action: "added" },
    { tier_id: paid.id, action: "removed" },
  ]);
  const restored = await editTier(db, second.id, { active: true }, "owner");
  await expect(send(unknown)).rejects.toThrow();
  await send({ ...unknown, tierId: second.id });
  expect(await getMember(db, member.id)).toMatchObject({ status: "paid", tiers: [restored] });
});

test("a no-op observation defeats an older in-flight product change without recording new effects", async () => {
  const { member, second, send, event } = await setup();
  await send();
  const start = await stripeSubscriptionVersion(db, "sub");
  const previous = await getMember(db, member.id);
  expect(await send()).toBe(false);
  expect(await stripeSubscriptionVersion(db, "sub")).not.toBe(start);
  await expect(
    applySubscriptionEvent(
      db,
      { ...event, priceId: "stale", productId: "prod2", tierId: second.id },
      start,
    ),
  ).rejects.toThrow(SubscriptionConflictError);
  expect(await db.prepare("SELECT * FROM stripe_prices WHERE price_id='stale'").first()).toBeNull();
  expect(await getMember(db, member.id)).toEqual(previous);
  expect(await count()).toBe(1);
});

test("the lowest monthly active paid tier is checked again on write and permanently linked to a newly discovered product", async () => {
  const { member, paid, second, send } = await setup();
  const productId = "discovered";
  const patch = { productId, priceId: "new" };
  const linked = () =>
    db
      .prepare("SELECT tier_id FROM stripe_products WHERE product_id=?")
      .bind(productId)
      .first<string>("tier_id");
  const previous = await stripeTierId(db, productId);
  expect(previous).toBe(paid.id);
  await editTier(db, second.id, { monthly_price: 200 }, "owner");
  await expect(send({ ...patch, tierId: previous })).rejects.toThrow();
  expect(await linked()).toBeNull();
  const tierId = await stripeTierId(db, productId);
  expect(tierId).toBe(second.id);
  await expect(send({ ...patch, tierId, customerId: "unknown" })).rejects.toThrow();
  expect(await linked()).toBeNull();
  expect(await send({ ...patch, tierId })).toBe(true);
  expect(await linked()).toBe(second.id);
  await editTier(db, second.id, { active: false }, "owner");
  expect(await stripeTierId(db, "another")).toBe(paid.id);
  expect(await stripeTierId(db, productId)).toBe(second.id);
  expect(await getMember(db, member.id)).toMatchObject({
    status: "paid",
    tiers: [{ id: second.id }],
  });
  expect(await send({ ...patch, tierId, status: "canceled" })).toBe(true);
  expect(await getMember(db, member.id)).toMatchObject({ status: "free", tiers: [] });
});

test("daily and weekly tiered prices can revoke prior access without a fixed amount", async () => {
  const { member, send } = await setup();
  await send();
  await send({ priceId: "day", amount: null, interval: "day" });
  expect(await getMember(db, member.id)).toMatchObject({
    status: "paid",
    paidSubscriptions: [{ amount: null, interval: "day" }],
  });
  await send({ priceId: "week", amount: null, interval: "week", status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({
    status: "free",
    paidSubscriptions: [{ amount: null, interval: "week" }],
  });
});

test("Stripe complimentary prices grant comped access only while active and preserve unrelated plans", async () => {
  const { member, paid, second, send } = await setup(true);
  const legacy = { priceId: "legacy", nickname: "COMPLIMENTARY", amount: 0 };
  await send(legacy);
  expect(await getMember(db, member.id)).toMatchObject({
    status: "comped",
    tiers: [paid],
    complimentaryTier: null,
    paidSubscriptions: [{ nickname: legacy.nickname, entitled: true }],
  });
  const other = {
    subscriptionId: "second",
    priceId: "other",
    productId: "prod2",
    tierId: second.id,
  };
  await send(other);
  expect(await getMember(db, member.id)).toMatchObject({ status: "paid", tiers: [second, paid] });
  await send({ ...legacy, status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({ status: "paid", tiers: [second] });
  await send({ ...other, status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({ status: "free", tiers: [] });
  await setMemberTiers(db, member.id, [second.id], "owner");
  await send(legacy);
  expect(await getMember(db, member.id)).toMatchObject({
    status: "comped",
    tiers: [second, paid],
    complimentaryTier: second,
  });
  await send({ ...legacy, status: "canceled" });
  expect(await getMember(db, member.id)).toMatchObject({
    status: "comped",
    tiers: [second],
    complimentaryTier: second,
  });
});
