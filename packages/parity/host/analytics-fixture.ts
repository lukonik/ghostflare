import { fixtureBuilder } from "./fixture-builder";

// Ghost packages/testing/test-data/src/factory.ts and builders/analytics.ts.
// These host fixtures only build rows. Context is required by TypeScript.
export type RequiredBuilderInput<Row, Key extends keyof Row> = Required<Pick<Row, Key>> &
  Partial<Omit<Row, Key>>;

function requiredBuilder<Row, Key extends keyof Row>(
  defaults: (input: RequiredBuilderInput<Row, Key>) => Omit<Row, Key>,
) {
  type Input = RequiredBuilderInput<Row, Key>;
  function build(input: Input): Row {
    return { ...defaults(input), ...input } as Row;
  }
  build.many = (inputs: Input[]) => inputs.map(build);
  return build;
}

export type AnalyticsKpi = {
  date: string;
  visits: number;
  pageviews: number;
  bounce_rate: number;
  avg_session_sec: number;
};

export const analyticsKpi = requiredBuilder<AnalyticsKpi, "date">(() => ({
  visits: 0,
  pageviews: 0,
  bounce_rate: 0,
  avg_session_sec: 0,
}));

export const analyticsLocation = requiredBuilder<{ location: string; visits: number }, "location">(
  () => ({ visits: 0 }),
);

type Growth = { free_members: number; paid_members: number; mrr: number };

export const postGrowthStat = requiredBuilder<Growth & { post_id: string }, "post_id">(() => ({
  free_members: 0,
  paid_members: 0,
  mrr: 0,
}));

type TopPost = Growth & {
  post_id: string | null;
  attribution_url: string;
  attribution_type: string | null;
  attribution_id: string | null;
  title: string;
  published_at: string | null;
  post_type: string | null;
  url_exists: boolean;
};

export const topPostStat = requiredBuilder<TopPost, "attribution_url">(() => ({
  post_id: null,
  attribution_type: null,
  attribution_id: null,
  title: "Analytics post",
  free_members: 0,
  paid_members: 0,
  mrr: 0,
  published_at: null,
  post_type: null,
  url_exists: true,
}));

type Subscription = {
  date: string;
  tier: string;
  cadence: string;
  positive_delta: number;
  negative_delta: number;
  signups: number;
  cancellations: number;
  count: number;
};

export const subscriptionStat = requiredBuilder<Subscription, "date" | "tier" | "cadence">(() => ({
  positive_delta: 0,
  negative_delta: 0,
  signups: 0,
  cancellations: 0,
  count: 0,
}));

type Newsletter = {
  post_id: string;
  post_title: string;
  send_date: string;
  sent_to: number;
  total_opens: number;
  open_rate: number;
  total_clicks?: number;
  click_rate?: number;
};

export const newsletterBasicStat = requiredBuilder<Newsletter, "post_id" | "send_date">((input) => {
  const sent = input.sent_to ?? 0;
  const clicks = input.total_clicks ?? 0;
  const includeClicks = input.total_clicks !== undefined || input.click_rate !== undefined;
  return {
    post_title: "Newsletter post",
    sent_to: 0,
    total_opens: 0,
    open_rate: sent ? (input.total_opens ?? 0) / sent : 0,
    ...(includeClicks ? { total_clicks: clicks, click_rate: sent ? clicks / sent : 0 } : {}),
  };
});

type Clicks = { post_id: string; email_count: number; total_clicks: number; click_rate: number };

export const newsletterClickStat = requiredBuilder<Clicks, "post_id">((input) => ({
  total_clicks: 0,
  email_count: 0,
  click_rate: input.email_count ? (input.total_clicks ?? 0) / input.email_count : 0,
}));

type SubscriberValue = { date: string; value: number };
type Subscribers = { total: number; values: SubscriberValue[] };

export const newsletterSubscriberValue = requiredBuilder<SubscriberValue, "date">(() => ({
  value: 0,
}));
export const newsletterSubscriberStat = requiredBuilder<Subscribers, "total">(() => ({
  values: [],
}));

type Audience = {
  opened_count: number | null;
  open_rate: number | null;
  free_members: number;
  paid_members: number;
};

function percentage(total: number | null | undefined, count: number | null | undefined) {
  return total && count != null ? (count / total) * 100 : null;
}

type Post = Audience & {
  id: string;
  recipient_count: number | null;
  member_delta: number;
  visitors: number;
};

export const postStats = requiredBuilder<Post, "id">((input) => ({
  recipient_count: null,
  opened_count: null,
  open_rate: percentage(input.recipient_count, input.opened_count),
  member_delta: (input.free_members ?? 0) + (input.paid_members ?? 0),
  free_members: 0,
  paid_members: 0,
  visitors: 0,
}));

type TopPostViews = Audience & {
  post_id: string;
  published_at: string;
  title: string;
  feature_image: string | null;
  status: string;
  authors: string;
  views: number;
  sent_count: number | null;
  clicked_count: number;
  click_rate: number | null;
  members: number;
};

export const topPostViewsStat = requiredBuilder<TopPostViews, "post_id" | "published_at">(
  (input) => ({
    title: "Analytics post",
    feature_image: null,
    status: "published",
    authors: "Ghost Author",
    views: 0,
    sent_count: null,
    opened_count: null,
    open_rate: percentage(input.sent_count, input.opened_count),
    clicked_count: 0,
    click_rate: percentage(input.sent_count, input.clicked_count ?? 0),
    members: (input.free_members ?? 0) + (input.paid_members ?? 0),
    free_members: 0,
    paid_members: 0,
  }),
);

// Ghost packages/testing/test-data/src/builders/analytics.ts:209–269,324–328,344–349.
export const analyticsActiveVisitors = fixtureBuilder<{ active_visitors: number }>(() => ({
  active_visitors: 0,
}));

export const analyticsSource = requiredBuilder<{ source: string; visits: number }, "source">(
  () => ({ visits: 0 }),
);

export const analyticsDevice = requiredBuilder<{ device: string; visits: number }, "device">(
  () => ({ visits: 0 }),
);

export const analyticsUtmSource = requiredBuilder<
  { utm_source: string; visits: number },
  "utm_source"
>(() => ({ visits: 0 }));

export const analyticsUtmMedium = requiredBuilder<
  { utm_medium: string; visits: number },
  "utm_medium"
>(() => ({ visits: 0 }));

export const analyticsUtmCampaign = requiredBuilder<
  { utm_campaign: string; visits: number },
  "utm_campaign"
>(() => ({ visits: 0 }));

export const analyticsUtmContent = requiredBuilder<
  { utm_content: string; visits: number },
  "utm_content"
>(() => ({ visits: 0 }));

export const analyticsUtmTerm = requiredBuilder<{ utm_term: string; visits: number }, "utm_term">(
  () => ({ visits: 0 }),
);

type GiftLink = { gift_link: string; visits: number | string; views: number | string };
export const analyticsGiftLinkVisits = requiredBuilder<GiftLink, "gift_link">(() => ({
  visits: 0,
  views: 0,
}));

type MemberStatus = {
  date: string;
  paid: number;
  free: number;
  comped: number;
  gift: number;
  paid_subscribed: number;
  paid_canceled: number;
};

export const memberStatusStat = requiredBuilder<MemberStatus, "date">(() => ({
  paid: 0,
  free: 0,
  comped: 0,
  gift: 0,
  paid_subscribed: 0,
  paid_canceled: 0,
}));

type MrrHistory = { date: string; mrr: number; currency: string };
export const mrrHistoryStat = requiredBuilder<MrrHistory, "date">(() => ({
  mrr: 0,
  currency: "usd",
}));

type TopContent = {
  pathname: string;
  visits: number;
  title?: string;
  post_uuid?: string;
  post_id?: string;
  post_type?: string;
  url_exists?: boolean;
};
export const topContentStat = requiredBuilder<TopContent, "pathname">(() => ({
  title: "Analytics post",
  visits: 0,
}));

type Referrer = Growth & { source: string; referrer_url?: string };
export const postReferrerStat = requiredBuilder<Referrer, "source">(() => ({
  free_members: 0,
  paid_members: 0,
  mrr: 0,
}));

// Ghost analytics.ts:404–444. Keep the pipe key correlated with both sides of each builder.
const builders = {
  api_kpis: analyticsKpi,
  api_active_visitors: analyticsActiveVisitors,
  api_top_sources: analyticsSource,
  api_top_locations: analyticsLocation,
  api_top_devices: analyticsDevice,
  api_top_utm_sources: analyticsUtmSource,
  api_top_utm_mediums: analyticsUtmMedium,
  api_top_utm_campaigns: analyticsUtmCampaign,
  api_top_utm_contents: analyticsUtmContent,
  api_top_utm_terms: analyticsUtmTerm,
  api_gift_link_visits: analyticsGiftLinkVisits,
};
type Builders = typeof builders;
export type TinybirdPipeName = keyof Builders;
export type TinybirdPipeInputs = {
  [P in TinybirdPipeName]: NonNullable<Parameters<Builders[P]>[0]>;
};
export type TinybirdPipeRows = {
  [P in TinybirdPipeName]: ReturnType<Builders[P]>;
};

const pipeBuilders: {
  [P in TinybirdPipeName]: (input: TinybirdPipeInputs[P]) => TinybirdPipeRows[P];
} = builders;

export function buildTinybirdPipeRows<P extends TinybirdPipeName>(
  pipe: P,
  inputs: TinybirdPipeInputs[P][],
): TinybirdPipeRows[P][] {
  return inputs.map((input) => pipeBuilders[pipe](input));
}
