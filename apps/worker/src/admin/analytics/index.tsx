import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { CalendarDays, ChevronDown, ChevronRight, FileText, Globe, Mails, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { analyticsUuid } from "../../analytics/identity";
import { AdminError, getAdmin } from "../api";
import { editorUrl, type Post } from "../editor/content";
import { useWebAnalytics, webTraffic, type TopContent, type TopPost, type WebMetric } from "./api";
import { formatCount, sumMetric, TrafficChart } from "./chart";
import { newsletterPolling, postAnalyticsUrl, useReportNewsletters } from "./newsletter-api";
import { PostNewsletterReport } from "./newsletter-post";
import { PublicationNewsletters } from "./newsletters";
import { RepublicationDialog } from "./republication-dialog";
import { metrics, TrafficMetricMenu, type TrafficMetric } from "./traffic-metric-menu";

const ranges = [
  { value: "1", label: "Today", period: "today" },
  { value: "7", label: "Last 7 days", period: "in the last 7 days" },
  { value: "30", label: "Last 30 days", period: "in the last 30 days" },
  { value: "90", label: "Last 90 days", period: "in the last 90 days" },
  { value: "-1", label: "Year to date", period: "year to date" },
  { value: "365", label: "Last 12 months", period: "in the last 12 months" },
  { value: "1000", label: "All time", period: "(all time)" },
] as const;

const contentKinds = [
  { value: "all", label: "Posts & pages", title: "Top content", description: "posts or pages" },
  { value: "post", label: "Posts", title: "Top posts", description: "posts" },
  { value: "page", label: "Pages", title: "Top pages", description: "pages" },
] as const;

const card = "rounded-xl border border-black/[.09] bg-white";
const control =
  "inline-flex min-h-9 items-center gap-2 rounded-md border border-black/10 px-3 text-sm font-medium hover:bg-gray-50";
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Etc/UTC";
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const country = new Intl.DisplayNames(undefined, { type: "region", fallback: "code" });

function queryDates(range: string, publishedAt?: string | null) {
  const today = calendar.format(new Date());
  const from = new Date(`${today}T00:00:00Z`);
  if (range === "-1") from.setUTCMonth(0, 1);
  else from.setUTCDate(from.getUTCDate() - Number(range) + 1);
  let start = from.toISOString().slice(0, 10);
  if (publishedAt && Number.isFinite(Date.parse(publishedAt))) {
    const published = calendar.format(new Date(publishedAt));
    if (published > start) start = published > today ? today : published;
  }
  return new URLSearchParams({ date_from: start, date_to: today, timezone });
}

function DateRange({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Select value={value} items={[...ranges]} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger aria-label="Date range" className={control}>
        <CalendarDays size={15} strokeWidth={1.5} aria-hidden />
        <SelectValue />
        <ChevronDown size={13} aria-hidden />
      </SelectTrigger>
      <SelectContent className="z-50 min-w-40 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
        <div className="px-2 py-1 text-xs font-medium text-gray-500">Period</div>
        {ranges.map(({ value, label }) => (
          <SelectItem
            key={value}
            value={value}
            label={label}
            className="cursor-pointer rounded p-2 text-sm data-highlighted:bg-gray-100 data-selected:font-semibold"
          >
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function EmptyVisitors({ period, detail = false }: { period: string; detail?: boolean }) {
  const Icon = detail ? Globe : FileText;
  return (
    <div className="grid min-h-48 content-center justify-items-center gap-2 px-4 py-12 text-center">
      <Icon size={26} strokeWidth={1.5} className="text-[#69717a]" aria-hidden />
      <p className="text-sm font-medium">No visitors {period}</p>
      {detail && <p className="text-sm text-[#69717a]">Try adjusting filters to see more data.</p>}
    </div>
  );
}

function WebGraph({ rows, today, post }: { rows: WebMetric[]; today: boolean; post: boolean }) {
  const [metric, setMetric] = useState<TrafficMetric>("visits");
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const compact = window.matchMedia("(width < 640px)");
    const update = () => setPhone(compact.matches);
    update();
    compact.addEventListener("change", update);
    return () => compact.removeEventListener("change", update);
  }, []);

  if (phone && !post) {
    return (
      <div data-testid="web-graph" className={card}>
        <TrafficMetricMenu rows={rows} value={metric} onChange={setMetric} />
        <TrafficChart rows={rows} metric={metric} today={today} />
      </div>
    );
  }

  return (
    <Tabs
      value={metric}
      onValueChange={(value) => {
        if (value) setMetric(value);
      }}
      data-testid="web-graph"
      className={card}
    >
      <TabsList
        aria-label="Web traffic metrics"
        className="grid grid-cols-2 border-b border-black/[.09]"
      >
        {metrics.map(({ value, label, color, testId }) => (
          <TabsTab
            key={value}
            value={value}
            aria-label={label}
            data-testid={post ? testId : undefined}
            className="grid justify-items-start gap-2 border-b-2 border-transparent px-4 py-4 text-left text-[#78818b] first:rounded-tl-xl last:rounded-tr-xl last:border-l last:border-l-black/[.09] hover:bg-gray-50 data-selected:border-b-black data-selected:text-[#15171a] sm:px-6 sm:py-5"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <span className={`size-2 rounded-full ${color}`} />
              {label}
            </span>
            <strong className="text-xl leading-none font-semibold tracking-tight">
              {formatCount(sumMetric(rows, value))}
            </strong>
          </TabsTab>
        ))}
      </TabsList>
      {metrics.map(({ value }) => (
        <TabsPanel key={value} value={value}>
          <TrafficChart rows={rows} metric={value} today={today} />
        </TabsPanel>
      ))}
    </Tabs>
  );
}

interface RankingRow {
  key: string;
  label: string;
  value: number;
  href?: string;
  onClick?: () => void;
}

function Ranking({
  rows,
  total,
  period,
  testIdPrefix,
}: {
  rows: RankingRow[];
  total?: number;
  period: string;
  testIdPrefix?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!rows.length) return <EmptyVisitors period={period} />;
  const cells = (row: RankingRow) => {
    const fraction = total ? row.value / total : 0;
    return (
      <>
        {!!fraction && (
          <span
            aria-hidden
            className="absolute inset-y-1 left-0 rounded-sm bg-[#e9f1fb]"
            style={{ width: `${Math.min(100, fraction * 100)}%` }}
          />
        )}
        <span className="relative min-w-0 truncate font-medium">{row.label}</span>
        <span className="relative shrink-0 tabular-nums">{formatCount(row.value)}</span>
      </>
    );
  };
  const rowStyle =
    "relative flex min-h-9 w-full items-center justify-between gap-3 px-2 text-left text-sm";

  return (
    <>
      <ul className="m-0 grid list-none gap-0.5 border-t border-black/[.09] p-0 pt-1">
        {(expanded ? rows : rows.slice(0, 6)).map((row) => (
          <li key={row.key} data-testid={testIdPrefix ? `${testIdPrefix}${row.key}` : undefined}>
            {row.href ? (
              <a className={`${rowStyle} hover:underline`} href={row.href}>
                {cells(row)}
              </a>
            ) : row.onClick ? (
              <Button type="button" className={`${rowStyle} hover:underline`} onClick={row.onClick}>
                {cells(row)}
              </Button>
            ) : (
              <div className={rowStyle}>{cells(row)}</div>
            )}
          </li>
        ))}
      </ul>
      {rows.length > 6 && (
        <Button
          type="button"
          className="mt-3 rounded px-2 py-1 text-sm font-medium hover:bg-gray-100"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : "View all"}
        </Button>
      )}
    </>
  );
}

function Breakdown({
  title,
  description,
  rows,
  period,
  testId,
  prefix,
}: {
  title: string;
  description: string;
  rows: RankingRow[];
  period: string;
  testId: string;
  prefix: string;
}) {
  return (
    <section className={`${card} p-4 sm:p-6`} data-testid={testId}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mb-4 text-sm text-[#606873]">{description}</p>
      <p className="mb-2 text-right text-xs font-medium tracking-wide text-[#606873] uppercase">
        Visitors
      </p>
      <Ranking
        rows={rows}
        period={period}
        total={rows.reduce((sum, row) => sum + row.value, 0)}
        testIdPrefix={prefix}
      />
    </section>
  );
}

function ReportStatus({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <div
      className={`${card} px-5 py-12 text-center text-sm text-[#606873]`}
      role={error ? "alert" : "status"}
    >
      {children}
    </div>
  );
}

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: timezone,
});
// The publication clock in this port is UTC, independent of the browser
// timezone used for selecting web traffic date ranges.
const publishedDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const timeLabel = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

// Unlike the ranked posts, the latest post's visitor count covers its
// lifetime and doesn't change with the selected date range.
function LatestPost({ staffId }: { staffId: string }) {
  const latest = useQuery({
    queryKey: ["admin", "analytics", "latest", staffId],
    retry: false,
    queryFn: async () => {
      const {
        posts: [post],
      } = await getAdmin<{ posts: Post[] }>(
        "posts/?filter=status:published&include=authors&limit=1",
      );
      if (!post) return null;
      const { stats } = await getAdmin<{ stats: { visitors: number }[] }>(
        `stats/posts/${post.id}/stats/`,
      );
      return stats.length ? { post, visitors: stats[0].visitors } : null;
    },
  });
  if (latest.isError)
    return <ReportStatus error>Latest post performance is unavailable.</ReportStatus>;
  if (latest.isPending) return <ReportStatus>Loading latest post…</ReportStatus>;
  if (!latest.data) return null;
  const { post, visitors } = latest.data;
  return (
    <section className={`${card} p-5 sm:p-6`} data-testid="latest-post">
      <h2 className="mb-5 text-sm font-medium text-[#78818b]">Latest post performance</h2>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <a className="block truncate font-semibold hover:underline" href={post.url}>
            {post.title}
          </a>
          <p className="mt-1 truncate text-sm text-[#78818b]">
            By {post.authors?.map(({ name }) => name).join(", ")}
            {post.published_at && " – " + dateLabel.format(new Date(post.published_at))}
          </p>
        </div>
        <div className="shrink-0 border-l border-black/10 px-4">
          <span className="flex items-center gap-1.5 text-sm font-medium text-[#78818b]">
            <Globe size={14} aria-hidden /> Visitors
          </span>
          <strong className="text-xl font-semibold">{formatCount(visitors)}</strong>
        </div>
      </div>
      <a href={postAnalyticsUrl(post.id)} className={`${control} mt-5 rounded-full`}>
        Post analytics
      </a>
    </section>
  );
}

export function Analytics({
  staffId,
  postId,
  republication,
  web,
  newsletter,
  path,
}: {
  staffId: string;
  postId?: string;
  republication?: { siteTitle: string; onClose: () => void };
  web: boolean;
  newsletter: boolean;
  path: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [range, setRange] = useState<string>("30");
  const [contentKind, setContentKind] = useState<string>("all");
  const [newsletterId, setNewsletterId] = useState<string>();
  const bootstrap = useWebAnalytics(staffId);
  const directory = useReportNewsletters(staffId, !postId);
  const activeNewsletters = directory.data ?? [];
  const selectedNewsletter =
    activeNewsletters.find(({ id }) => id === newsletterId) ?? activeNewsletters[0];
  const post = useQuery<Post>({
    queryKey: ["admin", "analytics", "post", staffId, postId],
    enabled: Boolean(postId),
    retry: false,
    refetchInterval: ({ state }) =>
      state.error instanceof AdminError && [401, 403, 404].includes(state.error.status)
        ? false
        : newsletterPolling(state.data?.email),
    queryFn: async ({ signal }) => {
      const { posts } = await getAdmin<{ posts: Post[] }>(
        `posts/${encodeURIComponent(postId!)}/?include=email,newsletter,count.clicks`,
        signal,
      );
      return posts[0];
    },
  });
  // React Query retains the previous payload when a background poll fails.
  // A denied, deleted or withdrawn post must disappear from every panel.
  const current = post.isSuccess && post.data.status === "published" ? post.data : undefined;
  const canReport = !postId || !!current;
  const enabled =
    !newsletter && !!bootstrap.data?.enabled && Boolean(bootstrap.data.stats) && canReport;
  const dates = queryDates(range, current?.published_at);
  const newsletterDates = new URLSearchParams(dates);
  if (range === "1000") newsletterDates.delete("date_from");
  const params = new URLSearchParams(dates);
  params.set("member_status", "undefined,free,paid");
  const filter = new URLSearchParams(path.split("?")[1]);
  for (const field of ["source", "location"]) {
    const value = filter.get(field);
    if (web && value !== null) params.set(field, value);
  }
  const postParams = new URLSearchParams(params);
  if (postId) postParams.set("post_uuid", analyticsUuid(postId));

  const traffic = useQuery({
    queryKey: ["admin", "analytics", "traffic", staffId, postParams.toString(), web],
    enabled,
    retry: false,
    staleTime: 60_000,
    queryFn: ({ signal }) => webTraffic(bootstrap.data!.stats!, postParams, web, signal),
  });

  const contentParams = new URLSearchParams(params);
  if (contentKind !== "all") contentParams.set("post_type", contentKind);
  const topContent = useQuery({
    queryKey: ["admin", "analytics", "top-content", staffId, contentParams.toString()],
    enabled: enabled && !postId && web,
    retry: false,
    queryFn: () => getAdmin<{ stats: TopContent[] }>(`stats/top-content/?${contentParams}`),
  });
  const topPosts = useQuery({
    queryKey: ["admin", "analytics", "top-posts", staffId, dates.toString()],
    enabled: enabled && !postId && !web,
    retry: false,
    queryFn: () => getAdmin<{ stats: TopPost[] }>(`stats/top-posts-views/?${dates}&limit=5`),
  });

  const period = ranges.find(({ value }) => value === range)?.period ?? "";
  const rows = traffic.data?.metrics ?? [];
  const visits = sumMetric(rows, "visits");
  const today = dates.get("date_from") === dates.get("date_to");
  const kind = contentKinds.find(({ value }) => value === contentKind) ?? contentKinds[0];
  const root = postId ? postAnalyticsUrl(postId) : "#/analytics";
  const newsletterPath = `${root}/${postId ? "newsletter" : "newsletters"}`;
  useEffect(() => {
    if (postId && newsletter && current && !current.email) location.replace(root);
  }, [postId, newsletter, current, root]);
  const selectedRanking = web ? topContent : topPosts;
  const switchFilter = (field: string, value: string | null) => {
    const search = new URLSearchParams(filter);
    if (value === null) search.delete(field);
    else search.set(field, value);
    location.hash = `${root}/web${search.size ? `?${search}` : ""}`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const sources = (traffic.data?.sources ?? []).map(({ source, visits }): RankingRow => ({
    key: source || "direct",
    label: source || "Direct",
    value: Number(visits),
    onClick: () => switchFilter("source", source || ""),
  }));
  const locations: RankingRow[] = [];
  let unknown = 0;
  for (const { location, visits } of traffic.data?.locations ?? []) {
    if (!location || ["NULL", "ᴺᵁᴸᴸ", "Other", "Others"].includes(location)) {
      unknown += visits;
      continue;
    }
    locations.push({
      key: location,
      label: /^[A-Z]{2}$/.test(location) ? (country.of(location) ?? location) : location,
      value: visits,
      onClick: () => switchFilter("location", location),
    });
  }
  if (unknown) locations.push({ key: "unknown", label: "Unknown", value: unknown });

  let body: ReactNode;
  if (postId && post.isPending) {
    body = <ReportStatus>Loading post analytics…</ReportStatus>;
  } else if (postId && !canReport) {
    const denied = post.error instanceof AdminError && [401, 403].includes(post.error.status);
    body = (
      <ReportStatus error>
        {denied
          ? "You don’t have permission to open this page."
          : "Post analytics are unavailable."}
      </ReportStatus>
    );
  } else if (newsletter) {
    if (postId) {
      body = current?.email && <PostNewsletterReport staffId={staffId} post={current} />;
    } else if (directory.isPending) {
      body = <ReportStatus>Loading newsletters…</ReportStatus>;
    } else if (directory.isError) {
      body = (
        <ReportStatus error>
          Unable to load newsletters.{" "}
          <Button
            type="button"
            className="font-medium underline"
            onClick={() => void directory.refetch()}
          >
            Retry
          </Button>
        </ReportStatus>
      );
    } else {
      body = selectedNewsletter ? (
        <PublicationNewsletters
          staffId={staffId}
          newsletterId={selectedNewsletter.id}
          dates={newsletterDates.toString()}
          period={period}
          initialTab={filter.get("tab")}
        />
      ) : (
        <ReportStatus>No active newsletters.</ReportStatus>
      );
    }
  } else if (bootstrap.isError || traffic.isError || (!postId && selectedRanking.isError)) {
    body = (
      <ReportStatus error>
        Web analytics could not be loaded.{" "}
        <Button
          type="button"
          className="font-medium underline"
          onClick={() => {
            if (bootstrap.isError) void bootstrap.refetch();
            if (traffic.isError) void traffic.refetch();
            // The stats routes can return a successful empty fallback during
            // an outage. Refresh that ranking along with the failed KPIs.
            if (!postId && (selectedRanking.isError || traffic.isError))
              void selectedRanking.refetch();
          }}
        >
          Retry
        </Button>
      </ReportStatus>
    );
  } else if (bootstrap.isPending || (enabled && traffic.isPending)) {
    body = <ReportStatus>Loading web analytics…</ReportStatus>;
  } else if (!bootstrap.data?.stats) {
    body = <ReportStatus>Web analytics is not configured.</ReportStatus>;
  } else if (!bootstrap.data.enabled) {
    body = <ReportStatus>Web analytics is turned off.</ReportStatus>;
  } else if (postId && web && visits === 0) {
    body = (
      <div className={card}>
        <EmptyVisitors period={period} detail />
      </div>
    );
  } else if (web) {
    body = (
      <>
        <WebGraph rows={rows} today={today} post={!!postId} />
        <div className="grid gap-5 xl:grid-cols-2">
          {!postId && (
            <section data-testid="top-content-card" className={`${card} p-4 sm:p-6`}>
              <h2 className="text-sm font-semibold">{kind.title}</h2>
              <p className="mb-4 text-sm text-[#606873]">
                Your highest viewed {kind.description} {period}
              </p>
              <Tabs value={contentKind} onValueChange={(value) => setContentKind(String(value))}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <TabsList aria-label="Content type" className="flex gap-0.5">
                    {contentKinds.map(({ value, label }) => (
                      <TabsTab
                        key={value}
                        value={value}
                        className="rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-gray-50 data-selected:bg-gray-100"
                      >
                        {label}
                      </TabsTab>
                    ))}
                  </TabsList>
                  <span className="text-xs font-medium tracking-wide text-[#606873] uppercase">
                    Visitors
                  </span>
                </div>
                <TabsPanel value={contentKind}>
                  {topContent.isPending ? (
                    <p className="px-2 py-5 text-sm text-gray-500" role="status">
                      Loading top content…
                    </p>
                  ) : (
                    <Ranking
                      period={period}
                      total={visits}
                      rows={(topContent.data?.stats ?? []).map((item) => ({
                        key: item.pathname,
                        label: item.title || item.pathname,
                        value: Number(item.visits),
                        href:
                          item.post_id && item.post_type === "post"
                            ? postAnalyticsUrl(item.post_id)
                            : undefined,
                      }))}
                    />
                  )}
                </TabsPanel>
              </Tabs>
            </section>
          )}
          {postId && (
            <Breakdown
              title="Locations"
              description="Where are the readers of this post"
              rows={locations}
              period={period}
              testId="locations-card"
              prefix="location-row-"
            />
          )}
          <Breakdown
            title="Top sources"
            description={`How readers found ${postId ? "this post" : "your site"} ${period}`}
            rows={sources}
            period={period}
            testId="top-sources-card"
            prefix="source-row-"
          />
          {!postId && (
            <Breakdown
              title="Where visitors are from"
              description="Locations by country"
              rows={locations}
              period={period}
              testId="visitors-card"
              prefix="location-row-"
            />
          )}
        </div>
      </>
    );
  } else {
    body = (
      <div className={postId ? "grid gap-5" : "grid gap-5 xl:grid-cols-2"}>
        <section className={card} data-testid={postId ? "web-performance" : "Unique visitors"}>
          <div className="flex items-start justify-between gap-3 border-b border-black/[.09] px-4 py-5 sm:px-6">
            <div data-testid={postId ? "unique-visitors" : undefined}>
              {postId && <h2 className="mb-3 text-lg font-semibold">Web performance</h2>}
              <p className="mb-1 flex items-center gap-2 text-sm font-medium">
                <span className="size-2 rounded-full bg-[#4684ed]" />
                Unique visitors
              </p>
              <strong
                data-testid="kpi-card-header-value"
                className="text-xl leading-none font-semibold tracking-tight"
              >
                {formatCount(visits)}
              </strong>
            </div>
            <a
              href={`${root}/web`}
              className="rounded-md px-2 py-1 text-sm font-medium hover:bg-gray-100"
            >
              View more →
            </a>
          </div>
          <TrafficChart rows={rows} metric="visits" today={today} compact={!postId} />
        </section>
        {!postId && <LatestPost staffId={staffId} />}
        {!postId && (
          <section data-testid="top-posts-card" className={`${card} p-4 sm:p-6 xl:col-span-2`}>
            <h2 className="mb-5 text-lg font-semibold tracking-tight">Top posts {period}</h2>
            <div className="mb-2 flex justify-between text-xs font-medium tracking-wide text-[#606873] uppercase">
              <span>Post</span>
              <span>Visitors</span>
            </div>
            {topPosts.isPending ? (
              <p role="status" className="py-5 text-sm text-gray-500">
                Loading top posts…
              </p>
            ) : (
              <div data-testid="statistics-visitors">
                <Ranking
                  period={period}
                  total={visits}
                  rows={(topPosts.data?.stats ?? []).map((item) => ({
                    key: item.post_id,
                    label: item.title,
                    value: Number(item.views),
                    href: postAnalyticsUrl(item.post_id),
                  }))}
                />
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  return (
    <main
      className="min-w-0 flex-1 px-4 py-5 sm:px-10 sm:py-7"
      data-testid={postId ? "post-analytics" : "publication-analytics"}
    >
      <div className="mx-auto max-w-[1280px]">
        <header className="mb-5">
          {postId ? (
            <>
              <div className="mb-5 flex min-h-8 items-center gap-2 text-[15px] text-[#606873]">
                <a href="#/analytics" aria-label="Back to Analytics" className="hover:underline">
                  Analytics
                </a>
                <ChevronRight size={14} aria-hidden />
                <span className="font-medium text-[#15171a]">Post analytics</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 ref={heading} tabIndex={-1} className="truncate text-lg font-semibold">
                    {current?.title || "Post analytics"}
                  </h1>
                  {current?.published_at && (
                    <p className="text-sm text-[#78818b]">
                      {current.email?.status === "submitted" && current.email.email_count
                        ? `Published and sent to ${formatCount(current.email.email_count)} ${current.email.email_count === 1 ? "member" : "members"}`
                        : "Published on your site"}{" "}
                      on{" "}
                      <time dateTime={current.published_at}>
                        {publishedDate.format(new Date(current.published_at))} at{" "}
                        {timeLabel
                          .format(new Date(current.published_at))
                          .replace(/\s/g, "")
                          .toLowerCase()}
                      </time>
                    </p>
                  )}
                </div>
                {current && (
                  <a href={editorUrl("post", postId)} className={`${control} shrink-0`}>
                    Edit post
                  </a>
                )}
              </div>
            </>
          ) : (
            <h1 className="text-lg font-semibold">Analytics</h1>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Analytics views" className="flex gap-2 text-sm font-medium">
              <a
                href={root}
                aria-current={!web && !newsletter ? "page" : undefined}
                className="rounded-md px-3 py-2 hover:bg-gray-50 aria-[current=page]:bg-gray-100"
              >
                Overview
              </a>
              {bootstrap.data?.enabled && bootstrap.data.stats && (
                <a
                  href={`${root}/web`}
                  aria-current={web ? "page" : undefined}
                  className="rounded-md px-3 py-2 hover:bg-gray-50 aria-[current=page]:bg-gray-100"
                >
                  Web traffic
                </a>
              )}
              {(!postId || current?.email) && (
                <a
                  href={newsletterPath}
                  aria-current={newsletter ? "page" : undefined}
                  className="rounded-md px-3 py-2 hover:bg-gray-50 aria-[current=page]:bg-gray-100"
                >
                  {postId ? "Newsletter" : "Newsletters"}
                </a>
              )}
            </nav>
            <div className="flex flex-wrap items-center gap-2">
              {newsletter && !postId && activeNewsletters.length > 1 && (
                <Select
                  value={selectedNewsletter.id}
                  items={activeNewsletters.map(({ id, name }) => ({ value: id, label: name }))}
                  onValueChange={(id) => id && setNewsletterId(id)}
                >
                  <SelectTrigger aria-label="Newsletter" className={control}>
                    <Mails size={15} aria-hidden />
                    <SelectValue />
                    <ChevronDown size={13} aria-hidden />
                  </SelectTrigger>
                  <SelectContent className="z-50 min-w-40 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
                    {activeNewsletters.map(({ id, name }) => (
                      <SelectItem
                        key={id}
                        value={id}
                        label={name}
                        className="cursor-pointer rounded p-2 text-sm data-highlighted:bg-gray-100 data-selected:font-semibold"
                      >
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {!(postId && newsletter) && <DateRange value={range} onChange={setRange} />}
            </div>
          </div>
          {web &&
            ["source", "location"]
              .filter((field) => filter.has(field))
              .map((field) => (
                <Button
                  key={field}
                  type="button"
                  onClick={() => switchFilter(field, null)}
                  className={`${control} mt-3 mr-2 capitalize`}
                  aria-label={`Remove ${field} filter`}
                >
                  {field}: {filter.get(field) || "Direct"}
                  <X size={14} aria-hidden />
                </Button>
              ))}
        </header>
        <div className="grid gap-5">
          {!web && !newsletter && current?.email && (
            <PostNewsletterReport staffId={staffId} post={current} summary />
          )}
          {body}
        </div>
      </div>
      {republication && post.isFetchedAfterMount && current?.email?.status === "submitted" && (
        <RepublicationDialog
          post={current}
          siteTitle={republication.siteTitle}
          onClose={republication.onClose}
          finalFocus={() => heading.current}
        />
      )}
    </main>
  );
}
