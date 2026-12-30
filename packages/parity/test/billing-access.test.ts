import { createHmac, randomBytes } from "node:crypto";
import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkBillingViews } from "../billing-views";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication } from "../member-helpers";
import { stripeEventPath } from "../stripe-provider";

const changed = import.meta.env.MODE === "changed";
const email = "billing-reader@example.test";
const customerId = "cus_billingreader";
const subscriptionId = "sub_billingreader";
const webhookSecret = "whsec_" + randomBytes(24).toString("hex");
const tiers = [
  { name: "Harbor Pass", productId: "prod_harbor", priceId: "price_harbor", amount: 800 },
  { name: "Channel Pass", productId: "prod_channel", priceId: "price_channel", amount: 1200 },
];
const articles = [
  { title: "Paid ferry dispatch", slug: "paid-ferry-dispatch", visibility: "paid" },
  { title: "Harbor ferry dispatch", slug: "harbor-ferry-dispatch", visibility: "tiers" },
] as const;
const preview = "The ferry dispatch starts here.";
const protectedText = "The Lantern Ledger lists the evening ferry route.";
type SubscriptionEvent = "created" | "updated" | "deleted";
type FixtureTier = (typeof tiers)[number] & { tierId: string };

async function json(response: APIResponse, expected: number, label: string) {
  expect(response.status(), label).toBe(expected);
  expect(response.headers()["content-type"], label).toMatch(/application\/json/i);
  return response.json();
}

async function publish(staff: Page, harbor: FixtureTier) {
  const { root } = JSON.parse(content(preview).lexical);
  root.children.push(
    { type: "paywall", version: 1 },
    ...JSON.parse(content(protectedText).lexical).root.children,
  );
  for (const { title, slug, visibility } of articles) {
    const [draft] = (
      await json(
        await staff.request.post(admin + "pages/", {
          data: { pages: [{ title, slug, lexical: JSON.stringify({ root }) }] },
        }),
        201,
        "Save the ferry dispatch",
      )
    ).pages;
    const [published] = (
      await json(
        await staff.request.put(admin + "pages/" + draft.id + "/?formats=html,lexical", {
          data: {
            pages: [
              {
                updated_at: draft.updated_at,
                status: "published",
                visibility,
                ...(visibility === "tiers" ? { tiers: [{ id: harbor.tierId }] } : {}),
              },
            ],
          },
        }),
        200,
        "Publish the ferry dispatch to its audience",
      )
    ).pages;
    expect(published).toMatchObject({
      slug,
      status: "published",
      visibility,
      html: `<p>${preview}</p><!--members-only--><p>${protectedText}</p>`,
    });
  }
}

function event(type: SubscriptionEvent, object: object) {
  return JSON.stringify({
    id: "evt_" + randomBytes(12).toString("hex"),
    object: "event",
    api_version: "2020-08-27",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    type: "customer.subscription." + type,
    data: { object },
  });
}

async function deliver(
  origin: string,
  body: string,
  signature: "valid" | "wrong" | "missing" | "expired" | "rotated" | "modified" = "valid",
) {
  const timestamp = Math.floor(Date.now() / 1000) - (signature === "expired" ? 600 : 0);
  const digest = createHmac("sha256", signature === "wrong" ? "another-test-secret" : webhookSecret)
    .update(timestamp + "." + body)
    .digest("hex");
  const response = await fetch(origin + stripeEventPath, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(signature === "missing"
        ? {}
        : {
            "stripe-signature": `t=${timestamp},${signature === "rotated" ? "v1=" + "0".repeat(64) + "," : ""}v1=${digest}`,
          }),
    },
    body: signature === "modified" ? body + " " : body,
    redirect: "manual",
  });
  expect(response.status, "Stripe webhook response for " + signature + " signature").toBe(
    signature === "missing" ? 400 : signature === "valid" || signature === "rotated" ? 200 : 401,
  );
  expect(await response.text()).toBe("");
}

async function assertPages(
  page: Page,
  paid: boolean,
  selected: boolean,
  step: string,
  viewer: "subscriber" | "anonymous",
) {
  for (const article of articles) {
    const response = await page.request.get("/" + article.slug + "/");
    expect(response.status(), step + " " + article.slug).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/text\/html/i);
    const html = await response.text();
    expect(html).toContain(preview);
    const allowed = article.visibility === "paid" ? paid : selected;
    const altered =
      viewer === "subscriber" &&
      ((changed && step === "ended" && article.visibility === "paid") ||
        (import.meta.env.MODE === "changed-activation" &&
          step === "Channel active" &&
          article.visibility === "tiers") ||
        (import.meta.env.MODE === "changed-replay" &&
          step === "stale active" &&
          article.visibility === "paid"));
    const raw = altered ? html + protectedText : html;
    expect(raw.includes("The Lantern Ledger"), `${step} ${viewer} ${article.slug} access`).toBe(
      allowed,
    );
  }
}

async function billing(otherProduct: boolean) {
  await withMemberPublication(
    async ({ page: staff, password, origin, stripe, mailUrl, openViewer }) => {
      assert(stripe, "Expected an isolated Stripe fixture");
      const providerOrigin = stripe.origin;
      expect(
        (
          await staff.request.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);

      const plans: FixtureTier[] = [];
      for (const tier of tiers) {
        const [saved] = (
          await json(
            await staff.request.post(admin + "tiers/", {
              data: {
                tiers: [
                  {
                    name: tier.name,
                    currency: "usd",
                    monthly_price: tier.amount,
                    yearly_price: tier.amount * 10,
                  },
                ],
              },
            }),
            201,
            "Create a paid tier",
          )
        ).tiers;
        assert(saved.id);
        plans.push({ ...tier, tierId: saved.id });
      }
      const [harbor, channel] = plans;
      const directory = await json(
        await staff.request.get(admin + "tiers/?filter=type:paid%2Bactive:true&limit=all"),
        200,
        "Find the default paid tier",
      );
      const [firstTier] = directory.tiers.sort(
        (a: { monthly_price: number }, b: { monthly_price: number }) =>
          a.monthly_price - b.monthly_price,
      );
      const fallback = {
        name: firstTier.name,
        tierId: firstTier.id,
        productId: "prod_new",
        priceId: "price_weekly",
        amount: 200,
      };
      await publish(staff, harbor);
      const [member] = (
        await json(
          await staff.request.post(admin + "members/", {
            data: { members: [{ email, newsletters: [] }] },
          }),
          201,
          "Create a free reader",
        )
      ).members;
      await stripe.link({
        customerId,
        memberId: member.id,
        // Ghost expects a provisioned Stripe product for each local tier.
        // Keep prod_new unlinked so the webhook discovers it on retrieval.
        prices: [...plans, { tierId: firstTier.id, productId: "prod_default" }],
      });
      const subscriber = await openViewer();
      await subscriber.goto("/");
      await requestLink(subscriber, "signin", email);
      await followLink(subscriber, mailUrl, "signin", 1, email);
      const anonymous = await openViewer();

      const when = Math.floor(Date.now() / 1000);
      const period = 30 * 86_400;
      const firstEnd = when + period;
      const renewedEnd = firstEnd + period;
      const snapshot = (
        tier: FixtureTier,
        status: "active" | "incomplete" | "canceled",
        end: number,
        ending = false,
      ) => ({
        id: subscriptionId,
        object: "subscription",
        customer: customerId,
        status,
        start_date: when,
        current_period_end: end,
        cancel_at_period_end: ending,
        canceled_at: status === "canceled" || ending ? when : null,
        metadata: {},
        items: {
          data: [
            {
              id: "si_billingreader",
              price: {
                id: tier.priceId,
                product: tier.productId,
                active: true,
                nickname: "Monthly",
                currency: "usd",
                recurring: { interval: "month" },
                unit_amount: tier.amount,
                type: "recurring",
              },
            },
          ],
        },
      });
      async function updateProvider(subscription: ReturnType<typeof snapshot>) {
        const response = await fetch(providerOrigin + "/v1/subscriptions/" + subscriptionId, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(subscription),
        });
        expect(response.status).toBe(204);
      }

      async function check(
        step: string,
        tier?: FixtureTier,
        subscription?: ReturnType<typeof snapshot>,
      ) {
        const read = await json(
          await subscriber.request.get("/members/api/member/"),
          200,
          step + " member account",
        );
        const {
          members: [adminRead],
        } = await json(
          await staff.request.get(admin + "members/" + member.id + "/?include=tiers"),
          200,
          step + " Admin member",
        );
        const status = !tier
          ? "free"
          : !subscription || subscription.items.data[0].price.nickname === "Complimentary"
            ? "comped"
            : "paid";
        expect(read, step + " member identity").toMatchObject({
          email,
          uuid: member.uuid,
          status,
          paid: !!tier,
        });
        expect(adminRead, step + " Admin identity").toMatchObject({
          id: member.id,
          email,
          status,
        });
        const granted = adminRead.tiers.map(({ id }: { id: string }) => id);
        const observed = [...granted];
        if (import.meta.env.MODE === "changed-grant" && step === "Channel incomplete")
          observed.pop();
        expect(observed, step + " Admin tiers").toEqual(tier ? [tier.tierId] : []);
        if (subscription) {
          const { price } = subscription.items.data[0];
          expect(adminRead.current_subscription, step + " resolved subscription").toMatchObject({
            id: subscriptionId,
            status: subscription.status,
            cancel_at_period_end: subscription.cancel_at_period_end,
          });
          const expectedPlan = {
            id: price.id,
            nickname: price.nickname,
            amount: price.unit_amount,
            interval: price.recurring.interval,
            currency: "USD",
          };
          for (const copy of [read, adminRead]) {
            expect(copy.subscriptions, step + " subscription count").toHaveLength(1);
            const [saved] = copy.subscriptions;
            expect(saved, step + " subscription").toMatchObject({
              id: subscriptionId,
              status: subscription.status,
              cancel_at_period_end: subscription.cancel_at_period_end,
              customer: { id: customerId },
              plan: expectedPlan,
              price: { ...expectedPlan, type: "recurring" },
            });
            const linked = [...plans, fallback].find((plan) => plan.productId === price.product)!;
            const relation = copy === read ? saved.price.product : saved.price.tier;
            expect(relation).toMatchObject({ id: price.product, name: linked.name });
            expect(copy === read ? relation.product_id : relation.tier_id).toBe(linked.tierId);
            expect(saved.next_payment).toEqual(
              tier
                ? {
                    amount: price.unit_amount,
                    original_amount: price.unit_amount,
                    interval: price.recurring.interval,
                    currency: "USD",
                    discount: null,
                  }
                : null,
            );
            if (tier)
              expect(saved.tier, step + " subscription tier").toMatchObject({
                id: tier.tierId,
                name: tier.name,
              });
            else expect(saved.tier, step + " former subscription tier").toBeUndefined();
            expect(new Date(saved.current_period_end).getTime(), step + " period end").toBe(
              subscription.current_period_end * 1000,
            );
          }
        } else if (tier) {
          expect(adminRead.current_subscription, step + " no external payment").toBeNull();
          const plan = {
            id: "",
            nickname: "Complimentary",
            interval: "year",
            currency: "USD",
            amount: 0,
          };
          for (const copy of [read, adminRead]) {
            expect(copy.subscriptions, step + " retained grant").toHaveLength(1);
            const [saved] = copy.subscriptions;
            expect(saved).toMatchObject({
              id: "",
              status: "active",
              customer: { id: "" },
              plan,
              price: { ...plan, type: "recurring" },
              cancel_at_period_end: false,
              current_period_end: null,
              tier: { id: tier.tierId, name: tier.name },
            });
            expect(copy === read ? saved.price.product.product_id : saved.price.tier.tier_id).toBe(
              tier.tierId,
            );
          }
        } else {
          expect(adminRead.current_subscription).toBeNull();
          expect(read.subscriptions, step + " account subscription count").toEqual([]);
          expect(adminRead.subscriptions, step + " Admin subscription count").toEqual([]);
        }
        await assertPages(anonymous, false, false, step, "anonymous");
        await assertPages(subscriber, !!tier, tier?.tierId === harbor.tierId, step, "subscriber");
        await assertPages(anonymous, false, false, step, "anonymous");
      }

      await check("before billing");
      if (otherProduct) {
        const granted = await json(
          await staff.request.put(admin + "members/" + member.id + "/", {
            data: { members: [{ tiers: [{ id: harbor.tierId }] }] },
          }),
          200,
          "Grant Harbor before any Channel subscription",
        );
        expect(granted.members[0].status).toBe("comped");
        await check("Harbor grant", harbor);
        const pending = snapshot(channel, "incomplete", firstEnd);
        const live = snapshot(channel, "active", firstEnd);
        const ended = snapshot(channel, "canceled", firstEnd);
        const created = event("created", pending);
        const activated = event("updated", live);
        const deleted = event("deleted", ended);
        // Stale retries reuse the signed event body. Only a real transition rewrites the local fake.
        async function observe(step: string, body: string, current: ReturnType<typeof snapshot>) {
          await deliver(origin, body);
          const raw = await fetch(providerOrigin + "/v1/subscriptions/" + subscriptionId, {
            redirect: "manual",
          });
          expect(raw.status, step + " local provider").toBe(200);
          expect(await raw.json(), step + " current Channel snapshot").toEqual(current);
          if (current.status === "incomplete") await check(step, harbor);
          else await check(step, current.status === "active" ? channel : undefined, current);
        }
        await updateProvider(pending);
        await observe("Channel incomplete", created, pending);
        await observe("Channel incomplete retry", created, pending);
        await updateProvider(live);
        await observe("Channel active", activated, live);
        await observe("stale incomplete", created, live);
        await updateProvider(ended);
        await observe("Channel canceled", deleted, ended);
        await observe("stale active", activated, ended);
        return;
      }
      const active = snapshot(harbor, "active", firstEnd);
      const incomplete = snapshot(harbor, "incomplete", firstEnd);
      const delayedActivation = event("updated", active);
      await updateProvider(active);
      const activation = event("updated", active);
      await deliver(origin, activation, "missing");
      await deliver(origin, activation, "wrong");
      await deliver(origin, activation, "modified");
      await deliver(origin, activation, "expired");
      await deliver(origin, event("updated", { ...active, customer: "cus_unlinked" }));
      await deliver(
        origin,
        event("updated", {
          ...active,
          items: { data: [...active.items.data, ...active.items.data] },
        }),
      );
      await check("after rejected deliveries");

      const granted = await json(
        await staff.request.put(admin + "members/" + member.id + "/", {
          data: { members: [{ tiers: [{ id: harbor.tierId }] }] },
        }),
        200,
        "Grant the same tier before the incomplete event",
      );
      expect(granted.members[0].status).toBe("comped");
      await assertPages(subscriber, true, true, "before incomplete", "subscriber");
      await updateProvider(incomplete);
      await deliver(origin, event("created", incomplete));
      await check("incomplete");
      await updateProvider(active);
      await deliver(origin, activation, "rotated");
      await check("activated", harbor, active);
      await deliver(origin, activation);
      await check("activation retried", harbor, active);
      await checkBillingViews(staff, subscriber, member.id, "active");

      const renewed = snapshot(harbor, "active", renewedEnd);
      await updateProvider(renewed);
      const renewal = event("updated", renewed);
      await deliver(origin, renewal);
      await deliver(origin, renewal);
      await check("renewed", harbor, renewed);
      await deliver(origin, delayedActivation);
      await check("late event after renewal", harbor, renewed);

      // Ghost links a new provider product to the first active paid tier.
      // A previously unlinked customer was ignored above.
      const weekly = snapshot(fallback, "active", renewedEnd);
      weekly.items.data[0].price.recurring.interval = "week";
      weekly.items.data[0].price.nickname = "Weekly";
      await updateProvider(weekly);
      await deliver(origin, event("updated", weekly));
      await check("new product uses default tier", fallback, weekly);
      const legacy = snapshot(harbor, "active", renewedEnd);
      Object.assign(legacy.items.data[0].price, {
        id: "price_comp",
        nickname: "Complimentary",
        unit_amount: 0,
      });
      await updateProvider(legacy);
      await deliver(origin, event("updated", legacy));
      await check("Stripe complimentary price", harbor, legacy);

      const changedTier = snapshot(channel, "active", renewedEnd);
      const delayedChange = event("updated", changedTier);
      await updateProvider(changedTier);
      await deliver(origin, event("updated", changedTier));
      await check("changed tier", channel, changedTier);

      const scheduled = snapshot(channel, "active", renewedEnd, true);
      await updateProvider(scheduled);
      const ending = event("updated", scheduled);
      await deliver(origin, ending);
      await deliver(origin, ending);
      await check("ending at period end", channel, scheduled);
      await checkBillingViews(staff, subscriber, member.id, "canceling");

      // Moving to a new price of a known product must not require a new
      // customer or product association, including at cancellation.
      const annual = snapshot(channel, "active", renewedEnd + 365 * 86_400);
      const newPrice = annual.items.data[0].price;
      newPrice.id = "price_channelannual";
      newPrice.recurring.interval = "year";
      newPrice.nickname = "Yearly";
      newPrice.unit_amount = channel.amount * 10;
      await updateProvider(annual);
      await deliver(origin, event("updated", annual));
      await check("continued on annual price", channel, annual);
      const canceled = { ...annual, status: "canceled" as const, canceled_at: when };
      await updateProvider(canceled);
      const cancellation = event("deleted", canceled);
      await deliver(origin, cancellation);
      await check("ended", undefined, canceled);
      await deliver(origin, cancellation);
      await deliver(origin, delayedChange);
      await check("ended after retries", undefined, canceled);
      await checkBillingViews(staff, subscriber, member.id, "ended");
    },
    { stripeSecret: webhookSecret, port: 28621 },
  );
}

test("Signed Stripe subscription changes update account and Source access in the existing session", async () => {
  await billing(false);
});

test("A Harbor grant survives an unrelated incomplete Channel subscription until activation", async () => {
  await billing(true);
});
