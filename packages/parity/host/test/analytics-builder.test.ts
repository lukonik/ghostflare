import { expect, expectTypeOf, it } from "vitest";
import {
  type AnalyticsKpi,
  type RequiredBuilderInput,
  analyticsKpi,
  analyticsLocation,
  newsletterBasicStat,
  newsletterClickStat,
  newsletterSubscriberStat,
  newsletterSubscriberValue,
  postGrowthStat,
  postStats,
  subscriptionStat,
  topPostStat,
  topPostViewsStat,
} from "../analytics-fixture";

// Ghost packages/testing/test-data/test/builders.test.ts:112–234 and boundary cases.
const date = "2026-07-29";
const post = { post_id: "post-id" };
const newsletter = { ...post, send_date: date };
const published = { ...post, published_at: date };

it("requires context for every row and accepts only lists in many", () => {
  expectTypeOf<Parameters<typeof analyticsKpi>[0]>().toEqualTypeOf<
    RequiredBuilderInput<AnalyticsKpi, "date">
  >();
  const buildByCount = () => {
    // @ts-expect-error Each KPI requires its own date, including in bulk.
    analyticsKpi.many(2);
  };
  expectTypeOf(buildByCount).toBeFunction();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsLocation>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof postGrowthStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof topPostStat>[0]>();
  expectTypeOf(post).not.toExtend<Parameters<typeof newsletterBasicStat>[0]>();
  expectTypeOf({ send_date: date }).not.toExtend<Parameters<typeof newsletterBasicStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof newsletterClickStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof newsletterSubscriberValue>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof newsletterSubscriberStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof postStats>[0]>();
  expectTypeOf(post).not.toExtend<Parameters<typeof topPostViewsStat>[0]>();
  expectTypeOf({ published_at: date }).not.toExtend<Parameters<typeof topPostViewsStat>[0]>();
  expectTypeOf({ date, tier: "tier-id" }).not.toExtend<Parameters<typeof subscriptionStat>[0]>();
  expectTypeOf({ date, cadence: "month" }).not.toExtend<Parameters<typeof subscriptionStat>[0]>();
  expectTypeOf({ tier: "tier-id", cadence: "month" }).not.toExtend<
    Parameters<typeof subscriptionStat>[0]
  >();
});

it("preserves KPI order and overrides, defaulting incidental fields", () => {
  const zero = { visits: 0, pageviews: 0, bounce_rate: 0, avg_session_sec: 0 };
  expect(analyticsKpi({ date })).toStrictEqual({ date, ...zero });
  expect(analyticsKpi.many([])).toStrictEqual([]);
  expect(
    analyticsKpi.many([
      { date: "2026-07-28", visits: 100 },
      { date, visits: 150 },
    ]),
  ).toStrictEqual([
    { ...zero, date: "2026-07-28", visits: 100 },
    { ...zero, date, visits: 150 },
  ]);
  expect(analyticsLocation({ location: "GB", visits: 42 })).toStrictEqual({
    location: "GB",
    visits: 42,
  });
  expect(analyticsLocation({ location: "GB" })).toStrictEqual({ location: "GB", visits: 0 });
});

it("keeps post attribution, growth and subscription counts", () => {
  expect(postGrowthStat({ ...post, free_members: 3 })).toStrictEqual({
    ...post,
    free_members: 3,
    paid_members: 0,
    mrr: 0,
  });
  const top = {
    post_id: null,
    attribution_url: "/post/",
    attribution_type: null,
    attribution_id: null,
    title: "Analytics post",
    free_members: 0,
    paid_members: 0,
    mrr: 0,
    published_at: null,
    post_type: null,
    url_exists: true,
  };
  expect(topPostStat({ attribution_url: "/post/" })).toStrictEqual(top);
  const attribution = {
    ...published,
    attribution_url: "/post/",
    attribution_type: "post",
    attribution_id: "post-id",
  };
  expect(topPostStat(attribution)).toStrictEqual({ ...top, ...attribution });
  const plan = { date, tier: "tier-id", cadence: "month" };
  expect(subscriptionStat(plan)).toStrictEqual({
    ...plan,
    positive_delta: 0,
    negative_delta: 0,
    signups: 0,
    cancellations: 0,
    count: 0,
  });
});

it("uses fractions and includes newsletter clicks only when supplied", () => {
  const basic = {
    ...newsletter,
    post_title: "Newsletter post",
    sent_to: 0,
    total_opens: 0,
    open_rate: 0,
  };
  expect(newsletterBasicStat(newsletter)).toStrictEqual(basic);
  const digest = { ...newsletter, post_title: "Weekly digest", sent_to: 1000 };
  expect(newsletterBasicStat(digest)).toStrictEqual({ ...basic, ...digest });
  expect(newsletterBasicStat({ ...digest, total_opens: 400 })).toStrictEqual({
    ...digest,
    total_opens: 400,
    open_rate: 0.4,
  });
  const original = newsletterBasicStat({ ...newsletter, sent_to: 1000, total_clicks: 60 });
  const copy = structuredClone(original);
  if (import.meta.env.MODE === "changed-analytics-rate") {
    copy.click_rate = 6;
  }
  expect(original.click_rate).toBe(0.06);
  expect(copy).toStrictEqual({ ...basic, sent_to: 1000, total_clicks: 60, click_rate: 0.06 });
  expect(
    newsletterBasicStat({ ...newsletter, sent_to: 0, total_opens: 2, total_clicks: 1 }),
  ).toStrictEqual({
    ...basic,
    total_opens: 2,
    total_clicks: 1,
    click_rate: 0,
  });
  expect(newsletterBasicStat({ ...newsletter, click_rate: 0.7, open_rate: 0.8 })).toStrictEqual({
    ...basic,
    total_clicks: 0,
    click_rate: 0.7,
    open_rate: 0.8,
  });
  expect(newsletterBasicStat({ ...newsletter, total_clicks: 0 })).toStrictEqual({
    ...basic,
    total_clicks: 0,
    click_rate: 0,
  });
  expect(newsletterClickStat({ ...post, email_count: 1000, total_clicks: 60 })).toStrictEqual({
    ...post,
    email_count: 1000,
    total_clicks: 60,
    click_rate: 0.06,
  });
  expect(newsletterClickStat(post)).toStrictEqual({
    ...post,
    email_count: 0,
    total_clicks: 0,
    click_rate: 0,
  });
  expect(newsletterClickStat({ ...post, email_count: 0, total_clicks: 2 })).toStrictEqual({
    ...post,
    email_count: 0,
    total_clicks: 2,
    click_rate: 0,
  });
});

it("keeps supplied values by reference and allocates independent default lists", () => {
  const values = newsletterSubscriberValue.many([
    { date: "2026-07-28", value: 10 },
    { date, value: 12 },
  ]);
  const row = newsletterSubscriberStat({ total: 12, values });
  expect(row.values).toBe(values);
  expect(row).toStrictEqual({
    total: 12,
    values: [
      { date: "2026-07-28", value: 10 },
      { date, value: 12 },
    ],
  });
  const [first, second] = newsletterSubscriberStat.many([{ total: 0 }, { total: 0 }]);
  first.values.push(newsletterSubscriberValue({ date }));
  expect(first.values).toStrictEqual([{ date, value: 0 }]);
  expect(second).toStrictEqual({ total: 0, values: [] });
  expect(newsletterSubscriberStat({ total: 0 }).values).toStrictEqual([]);
});

it("computes post percentages and member totals before explicit overrides", () => {
  const empty = {
    id: "post-id",
    recipient_count: null,
    opened_count: null,
    open_rate: null,
    free_members: 0,
    paid_members: 0,
    member_delta: 0,
    visitors: 0,
  };
  expect(postStats({ id: "post-id" })).toStrictEqual(empty);
  const counts = {
    id: "post-id",
    recipient_count: 1000,
    opened_count: 400,
    free_members: 10,
    paid_members: 2,
  };
  expect(postStats(counts)).toStrictEqual({
    ...counts,
    open_rate: 40,
    member_delta: 12,
    visitors: 0,
  });
  const original = postStats({ ...counts, member_delta: 0, open_rate: null });
  const copy = structuredClone(original);
  if (import.meta.env.MODE === "changed-analytics-override") {
    copy.member_delta = 12;
  }
  expect(original.member_delta).toBe(0);
  expect(copy).toStrictEqual({ ...empty, ...counts });
  expect(postStats({ id: "post-id", recipient_count: 0, opened_count: 1 }).open_rate).toBeNull();
  expect(postStats({ id: "post-id", recipient_count: 10 }).open_rate).toBeNull();
  expect(postStats({ id: "post-id", recipient_count: 10, opened_count: 0 }).open_rate).toBe(0);
});

it("distinguishes absent opens from zero opens and defaults clicks to zero", () => {
  const empty = {
    ...published,
    title: "Analytics post",
    feature_image: null,
    status: "published",
    authors: "Ghost Author",
    views: 0,
    sent_count: null,
    opened_count: null,
    open_rate: null,
    clicked_count: 0,
    click_rate: null,
    members: 0,
    free_members: 0,
    paid_members: 0,
  };
  expect(topPostViewsStat(published)).toStrictEqual(empty);
  const counts = {
    ...published,
    sent_count: 1000,
    opened_count: 400,
    clicked_count: 60,
    free_members: 3,
    paid_members: 2,
  };
  expect(topPostViewsStat(counts)).toStrictEqual({
    ...empty,
    ...counts,
    members: 5,
    open_rate: 40,
    click_rate: 6,
  });
  expect(topPostViewsStat({ ...published, sent_count: 0 })).toStrictEqual({
    ...empty,
    sent_count: 0,
  });
  expect(topPostViewsStat({ ...published, sent_count: 10 })).toStrictEqual({
    ...empty,
    sent_count: 10,
    click_rate: 0,
  });
  expect(topPostViewsStat({ ...published, sent_count: 10, opened_count: 0 }).open_rate).toBe(0);
  expect(topPostViewsStat({ ...counts, members: 0, open_rate: null, click_rate: 0 })).toStrictEqual(
    {
      ...empty,
      ...counts,
      click_rate: 0,
    },
  );
});
