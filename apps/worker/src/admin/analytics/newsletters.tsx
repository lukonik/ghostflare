import { Button } from "@ui-sdk/react/button";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ArrowDownUp, ArrowUpDown, Mail } from "lucide-react";
import { useState } from "react";
import { formatCount } from "./chart";
import { postAnalyticsUrl, useNewsletterReport, type NewsletterStats } from "./newsletter-api";
import { formatRate, newsletterCard, newsletterColors, NewsletterNotice } from "./newsletter-post";

const columns = [
  { key: "send_date", label: "Date" },
  { key: "sent_to", label: "Sent" },
  { key: "open_rate", label: "Opens" },
  { key: "click_rate", label: "Clicks" },
] as const;

const engagement = [
  {
    key: "open_rate",
    label: "Avg. open rate",
    tab: "avg-open-rate",
    color: newsletterColors.opened,
    caption: "Newsletters opens in this period",
  },
  {
    key: "click_rate",
    label: "Avg. click rate",
    tab: "avg-click-rate",
    color: newsletterColors.clicked,
    caption: "Newsletters clicks in this period",
  },
] as const;

const chartDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
function sendTimestamp(date: string) {
  // SQLite's UTC timestamp has neither a T separator nor a zone marker.
  const utc = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(date);
  return new Date(utc ? `${utc[1]}T${utc[2]}Z` : date);
}

function displayDate(date: string) {
  const timestamp = sendTimestamp(date);
  return Number.isFinite(timestamp.getTime()) ? chartDate.format(timestamp) : "—";
}

type EngagementMetric = (typeof engagement)[number];

function rateOf(row: NewsletterStats, key: EngagementMetric["key"]) {
  return row[key] ?? 0;
}

function EngagementChart({
  rows,
  metric,
  average,
}: {
  rows: NewsletterStats[];
  metric: EngagementMetric;
  average: number;
}) {
  const biggest = rows.reduce(
    (maximum, row) => Math.max(maximum, rateOf(row, metric.key)),
    average,
  );
  // Ghost leaves one bucket of space above the largest bar.
  const ceiling =
    biggest < 0.01
      ? 0.01
      : biggest < 0.1
        ? (Math.floor(biggest * 100) + 1) / 100
        : (Math.floor(biggest * 10) + 1) / 10;
  return (
    <figure aria-label={metric.label} className="mx-4 pt-9 pb-10 sm:mx-6">
      <div className="relative ml-11 flex h-[170px] items-end justify-around gap-px border-y border-black/[.09]">
        <span
          className="absolute right-full top-0 mr-2 -translate-y-1/2 text-[11px] text-[#78818b]"
          aria-hidden
        >
          {formatRate(ceiling)}
        </span>
        <span
          className="absolute right-full bottom-0 mr-2 translate-y-1/2 text-[11px] text-[#78818b]"
          aria-hidden
        >
          0%
        </span>
        {average > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#878e96]/55"
            style={{ bottom: `${(average / ceiling) * 100}%` }}
          >
            <span className="absolute right-full mr-2 -translate-y-1/2 text-[11px] text-[#78818b]">
              {formatRate(average)}
            </span>
          </div>
        )}
        {rows.map((row) => (
          <div
            key={row.post_id}
            title={`${row.post_title} · ${displayDate(row.send_date)} · ${formatRate(rateOf(row, metric.key))}`}
            className="relative h-full min-w-0 flex-1"
          >
            <span
              className="absolute inset-x-0 bottom-0 mx-auto min-h-[3px] max-w-8 rounded-sm opacity-60 hover:opacity-100"
              style={{
                height: `${(rateOf(row, metric.key) / ceiling) * 100}%`,
                backgroundColor: metric.color,
              }}
            />
          </div>
        ))}
      </div>
      <figcaption className="mt-3.5 text-center text-xs text-[#78818b]">
        {metric.caption}
      </figcaption>
    </figure>
  );
}

function CountOrRate({ count, rate }: { count: number | undefined; rate: number | undefined }) {
  if (count === undefined || rate === undefined) return "—";
  const label = `${formatRate(rate)} (${formatCount(count)})`;
  return (
    <span title={label} aria-label={label}>
      <span aria-hidden className="group-hover:hidden group-focus-within:hidden">
        {formatRate(rate)}
      </span>
      <span aria-hidden className="hidden group-hover:inline group-focus-within:inline">
        {formatCount(count)}
      </span>
    </span>
  );
}

function EmptySends({ period }: { period: string }) {
  return (
    <NewsletterNotice>
      <Mail size={24} strokeWidth={1.5} className="mx-auto mb-2" aria-hidden />
      No newsletters {period}
    </NewsletterNotice>
  );
}

export function PublicationNewsletters({
  staffId,
  newsletterId,
  dates,
  period,
  initialTab,
}: {
  staffId: string;
  newsletterId: string;
  dates: string;
  period: string;
  initialTab?: string | null;
}) {
  const [sort, setSort] = useState<{ key: (typeof columns)[number]["key"]; ascending: boolean }>({
    key: "open_rate",
    ascending: false,
  });
  const { rows, sends, clicks, clicksLoading } = useNewsletterReport(staffId, newsletterId, dates);
  const compareDate = (a: NewsletterStats, b: NewsletterStats) =>
    sendTimestamp(a.send_date).getTime() - sendTimestamp(b.send_date).getTime();
  const timeline = [...rows].sort(compareDate);
  const sorted = [...rows]
    .sort((a, b) => {
      const difference =
        sort.key === "send_date" ? compareDate(a, b) : (a[sort.key] ?? 0) - (b[sort.key] ?? 0);
      return sort.ascending ? difference : -difference;
    })
    .slice(0, 20);

  if (sends.isPending || sends.isError) {
    return (
      <section className={newsletterCard}>
        {sends.isError ? (
          <NewsletterNotice error retry={() => void sends.refetch()}>
            Unable to load newsletter statistics.
          </NewsletterNotice>
        ) : (
          <NewsletterNotice>Loading newsletter statistics…</NewsletterNotice>
        )}
      </section>
    );
  }

  const metrics = engagement.map((metric) => ({
    ...metric,
    average: rows.length
      ? rows.reduce((sum, row) => sum + rateOf(row, metric.key), 0) / rows.length
      : 0,
  }));

  return (
    <>
      <Tabs
        defaultValue={initialTab === "avg-click-rate" ? "avg-click-rate" : "avg-open-rate"}
        data-testid="newsletters-card"
        className={newsletterCard}
      >
        <TabsList
          aria-label="Newsletter engagement metrics"
          className="grid grid-cols-2 border-b border-black/[.09]"
        >
          {metrics.map(({ key, tab, label, color, average }) => (
            <TabsTab
              key={key}
              value={tab}
              className="grid justify-items-start gap-2 border-b-2 border-transparent px-4 py-4 text-left text-[#78818b] first:rounded-tl-xl last:rounded-tr-xl last:border-l last:border-l-black/[.09] hover:bg-gray-50 data-selected:border-b-black data-selected:text-[#15171a] sm:px-6 sm:pt-5 sm:pb-[25px]"
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                <span
                  aria-hidden
                  className="size-2 rounded-full opacity-50"
                  style={{ background: color }}
                />
                {label}
              </span>
              <strong className="text-xl leading-none font-semibold tracking-tight text-[#15171a]">
                {key === "click_rate" && (clicksLoading || clicks.isError)
                  ? "—"
                  : formatRate(average)}
              </strong>
            </TabsTab>
          ))}
        </TabsList>
        {metrics.map((metric) => (
          <TabsPanel key={metric.key} value={metric.tab}>
            {metric.key === "click_rate" && clicks.isError ? (
              <NewsletterNotice error retry={() => void clicks.refetch()}>
                Unable to load click statistics.
              </NewsletterNotice>
            ) : metric.key === "click_rate" && clicksLoading ? (
              <NewsletterNotice>Loading click statistics…</NewsletterNotice>
            ) : !rows.length ? (
              <EmptySends period={period} />
            ) : (
              <EngagementChart rows={timeline} metric={metric} average={metric.average} />
            )}
          </TabsPanel>
        ))}
      </Tabs>
      <section className={newsletterCard} data-testid="top-newsletters-card">
        {clicks.isError && (
          <p role="alert" className="px-4 pt-4 text-sm text-[#606873] sm:px-6">
            Unable to load click statistics.{" "}
            <Button
              type="button"
              className="font-medium underline"
              onClick={() => void clicks.refetch()}
            >
              Retry
            </Button>
          </p>
        )}
        <div className="overflow-x-auto px-4 pb-5 sm:px-6">
          <table
            aria-labelledby="top-newsletters"
            className="w-full min-w-[360px] border-collapse text-sm"
          >
            <thead className="text-[#78818b]">
              <tr>
                <th scope="col" className="min-w-48 py-5 pr-3 text-left sm:min-w-64 sm:py-[23px]">
                  <h2
                    id="top-newsletters"
                    className="mb-1 text-[13px] font-semibold text-[#15171a]"
                  >
                    Top newsletters
                  </h2>
                  <p className="text-xs font-normal">Your best performing newsletters {period}</p>
                </th>
                {columns.map(({ key, label }) => (
                  <th
                    key={key}
                    scope="col"
                    className="w-[100px] py-2 pl-1 text-right"
                    aria-sort={
                      sort.key === key ? (sort.ascending ? "ascending" : "descending") : undefined
                    }
                  >
                    <Button
                      type="button"
                      className={`inline-flex items-center gap-1 rounded-md py-1 text-xs font-medium uppercase hover:bg-gray-100 ${sort.key === key ? "text-[#15171a]" : ""}`}
                      onClick={() =>
                        setSort({ key, ascending: sort.key === key && !sort.ascending })
                      }
                      disabled={key === "click_rate" && (clicksLoading || clicks.isError)}
                    >
                      {label}
                      {sort.key === key &&
                        (sort.ascending ? (
                          <ArrowUpDown size={14} aria-hidden />
                        ) : (
                          <ArrowDownUp size={14} aria-hidden />
                        ))}
                    </Button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr
                  key={row.post_id}
                  className="group border-t border-black/[.09] hover:bg-gray-50"
                >
                  <td className="py-3 pr-2 text-[13px] font-medium">
                    <a
                      href={postAnalyticsUrl(row.post_id)}
                      title="View post analytics"
                      className="wrap-anywhere hover:underline"
                    >
                      {row.post_title}
                    </a>
                  </td>
                  <td className="py-3 pl-2 text-right text-xs whitespace-nowrap">
                    {displayDate(row.send_date)}
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-[11px] tabular-nums">
                    {formatCount(row.sent_to)}
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-[11px] tabular-nums">
                    <CountOrRate rate={row.open_rate} count={row.total_opens} />
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-[11px] tabular-nums">
                    <CountOrRate rate={row.click_rate} count={row.total_clicks} />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={5} className="border-t border-black/[.09]">
                    <EmptySends period={period} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
