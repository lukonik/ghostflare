import { Button } from "@ui-sdk/react/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { ChevronLeft, ChevronRight, Link, Mail } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { Post } from "../editor/content";
import { formatCount } from "./chart";
import { postAnalyticsUrl, useNewsletterLinks, useNewsletterReport } from "./newsletter-api";

export const newsletterCard = "rounded-xl border border-black/[.09] bg-white";
export const newsletterColors = { sent: "#ec5c9c", opened: "#00aae6", clicked: "#00adbf" };

// Use Ghost's precision for very small fractions and whole percentages otherwise.
export function formatRate(value: number) {
  const percentage = value * 100;
  if (percentage === 0) return "0%";
  if (percentage < 0.1) return `${percentage.toFixed(2)}%`;
  if (percentage < 1) return `${percentage.toFixed(1)}%`;
  return `${Math.round(percentage).toLocaleString("en-US")}%`;
}

export function NewsletterNotice({
  children,
  error,
  retry,
}: {
  children: ReactNode;
  error?: boolean;
  retry?: () => void;
}) {
  return (
    <p className="px-4 py-12 text-center text-sm text-[#606873]" role={error ? "alert" : "status"}>
      {children}
      {retry && (
        <Button type="button" className="ml-2 font-medium underline" onClick={retry}>
          Retry
        </Button>
      )}
    </p>
  );
}

function RateRing({
  value,
  color,
  inner = false,
}: {
  value: number;
  color: string;
  inner?: boolean;
}) {
  const sweep = Math.min(value, 1);
  const cap =
    "absolute top-0 left-1/2 aspect-square w-[var(--ring-width)] -translate-x-1/2 rounded-full";
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute ${inner ? "inset-[11%] [--ring-width:11%]" : "inset-0 [--ring-width:8.75%]"}`}
    >
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: `conic-gradient(${color} ${sweep}turn, #f4f5f5 0)`,
          maskImage:
            "radial-gradient(farthest-side, transparent calc(100% - 2 * var(--ring-width)), #000 0)",
        }}
      />
      {sweep > 0 && sweep < 1 && (
        <>
          <span className={cap} style={{ backgroundColor: color }} />
          <span className="absolute inset-0" style={{ transform: `rotate(${sweep}turn)` }}>
            <span className={cap} style={{ backgroundColor: color }} />
          </span>
        </>
      )}
    </span>
  );
}

function RateChart({
  label,
  value,
  average,
  color,
}: {
  label: string;
  value: number;
  average?: number;
  color: string;
}) {
  const arc = useId();
  const labelText = (
    <>
      <strong className="font-mono text-sm leading-none font-semibold tracking-tight sm:text-[17px]">
        {formatRate(value)}
      </strong>
      <span className="text-[11px] font-medium text-[#606873]">{label}</span>
    </>
  );
  const ring =
    "relative mx-auto grid aspect-square w-[86%] max-w-[206px] content-center justify-items-center gap-1.5 rounded-full text-center";
  if (average === undefined) {
    return (
      <div className={ring}>
        <RateRing value={value} color={color} />
        {labelText}
      </div>
    );
  }
  return (
    <Tooltip type="description" toggleable>
      <TooltipTrigger className={`${ring} focus-visible:outline-2 focus-visible:outline-offset-2`}>
        <RateRing value={value} color={color} />
        <RateRing value={average} color="#dedfdf" inner />
        <svg aria-hidden className="pointer-events-none absolute inset-0" viewBox="0 0 206 206">
          <defs>
            <path id={arc} d="M103 9 A94 94 0 0 1 197 103" />
            <path id={arc + "-average"} d="M103 32 A71 71 0 0 1 174 103" />
          </defs>
          <text fontSize="11" fill="#15171a" opacity=".65" dominantBaseline="central">
            <textPath href={"#" + arc} startOffset="5%">
              This newsletter
            </textPath>
            <textPath href={"#" + arc + "-average"} startOffset="5%">
              Average
            </textPath>
          </text>
        </svg>
        {labelText}
      </TooltipTrigger>
      <TooltipContent
        className="z-50 grid w-48 grid-cols-[1fr_auto] gap-2 rounded-lg border border-black/10 bg-white px-3 py-2 text-sm shadow-md"
        sideOffset={8}
      >
        <span className="flex items-center gap-2 text-[#606873]">
          <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />
          This newsletter
        </span>
        <span className="font-mono">{formatRate(value)}</span>
        <span className="flex items-center gap-2 text-[#606873]">
          <span aria-hidden className="size-2 rounded-full bg-[#dedfdf]" />
          Average
        </span>
        <span className="font-mono">{formatRate(average)}</span>
      </TooltipContent>
    </Tooltip>
  );
}

const pageSize = 10;

function NewsletterLinks({
  staffId,
  post,
  summary,
}: {
  staffId: string;
  post: Post;
  summary: boolean;
}) {
  const links = useNewsletterLinks(staffId, post, true);
  const [page, setPage] = useState(0);
  const items = links.data ?? [];
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const current = Math.min(page, last);
  const visible = summary
    ? items.slice(0, 5)
    : items.slice(current * pageSize, (current + 1) * pageSize);
  const clicked = post.count?.clicks ?? 0;
  return (
    <section
      data-testid={summary ? undefined : "newsletter-clicks-card"}
      className={summary ? "border-t border-black/[.09]" : newsletterCard}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-5 sm:px-6 sm:py-6">
        <div>
          <h2
            className={summary ? "text-sm font-medium text-[#606873]" : "text-[13px] font-semibold"}
          >
            {summary ? "Top clicked links in this email" : "Newsletter clicks"}
          </h2>
          {!summary && (
            <p className="mt-1 text-xs text-[#78818b]">Which links resonated with your readers</p>
          )}
        </div>
        <span className="pr-2 text-xs font-medium uppercase text-[#78818b]">Members</span>
      </div>
      {links.isError ? (
        <NewsletterNotice error retry={() => void links.refetch()}>
          Unable to load newsletter clicks.
        </NewsletterNotice>
      ) : links.isPending ? (
        <NewsletterNotice>Loading newsletter clicks…</NewsletterNotice>
      ) : visible.length === 0 ? (
        <NewsletterNotice>You have no links in your post.</NewsletterNotice>
      ) : (
        <ul className="mx-4 mb-5 space-y-2 border-t border-black/[.09] pt-2.5 text-xs sm:mx-6">
          {visible.map((link) => {
            const share = clicked ? Math.min(link.clicks / clicked, 1) : 0;
            return (
              <li
                key={link.id}
                className="relative flex min-h-10 items-center gap-3 px-2 py-1.5 sm:gap-4 sm:pl-4"
                data-testid="newsletter-link-row"
              >
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 rounded-sm bg-[#e4eff4]"
                  style={{ width: `${share * 100}%` }}
                />
                <Link size={13} aria-hidden className="relative shrink-0 text-[#606873]" />
                {link.href ? (
                  <a
                    href={link.href}
                    title={link.href}
                    className="relative min-w-0 flex-1 truncate font-medium hover:underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {link.title}
                  </a>
                ) : (
                  <span className="relative min-w-0 flex-1 truncate">{link.title}</span>
                )}
                <span
                  className="relative shrink-0 text-right font-mono text-[11px] tabular-nums"
                  title={`${formatRate(share)} of clicking members`}
                >
                  {formatCount(link.clicks)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!summary && last > 0 && (
        <nav
          aria-label="Newsletter links pages"
          className="flex items-center justify-end gap-2 px-4 pb-4 sm:px-6"
        >
          <Button
            type="button"
            aria-label="Previous links"
            className="rounded-md border p-2 hover:bg-gray-50 disabled:opacity-40"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={16} aria-hidden />
          </Button>
          <Button
            type="button"
            aria-label="Next links"
            className="rounded-md border p-2 hover:bg-gray-50 disabled:opacity-40"
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={16} aria-hidden />
          </Button>
        </nav>
      )}
    </section>
  );
}

export function PostNewsletterReport({
  staffId,
  post,
  summary = false,
}: {
  staffId: string;
  post: Post;
  summary?: boolean;
}) {
  const email = post.email;
  const submitted = email?.status === "submitted";
  const rates = useNewsletterReport(
    staffId,
    submitted ? email.newsletter_id : undefined,
    "",
    email?.track_clicks,
    false,
  );
  if (!email) return null;

  const sent = email.email_count ?? 0;
  const opened = email.opened_count ?? 0;
  const clicked = post.count?.clicks ?? 0;
  const total = rates.rows.length;
  const averageOpen = total
    ? Math.round((rates.rows.reduce((sum, row) => sum + row.open_rate, 0) / total) * 100) / 100
    : undefined;
  const averageClick =
    total && rates.clicks.isSuccess
      ? Math.round(
          (rates.rows.reduce((sum, row) => sum + (row.click_rate ?? 0), 0) / total) * 100,
        ) / 100
      : undefined;
  const cards: {
    id: string;
    name: string;
    label: string;
    count: number;
    rate: number;
    average?: number;
    color: string;
  }[] = [
    {
      id: "sent",
      name: "Sent",
      label: "Sent",
      count: sent,
      rate: 1,
      average: undefined,
      color: newsletterColors.sent,
    },
  ];
  if (email.track_opens)
    cards.push({
      id: "opened",
      name: "Opened",
      label: "Open rate",
      count: opened,
      rate: sent ? opened / sent : 0,
      average: averageOpen,
      color: newsletterColors.opened,
    });
  if (email.track_clicks)
    cards.push({
      id: "clicked",
      name: "Clicked",
      label: "Click rate",
      count: clicked,
      rate: sent ? clicked / sent : 0,
      average: averageClick,
      color: newsletterColors.clicked,
    });

  return (
    <>
      <section
        className={`${newsletterCard} min-w-0`}
        data-testid={summary ? "newsletter-performance" : "post-newsletter-report"}
        aria-label={summary ? "Newsletter performance" : "Newsletter engagement"}
      >
        {summary && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-5 sm:px-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Mail size={17} aria-hidden />
              Newsletter performance
            </h2>
            <a
              href={`${postAnalyticsUrl(post.id)}/newsletter`}
              className="rounded-md px-2 py-1 text-sm font-medium hover:bg-gray-100"
            >
              View more →
            </a>
          </div>
        )}
        <dl className="grid grid-flow-col auto-cols-fr divide-x divide-black/[.09] border-b border-black/[.09]">
          {cards.map(({ id, name, label, color, count, rate }) => (
            <div key={id} className="px-3 py-4 sm:px-6 sm:py-[21px]">
              <dt className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-[#78818b]">
                <span
                  aria-hidden
                  className="ml-0.5 size-[9px] shrink-0 rounded-full opacity-50"
                  style={{ background: color }}
                />
                {summary ? label : name}
              </dt>
              <dd
                className="text-xl font-semibold leading-none tracking-tight sm:text-[26px]"
                data-testid={`newsletter-${id}`}
              >
                {submitted
                  ? summary && id !== "sent"
                    ? formatRate(rate)
                    : formatCount(count)
                  : "–"}
              </dd>
            </div>
          ))}
        </dl>
        {submitted ? (
          <div className="grid grid-flow-col auto-cols-fr divide-x divide-black/[.09]">
            {cards.map(({ id, label, rate, average, color }, index) => (
              <div className="relative grid content-center py-5" key={id}>
                <RateChart label={label} value={rate} average={average} color={color} />
                {!summary && index < cards.length - 1 && (
                  <span
                    className="absolute top-1/2 -right-4 z-10 hidden size-8 -translate-y-1/2 place-items-center rounded-full border border-black/[.09] bg-white text-[#78818b] md:grid"
                    aria-hidden
                  >
                    <ChevronRight size={15} strokeWidth={1.5} />
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <NewsletterNotice>
            <Mail aria-hidden size={24} className="mx-auto mb-2" />
            <strong className="mb-1 block text-[#15171a]">
              {email.status === "failed"
                ? "No newsletter data available"
                : "Your newsletter is being sent"}
            </strong>
            {email.status === "failed"
              ? "There is no newsletter performance data for this post"
              : "You’ll see sends, opens and clicks here once it finishes"}
          </NewsletterNotice>
        )}
        {summary && submitted && email.track_clicks && (
          <NewsletterLinks staffId={staffId} post={post} summary />
        )}
      </section>
      {!summary && submitted && email.track_clicks && (
        <NewsletterLinks staffId={staffId} post={post} summary={false} />
      )}
    </>
  );
}
