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
