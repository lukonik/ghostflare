import { expect, expectTypeOf, it } from "vitest";
import {
  type TinybirdPipeName,
  type TinybirdPipeInputs,
  type TinybirdPipeRows,
  analyticsKpi,
  analyticsLocation,
  analyticsActiveVisitors,
  analyticsSource,
  analyticsDevice,
  analyticsUtmSource,
  analyticsUtmMedium,
  analyticsUtmCampaign,
  analyticsUtmContent,
  analyticsUtmTerm,
  analyticsGiftLinkVisits,
  memberStatusStat,
  mrrHistoryStat,
  topContentStat,
  postReferrerStat,
  buildTinybirdPipeRows,
} from "../analytics-fixture";

it("requires per-row context and keeps pipe inputs and results specific to each key", () => {
  const invalid = () => {
    // @ts-expect-error Only known pipe names are supported.
    buildTinybirdPipeRows("api_missing", []);
    // @ts-expect-error A device is not a source.
    buildTinybirdPipeRows("api_top_sources", [{ device: "mobile" }]);
    // @ts-expect-error A source alone cannot replace a UTM source.
    buildTinybirdPipeRows("api_top_utm_sources", [{ source: "search" }]);
    // @ts-expect-error The visitor count must be numeric.
    buildTinybirdPipeRows("api_active_visitors", [{ active_visitors: "4" }]);
    // @ts-expect-error Every analyticsSource row requires its own context.
    analyticsSource.many(2);
    // @ts-expect-error Every analyticsDevice row requires its own context.
    analyticsDevice.many(2);
    // @ts-expect-error Every analyticsUtmSource row requires its own context.
    analyticsUtmSource.many(2);
    // @ts-expect-error Every analyticsUtmMedium row requires its own context.
    analyticsUtmMedium.many(2);
    // @ts-expect-error Every analyticsUtmCampaign row requires its own context.
    analyticsUtmCampaign.many(2);
    // @ts-expect-error Every analyticsUtmContent row requires its own context.
    analyticsUtmContent.many(2);
    // @ts-expect-error Every analyticsUtmTerm row requires its own context.
    analyticsUtmTerm.many(2);
    // @ts-expect-error Every analyticsGiftLinkVisits row requires its own context.
    analyticsGiftLinkVisits.many(2);
    // @ts-expect-error Every memberStatusStat row requires its own context.
    memberStatusStat.many(2);
    // @ts-expect-error Every mrrHistoryStat row requires its own context.
    mrrHistoryStat.many(2);
    // @ts-expect-error Every topContentStat row requires its own context.
    topContentStat.many(2);
    // @ts-expect-error Every postReferrerStat row requires its own context.
    postReferrerStat.many(2);
  };
  expectTypeOf(invalid).toBeFunction();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsSource>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsDevice>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsUtmSource>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsUtmMedium>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsUtmCampaign>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsUtmContent>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsUtmTerm>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof analyticsGiftLinkVisits>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof memberStatusStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof mrrHistoryStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof topContentStat>[0]>();
  expectTypeOf({}).not.toExtend<Parameters<typeof postReferrerStat>[0]>();

  expectTypeOf(buildTinybirdPipeRows("api_active_visitors", [{}])).toEqualTypeOf<
    { active_visitors: number }[]
  >();
  expectTypeOf(buildTinybirdPipeRows("api_top_locations", [])).toEqualTypeOf<
    { location: string; visits: number }[]
  >();
  expectTypeOf(buildTinybirdPipeRows("api_gift_link_visits", [])).toEqualTypeOf<
    { gift_link: string; visits: string | number; views: string | number }[]
  >();
});

const date = "2026-07-29";
const next = "2026-07-30";

// Ghost clients/admin/test-utils/acceptance/tinybird.ts:83–103 dispatches these rows.
function checkPipe<P extends TinybirdPipeName>(
  pipe: P,
  builder: { many: (list: TinybirdPipeInputs[P][]) => TinybirdPipeRows[P][] },
  inputs: TinybirdPipeInputs[P][],
  expected: TinybirdPipeRows[P][],
) {
  const before = structuredClone(inputs);
  expect(builder.many([])).toStrictEqual([]);
  expect(buildTinybirdPipeRows(pipe, [])).toStrictEqual([]);
  const direct = builder.many(inputs);
  const rows = buildTinybirdPipeRows(pipe, inputs);
  expect(direct).toStrictEqual(expected);
  expect(rows).toStrictEqual(expected);
  expect(inputs).toStrictEqual(before);
  rows.reverse();
  Object.assign(rows[0]!, { changed: true });
  expect(direct).toStrictEqual(expected);
  expect(inputs).toStrictEqual(before);
  expect(buildTinybirdPipeRows(pipe, inputs)).toStrictEqual(expected);
}

it("builds active visitors without context and indexes count overrides from zero", () => {
  expect(analyticsActiveVisitors()).toStrictEqual({ active_visitors: 0 });
  expect(analyticsActiveVisitors.many(0)).toStrictEqual([]);
  const pair = analyticsActiveVisitors.many(2);
  pair[0]!.active_visitors = 3;
  expect(pair).toStrictEqual([{ active_visitors: 3 }, { active_visitors: 0 }]);
  expect(
    analyticsActiveVisitors.many(2, (index) => ({ active_visitors: index + 4 })),
  ).toStrictEqual([{ active_visitors: 4 }, { active_visitors: 5 }]);
  checkPipe(
    "api_active_visitors",
    analyticsActiveVisitors,
    [{}, { active_visitors: 6 }],
    [{ active_visitors: 0 }, { active_visitors: 6 }],
  );
});

it("dispatches ordered KPI, source, location, device and campaign dimensions", () => {
  checkPipe(
    "api_kpis",
    analyticsKpi,
    [{ date }, { date: next, visits: 2 }],
    [
      { date, visits: 0, pageviews: 0, bounce_rate: 0, avg_session_sec: 0 },
      { date: next, visits: 2, pageviews: 0, bounce_rate: 0, avg_session_sec: 0 },
    ],
  );
  checkPipe(
    "api_top_sources",
    analyticsSource,
    [{ source: "z" }, { source: "a", visits: 3 }],
    [
      { source: "z", visits: 0 },
      { source: "a", visits: 3 },
    ],
  );
  checkPipe(
    "api_top_locations",
    analyticsLocation,
    [{ location: "z" }, { location: "a", visits: 4 }],
    [
      { location: "z", visits: 0 },
      { location: "a", visits: 4 },
    ],
  );
  checkPipe(
    "api_top_devices",
    analyticsDevice,
    [{ device: "z" }, { device: "a", visits: 5 }],
    [
      { device: "z", visits: 0 },
      { device: "a", visits: 5 },
    ],
  );
  checkPipe(
    "api_top_utm_sources",
    analyticsUtmSource,
    [{ utm_source: "z" }, { utm_source: "a", visits: 6 }],
    [
      { utm_source: "z", visits: 0 },
      { utm_source: "a", visits: 6 },
    ],
  );
  checkPipe(
    "api_top_utm_mediums",
    analyticsUtmMedium,
    [{ utm_medium: "z" }, { utm_medium: "a", visits: 7 }],
    [
      { utm_medium: "z", visits: 0 },
      { utm_medium: "a", visits: 7 },
    ],
  );
  checkPipe(
    "api_top_utm_campaigns",
    analyticsUtmCampaign,
    [{ utm_campaign: "z" }, { utm_campaign: "a", visits: 8 }],
    [
      { utm_campaign: "z", visits: 0 },
      { utm_campaign: "a", visits: 8 },
    ],
  );
  checkPipe(
    "api_top_utm_contents",
    analyticsUtmContent,
    [{ utm_content: "z" }, { utm_content: "a", visits: 9 }],
    [
      { utm_content: "z", visits: 0 },
      { utm_content: "a", visits: 9 },
    ],
  );
  checkPipe(
    "api_top_utm_terms",
    analyticsUtmTerm,
    [{ utm_term: "z" }, { utm_term: "a", visits: 10 }],
    [
      { utm_term: "z", visits: 0 },
      { utm_term: "a", visits: 10 },
    ],
  );
});

it("preserves gift visits and views as supplied, including numeric strings", () => {
  const inputs = [
    { gift_link: "b" },
    { gift_link: "a", visits: "07", views: "12" },
    { gift_link: "c", visits: 2, views: 4 },
  ];
  const expected = [
    { gift_link: "b", visits: 0, views: 0 },
    { gift_link: "a", visits: "07", views: "12" },
    { gift_link: "c", visits: 2, views: 4 },
  ];
  checkPipe("api_gift_link_visits", analyticsGiftLinkVisits, inputs, expected);
  const rows = structuredClone(buildTinybirdPipeRows("api_gift_link_visits", inputs));
  if (import.meta.env.MODE === "changed-gift-visits") {
    rows[1]!.visits = Number(rows[1]!.visits);
  }
  expect(rows).toStrictEqual(expected);
});

// Ghost clients/admin/test-utils/acceptance/stats.ts:93,102,122,153 serves these lists.
function checkStats<Input, Row extends object>(
  builder: { (input: Input): Row; many: (list: Input[]) => Row[] },
  inputs: Input[],
  expected: Row[],
) {
  const before = structuredClone(inputs);
  expect(builder.many([])).toStrictEqual([]);
  const singles = inputs.map((input) => builder(input));
  const rows = builder.many(inputs);
  expect(singles).toStrictEqual(expected);
  expect(rows).toStrictEqual(expected);
  expect(inputs).toStrictEqual(before);
  Object.assign(rows[0]!, { changed: true });
  expect(rows[1]).toStrictEqual(expected[1]);
  expect(singles).toStrictEqual(expected);
  expect(inputs).toStrictEqual(before);
  expect(builder.many(inputs)).toStrictEqual(expected);
}

it("builds dated member counts and MRR with lowercase default currency", () => {
  checkStats(
    memberStatusStat,
    [
      { date },
      { date: next, paid: 2, free: 3, comped: 4, gift: 5, paid_subscribed: 6, paid_canceled: 7 },
    ],
    [
      { date, paid: 0, free: 0, comped: 0, gift: 0, paid_subscribed: 0, paid_canceled: 0 },
      { date: next, paid: 2, free: 3, comped: 4, gift: 5, paid_subscribed: 6, paid_canceled: 7 },
    ],
  );
  const inputs = [{ date }, { date: next, mrr: 32, currency: "eur" }];
  const expected = [
    { date, mrr: 0, currency: "usd" },
    { date: next, mrr: 32, currency: "eur" },
  ];
  checkStats(mrrHistoryStat, inputs, expected);
  const rows = structuredClone(mrrHistoryStat.many(inputs));
  if (import.meta.env.MODE === "changed-mrr-currency") {
    rows[0]!.currency = rows[0]!.currency.toUpperCase();
  }
  expect(rows).toStrictEqual(expected);
});

it("omits optional content and referrer fields until supplied", () => {
  const content = {
    pathname: "/a/",
    visits: 8,
    title: "A",
    post_uuid: "uuid",
    post_id: "id",
    post_type: "post",
    url_exists: false,
  };
  checkStats(
    topContentStat,
    [{ pathname: "/b/" }, { ...content }],
    [{ pathname: "/b/", title: "Analytics post", visits: 0 }, content],
  );
  const referrer = {
    source: "A",
    referrer_url: "https://example.test/",
    free_members: 1,
    paid_members: 2,
    mrr: 3,
  };
  checkStats(
    postReferrerStat,
    [{ source: "B" }, { ...referrer }],
    [{ source: "B", free_members: 0, paid_members: 0, mrr: 0 }, referrer],
  );
});
