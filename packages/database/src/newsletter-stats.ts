import type { D1Database } from "@cloudflare/workers-types";

// Ghost replaces the intended count with actual submissions on completion.
export const emailCountSql =
  "case when e.status = 'submitted' then e.submitted_count else e.preflight_email_count end";
export const clickCountSql = `(select count(distinct c.member_uuid) from newsletter_links l
  join newsletter_clicks c on c.link_id = l.id where l.email_id = e.id)`;

export class NewsletterStatsInputError extends Error {}

interface Options {
  newsletter_id?: string;
  order?: string;
  limit?: string | number;
  page?: string | number;
  after_id?: string;
  after_date?: string;
  date_from?: string;
  date_to?: string;
  timezone?: string;
  post_ids?: string | string[];
  fail_on_error?: string | boolean;
}

interface Send {
  post_id: string;
  post_title: string;
  send_date: string;
  sent_to: number;
  total_opens: number;
  open_rate: number;
  total_clicks?: number;
  click_rate?: number;
}

// Find calendar boundaries independently, including days with an offset
// change or no local midnight. The Swedish locale uses YYYY-MM-DD.
function boundary(day: string | undefined, zone: string | undefined, end: boolean) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = Date.parse(day);
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== day) return null;
  const midnight = utc + (end ? 86_400_000 : 0);
  let result = midnight;
  if (zone && zone !== "UTC" && zone !== "Etc/UTC") {
    let calendar;
    try {
      calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
    } catch {
      // Moment falls back to UTC for unrecognised zone names.
    }
    if (calendar) {
      const target = new Date(midnight).toISOString().slice(0, 10);
      let before = midnight - 86_400_000;
      let after = midnight + 86_400_000;
      while (before + 1000 < after) {
        const mid = Math.floor((before + after) / 2000) * 1000;
        if (calendar.format(mid) < target) before = mid;
        else after = mid;
      }
      result = after;
    }
  }
  return new Date(result - (end ? 1 : 0)).toISOString();
}

async function sends(db: D1Database, options: Options, basic: boolean) {
  const paginated = basic && options.page !== undefined;
  if (!options.newsletter_id) return { data: [] };
  try {
    const [field, direction = "desc"] = (options.order || "date desc").split(" ");
    const fields = {
      date: "send_date",
      open_rate: "open_rate",
      click_rate: "click_rate",
      sent_to: "sent_to",
    };
    if (!Object.hasOwn(fields, field))
      throw new NewsletterStatsInputError(
        `Invalid order field: ${field}. Must be one of: date, open_rate, sent_to, click_rate`,
      );
    const sort = fields[field as keyof typeof fields];
    const order = direction.toLowerCase();
    if (order !== "asc" && order !== "desc")
      throw new NewsletterStatsInputError(`Invalid order direction: ${direction}`);
    if (paginated && field !== "date")
      throw new NewsletterStatsInputError("Date-ordered pagination is required");
    const rawPage = Number(options.page);
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const rawLimit = Number.parseInt(String(options.limit), 10);
    const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0 ? rawLimit : 20;
    const after = paginated && page > 1;
    if (
      after &&
      (!options.after_id ||
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(options.after_date ?? ""))
    )
      throw new NewsletterStatsInputError("A date-ordered cursor is required");

    // Ghost's SQLite combined report uses ISO bounds against database
    // datetimes and integer division. Only basic stats convert the bounds
    // to database dates and explicitly request floating-point ratios.
    const from = boundary(options.date_from, options.timezone, false);
    const to = boundary(options.date_to, options.timezone, true);
    const ratio = basic ? "1.0 * " : "";
    const clicks = !basic || field === "click_rate";
    const { results } = await db
      .prepare(`with sends as (
        select p.id as post_id, p.title as post_title, datetime(p.published_at) as send_date,
          ${emailCountSql} as sent_to, e.opened_count as total_opens
          ${clicks ? ", " + clickCountSql + " as total_clicks" : ""}
        from post_emails e join posts p on p.id = e.post_id
        join newsletter_content n on n.email_id = e.id and n.uuid = p.uuid
        where e.newsletter_id = ? and p.status = 'published'
      )
      select *, coalesce(${ratio}total_opens / sent_to, 0) as open_rate
        ${clicks ? `, coalesce(${ratio}total_clicks / sent_to, 0) as click_rate` : ""}
      from sends where (? is null or send_date >= ?) and (? is null or send_date <= ?)
        and (? is null or (send_date, post_id) ${order === "desc" ? "<" : ">"} (?, ?))
      order by ${sort} ${order}${paginated ? ", post_id " + order : ""} limit ?`)
      .bind(
        options.newsletter_id,
        from,
        basic && from ? from.slice(0, 19).replace("T", " ") : from,
        to,
        basic && to ? to.slice(0, -1).replace("T", " ") : to,
        after ? options.after_date : null,
        options.after_date ?? null,
        options.after_id ?? null,
        paginated ? limit + 1 : limit,
      )
      .all<Send>();
    if (!paginated) return { data: results };
    return {
      data: results.slice(0, limit),
      meta: { pagination: { page, limit, next: results.length > limit ? page + 1 : null } },
    };
  } catch (error) {
    if (paginated) throw error;
    return { data: [] };
  }
}

export function getNewsletterStats(db: D1Database, options: Options) {
  return sends(db, options, false);
}

export function getNewsletterBasicStats(db: D1Database, options: Options) {
  return sends(db, options, true);
}

export async function getNewsletterClickStats(db: D1Database, options: Options) {
  const ids = Array.isArray(options.post_ids)
    ? options.post_ids
    : (options.post_ids ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);
  if (!options.newsletter_id || !ids.length) return { data: [] };
  try {
    // A registered link with no clicks yields a zero row. No links yields none.
    const { results } = await db
      .prepare(`select post_id, total_clicks, email_count,
      coalesce(1.0 * total_clicks / email_count, 0) as click_rate from (
        select p.id as post_id, ${emailCountSql} as email_count, ${clickCountSql} as total_clicks
        from post_emails e join posts p on p.id = e.post_id
        join newsletter_content n on n.email_id = e.id and n.uuid = p.uuid
        where p.id in (select value from json_each(?)) and e.newsletter_id = ?
          and exists (select 1 from newsletter_links where email_id = e.id)
      ) order by post_id`)
      .bind(JSON.stringify(ids), options.newsletter_id)
      .all<{ post_id: string; total_clicks: number; email_count: number; click_rate: number }>();
    return { data: results };
  } catch (error) {
    if (options.fail_on_error === true || options.fail_on_error === "true") throw error;
    return { data: [] };
  }
}
