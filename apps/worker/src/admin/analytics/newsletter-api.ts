import { useQuery } from "@tanstack/react-query";
import { getAdmin } from "../api";
import { readNewsletters } from "../newsletter-pages";
import type { Post } from "../editor/content";

export const postAnalyticsUrl = (postId: string) =>
  `#/posts/analytics/${encodeURIComponent(postId)}`;

interface Newsletter {
  id: string;
  name: string;
  status: "active" | "archived";
  sort_order?: number;
}

interface NewsletterSend {
  post_id: string;
  post_title: string;
  send_date: string;
  sent_to: number;
  total_opens: number;
  open_rate: number;
}

interface NewsletterClicks {
  post_id: string;
  total_clicks: number;
  click_rate: number;
}

export interface NewsletterStats extends NewsletterSend {
  total_clicks?: number;
  click_rate?: number;
}

interface TrackedLink {
  link: { link_id: string; to: string };
  count?: { clicks: number };
}

const pageSize = 50;

export function useReportNewsletters(staffId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "analytics", "newsletters", staffId],
    enabled,
    retry: false,
    queryFn: async ({ signal }) => {
      const { newsletters } = await readNewsletters<Newsletter>("active", signal);
      return newsletters
        .filter(({ status }) => status === "active")
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    },
  });
}

export function useNewsletterReport(
  staffId: string,
  newsletterId: string | undefined,
  dates: string,
  trackClicks = true,
  period = true,
) {
  const sends = useQuery({
    queryKey: ["admin", "analytics", "newsletter-sends", staffId, newsletterId, dates, period],
    enabled: !!newsletterId,
    retry: false,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams(dates);
      params.set("newsletter_id", newsletterId!);
      params.set("order", "date desc");
      params.set("limit", String(period ? pageSize : 20));
      const seen = new Set<string>();
      const rows: NewsletterSend[] = [];
      let page: number | null = 1;
      while (page !== null) {
        params.set("page", String(page));
        const result: {
          stats: NewsletterSend[];
          meta?: { pagination?: { next: number | null } };
        } = await getAdmin(`stats/newsletter-basic-stats/?${params}`, signal);
        for (const row of result.stats) {
          if (seen.has(row.post_id)) throw new Error("Duplicate newsletter statistics.");
          seen.add(row.post_id);
          rows.push(row);
        }
        const next = result.meta?.pagination?.next ?? null;
        if (period && next !== null) {
          const last = result.stats.at(-1);
          if (!last || next !== page + 1) {
            throw new Error("Invalid newsletter report pagination.");
          }
          params.set("after_date", last.send_date.replace("T", " ").replace(/Z$/, ""));
          params.set("after_id", last.post_id);
        }
        page = period ? next : null;
      }
      return rows;
    },
  });

  const postIds = (sends.data ?? []).map(({ post_id }) => post_id);
  const clicks = useQuery({
    queryKey: ["admin", "analytics", "newsletter-clicks", staffId, newsletterId, postIds],
    enabled: !!newsletterId && trackClicks && postIds.length > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const rows = new Map<string, NewsletterClicks>();
      for (let offset = 0; offset < postIds.length; offset += pageSize) {
        const params = new URLSearchParams({
          newsletter_id: newsletterId!,
          post_ids: postIds.slice(offset, offset + pageSize).join(","),
          fail_on_error: "true",
        });
        const { stats } = await getAdmin<{ stats: NewsletterClicks[] }>(
          `stats/newsletter-click-stats/?${params}`,
          signal,
        );
        for (const row of stats) rows.set(row.post_id, row);
      }
      return rows;
    },
  });

  const rows: NewsletterStats[] = (sends.data ?? []).map((row) => ({
    ...row,
    total_clicks: clicks.isSuccess ? (clicks.data.get(row.post_id)?.total_clicks ?? 0) : undefined,
    click_rate: clicks.isSuccess ? (clicks.data.get(row.post_id)?.click_rate ?? 0) : undefined,
  }));
  return { rows, sends, clicks, clicksLoading: clicks.isLoading };
}

export function newsletterPolling(email: Post["email"]) {
  if (email?.status === "pending" || email?.status === "submitting") return 1500;
  if (email?.status !== "submitted" || !email.submitted_at) return false;
  const age = Date.now() - Date.parse(email.submitted_at);
  if (!Number.isFinite(age) || age >= 3 * 86400_000) return false;
  return age < 3600_000 ? 5000 : 30000;
}

// Adapted from Ghost's cleanTrackedUrl and processAndGroupTopLinks. Preserve
// query parameters unrelated to Ghost attribution and group display URLs.
function reportLinks(links: TrackedLink[]) {
  const byTitle = new Map<string, { id: string; title: string; href?: string; clicks: number }>();
  for (const { link, count } of links) {
    let title = link.to;
    let href: string | undefined;
    try {
      const url = new URL(link.to);
      if (url.protocol === "https:" || url.protocol === "http:") {
        for (const key of ["ref", "attribution_id", "attribution_type"])
          url.searchParams.delete(key);
        href = url.href;
        const path = url.pathname === "/" && !url.search ? "" : url.pathname;
        title = url.host.replace(/^www\./, "") + path + url.search + url.hash;
      }
    } catch {
      // A malformed destination can still be named in the report.
    }
    const prior = byTitle.get(title);
    const clicks = count?.clicks ?? 0;
    if (prior) prior.clicks += clicks;
    else byTitle.set(title, { id: link.link_id, title, href, clicks });
  }
  return [...byTitle.values()].sort((a, b) => b.clicks - a.clicks);
}

export function useNewsletterLinks(staffId: string, post: Post, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "analytics", "newsletter-links", staffId, post.id],
    enabled,
    retry: false,
    refetchInterval: newsletterPolling(post.email),
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        filter: `post_id:'${post.id}'`,
        include: "count.clicks",
        limit: "all",
      });
      const { links } = await getAdmin<{ links: TrackedLink[] }>(`links/?${params}`, signal);
      return reportLinks(links);
    },
  });
}
