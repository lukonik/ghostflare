import type { D1Database } from "@cloudflare/workers-types";
import { eq, sql, type SQL } from "drizzle-orm";
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { integer, SQLiteAsyncDialect, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Post } from "./index";
import { readLexical } from "./lexical-storage";
import { newsletterRecipients, recipientStatus, type NewsletterAudience } from "./members";
import { emailCountSql, clickCountSql } from "./newsletter-stats";
export {
  getNewsletterBasicStats,
  getNewsletterClickStats,
  getNewsletterStats,
  NewsletterStatsInputError,
} from "./newsletter-stats";
export {
  followNewsletterLink,
  newsletterLinks,
  recordEmailEvent,
  registerNewsletterLinks,
} from "./newsletter-events";

export interface NewsletterSend {
  id: string;
  audience: NewsletterAudience;
  filter: string;
  fromSchedule?: true;
}

const plans = sqliteTable("scheduled_newsletters", {
  postId: text("post_id").primaryKey(),
  newsletterId: text("newsletter_id").notNull(),
});

// Use the same revision guard as tag and author assignments. Never widen
// an unsupported scheduled filter to the whole list.
export function scheduleNewsletter(
  db: DrizzleD1Database,
  postId: string,
  send: NewsletterSend,
  guard: SQL,
) {
  if (send.filter !== "all" || send.audience.segments || send.audience.paidOnly)
    throw new Error("Scheduling requires the default newsletter audience");
  return db.insert(plans).select(sql`select ${postId},
    (select id from newsletters where id = ${send.id} and slug = ${send.audience.newsletterSlug}
      and status = 'active') where ${guard}`);
}

export async function getScheduledNewsletters(db: D1Database, postIds: string[]) {
  const { results } = await db
    .prepare(`select s.post_id, s.newsletter_id, n.slug from scheduled_newsletters s
      join newsletters n on n.id = s.newsletter_id
      where s.post_id in (select value from json_each(?))`)
    .bind(JSON.stringify(postIds))
    .all<{ post_id: string; newsletter_id: string; slug: string }>();
  return new Map(results.map((row) => [row.post_id, scheduledSend(row.newsletter_id, row.slug)]));
}

export function scheduledSend(id: string, newsletterSlug: string): NewsletterSend {
  return { id, filter: "all", audience: { newsletterSlug }, fromSchedule: true };
}

const emails = sqliteTable("post_emails", {
  postId: text("post_id"),
  newsletterId: text("newsletter_id"),
  status: text(),
  id: text(),
  uuid: text(),
  recipientFilter: text("recipient_filter"),
  audience: text(),
  subject: text(),
  authors: text(),
  tiers: text(),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
  requestedAt: integer("requested_at"),
  preflight: integer("preflight_email_count"),
  trackOpens: integer("track_opens"),
  trackClicks: integer("track_clicks"),
});

const content = sqliteTable("newsletter_content", {
  emailId: text("email_id"),
  uuid: text(),
  title: text(),
  slug: text(),
  html: text(),
  lexical: text(),
  visibility: text(),
  featureImage: text("feature_image"),
  featureImageAlt: text("feature_image_alt"),
  showTitleAndFeatureImage: integer("show_title_and_feature_image"),
  publishedAt: text("published_at"),
  emailSubject: text("email_subject"),
  customExcerpt: text("custom_excerpt"),
});

const recipients = sqliteTable("newsletter_recipients", {
  emailId: text("email_id"),
  uuid: text("member_uuid"),
  address: text(),
});

// Must immediately follow the versioned UPDATE. Every dependent write uses
// the new email ID, so a stale save or republication cannot add recipients.
export function queueNewsletter(db: DrizzleD1Database, postId: string, send: NewsletterSend) {
  const id = crypto.randomUUID().replaceAll("-", "").slice(-24);
  const { audience } = send;
  return [
    db.insert(emails).select(sql`select p.id,
        (select id from newsletters where id = ${send.id} and slug = ${audience.newsletterSlug}
          and status = 'active'), 'pending', ${id}, ${crypto.randomUUID()}, ${send.filter},
        ${JSON.stringify(audience)}, coalesce(nullif(p.email_subject, ''), p.title),
        (select json_group_array(json_object('name', u.name) order by a.sort_order)
          from posts_authors a join staff_user u on u.id = a.author_id where a.post_id = p.id),
        (select json_group_array(t.slug order by pt.sort_order)
          from posts_tiers pt join tiers t on t.id = pt.tier_id where pt.post_id = p.id),
        p.updated_at, p.updated_at, cast(round(unixepoch(p.updated_at, 'subsec') * 1000) as integer), 0, 1, 1
      from posts p where p.id = ${postId} and changes() = 1
        and not exists (select 1 from post_emails where post_id = p.id)`),
    db.insert(content)
      .select(sql`select e.id, p.uuid, p.title, p.slug, p.html, p.lexical, p.visibility,
        p.feature_image, p.feature_image_alt, p.show_title_and_feature_image, p.published_at,
        p.email_subject, p.custom_excerpt
      from post_emails e join posts p on p.id = e.post_id where e.id = ${id}`),
    db.insert(recipients).select(sql`select ${id}, member_profile.uuid, u.email
      from member_profile join member_user u on u.id = member_profile.uuid
      where exists (select 1 from post_emails where id = ${id}) and ${newsletterRecipients(audience)}`),
    db
      .update(emails)
      .set({
        preflight: sql`changes()`,
        status: sql`case when changes() = 0 then 'submitted' else 'pending' end`,
      })
      .where(eq(emails.id, id)),
  ] as const;
}

export interface Email {
  id: string;
  uuid: string;
  post_id: string;
  newsletter_id: string;
  status: "pending" | "submitting" | "submitted" | "failed";
  subject: string;
  recipient_filter: string;
  preflight_email_count: number;
  email_count: number;
  delivered_count: number;
  opened_count: number;
  delivery_failed_count: number;
  clicked_count: number;
  track_opens: boolean;
  track_clicks: boolean;
  submitted_count: number;
  failed_count: number;
  skipped_count: number;
  unknown_count: number;
  created_at: string;
  updated_at: string;
  submitted_at: string;
  error: string | null;
  can_retry: boolean;
}

const retryable = `e.status = 'failed' and e.unknown_count = 0 and e.failed_count > 0
  and exists (select 1 from posts p join newsletter_content c on c.email_id = e.id
    where p.id = e.post_id and p.uuid = c.uuid and p.status = 'published')
  and exists (select 1 from newsletters where id = e.newsletter_id and status = 'active')`;

const report = `select e.id, e.uuid, e.post_id, e.newsletter_id, e.status, e.subject,
  e.recipient_filter, e.preflight_email_count, e.submitted_count, e.failed_count, e.skipped_count,
  e.unknown_count, e.created_at, e.updated_at, e.created_at as submitted_at,
  ${emailCountSql} as email_count,
  e.track_opens, e.track_clicks, e.delivered_count, e.opened_count, e.delivery_failed_count,
  ${clickCountSql} as clicked_count,
  case when e.unknown_count > 0 then 'Delivery outcome is unknown'
       when e.failed_count > 0 then 'Failed to submit newsletter' end as error,
  (${retryable}) as can_retry from post_emails e where e.id is not null`;

type Flags = "can_retry" | "track_opens" | "track_clicks";
type Row = Omit<Email, Flags> & Record<Flags, number>;

function email(row: Row | null): Email | null {
  return (
    row && {
      ...row,
      can_retry: !!row.can_retry,
      track_opens: !!row.track_opens,
      track_clicks: !!row.track_clicks,
    }
  );
}

export async function getEmail(db: D1Database, emailId: string) {
  return email(await db.prepare(`${report} and e.id = ?`).bind(emailId).first<Row>());
}

export async function getPostEmail(db: D1Database, postId: string) {
  return email(await db.prepare(`${report} and e.post_id = ?`).bind(postId).first<Row>());
}

export async function getPostEmails(db: D1Database, postIds: string[]) {
  const { results } = await db
    .prepare(`${report} and e.post_id in (select value from json_each(?))`)
    .bind(JSON.stringify(postIds))
    .all<Row>();
  return new Map(results.map((row) => [row.post_id, email(row)!]));
}

export async function dueEmails(db: D1Database, now = Date.now(), limit = 50) {
  const { results } = await db
    .prepare(`select e.id as email_id from post_emails e
      where e.status in ('pending','submitting') and e.id is not null
        and exists (select 1 from newsletter_recipients r where r.email_id = e.id
          and r.status in ('pending','submitting') and r.due <= ?)
      order by e.updated_at, e.id limit ?`)
    .bind(now, limit)
    .all<{ email_id: string }>();
  return results.map((row) => row.email_id);
}

export async function hasDueDelivery(db: D1Database, emailId: string, now = Date.now()) {
  const due = await db
    .prepare(`select 1 from newsletter_recipients where email_id = ?
    and status in ('pending','submitting') and due <= ? limit 1`)
    .bind(emailId, now)
    .first();
  return !!due;
}

export async function retryEmail(db: D1Database, emailId: string, now = Date.now()) {
  const [, , result] = await db.batch<Row>([
    db
      .prepare(`update newsletter_recipients set status = 'pending', attempt = 0, due = 0
      where status = 'failed' and email_id = (select e.id from post_emails e
        where e.id = ? and ${retryable})`)
      .bind(emailId),
    db
      .prepare("update post_emails set requested_at = ? where id = ? and changes() > 0")
      .bind(now, emailId),
    db.prepare(`${report} and e.id = ? and changes() > 0`).bind(emailId),
  ]);
  return email(result.results[0] ?? null);
}

type Snapshot = Pick<
  Post,
  | "id"
  | "uuid"
  | "title"
  | "slug"
  | "html"
  | "lexical"
  | "visibility"
  | "featureImage"
  | "featureImageAlt"
  | "showTitleAndFeatureImage"
  | "email_subject"
  | "custom_excerpt"
> & {
  publishedAt: string;
  status: "published";
  authors: { name: string }[];
  tiers: string[];
};

export interface Delivery {
  id: string;
  token: string;
  emailId: string;
  newsletterId: string;
  track_opens: boolean;
  track_clicks: boolean;
  attempt: number;
  post: Snapshot;
  member: {
    id: string;
    uuid: string;
    email: string;
    name: string | null;
    status: "paid" | "comped" | "free";
    tiers: string[];
  };
}

// Compile the same parameterized predicate as the count and snapshot.
// The binding batch also returns several differently shaped raw result sets.
function statement(db: D1Database, query: SQL) {
  const { sql, params } = new SQLiteAsyncDialect().sqlToQuery(query);
  return db.prepare(sql).bind(...params);
}

// Ghost's bulkEmail.resumeMaxAgeMs. Progress and provider backoff never
// refresh this deadline. Only a successful manual retry starts a new one.
const resumeMaxAgeMs = 86_400_000;

export async function claimDelivery(
  db: D1Database,
  emailId: string,
  now = Date.now(),
): Promise<Delivery | null> {
  // Audience is immutable. Look up live consent, suppression, address, tier
  // and publication status only inside the write transaction below.
  const audience = await db
    .prepare(`select audience from post_emails where id = ?
    and status in ('pending','submitting')`)
    .bind(emailId)
    .first<string>("audience");
  if (!audience) return null;
  const token = crypto.randomUUID();
  const selection: NewsletterAudience = JSON.parse(audience);
  const eligible = sql`exists (
    select 1 from member_profile join member_user u on u.id = member_profile.uuid
    join post_emails e on e.id = ${emailId}
    join newsletters n on n.id = e.newsletter_id
    where member_profile.uuid = newsletter_recipients.member_uuid
      and u.email = newsletter_recipients.address and n.slug = ${selection.newsletterSlug}
      and ${newsletterRecipients(selection)})`;
  const sendable = sql`exists (select 1 from post_emails e join posts p on p.id = e.post_id
    join newsletter_content c on c.email_id = e.id and c.uuid = p.uuid
    where e.id = ${emailId} and p.status = 'published'
      and e.requested_at >= ${now - resumeMaxAgeMs})`;
  const ready = sql`select id from newsletter_recipients where email_id = ${emailId}
    and status = 'pending' and due <= ${now} order by due`;
  const [, , , recipient, body] = await db.batch([
    // Never reclaim a provider request whose outcome is uncertain.
    db
      .prepare(`update newsletter_recipients set status = 'unknown', token = null, due = null
      where id in (select id from newsletter_recipients where email_id = ?
        and status = 'submitting' and due <= ? order by due limit 100)`)
      .bind(emailId, now),
    // Bound cleanup even when an entire audience has opted out. If every
    // candidate is excluded, the next queue turn will continue from here.
    statement(
      db,
      sql`update newsletter_recipients set due = null,
        status = case when ${sendable} then 'skipped' else 'failed' end
      where id in (${ready} limit 32) and (not ${sendable} or not ${eligible})`,
    ),
    statement(
      db,
      sql`update newsletter_recipients set status = 'submitting',
        attempt = attempt + 1, token = ${token}, due = ${now + 300_000}
      where id = (${ready} limit 1) and ${sendable} and ${eligible}`,
    ),
    statement(
      db,
      sql`select r.id, r.attempt, e.post_id, e.newsletter_id, e.authors, e.tiers, e.track_opens, e.track_clicks,
        member_profile.id as member_id, r.member_uuid, r.address, nullif(u.name, '') as name,
        ${recipientStatus} as status,
        (select json_group_array(distinct t.slug) from member_access a
          join tiers t on t.id = a.tier_id where a.member_uuid = r.member_uuid) as member_tiers
      from newsletter_recipients r join post_emails e on e.id = r.email_id
      join member_profile on member_profile.uuid = r.member_uuid
      join member_user u on u.id = r.member_uuid where r.token = ${token}`,
    ),
    db
      .prepare(`select c.uuid, c.title, c.slug, c.html, c.lexical, c.visibility,
      c.feature_image as featureImage, c.feature_image_alt as featureImageAlt,
      c.show_title_and_feature_image as showTitleAndFeatureImage, c.published_at as publishedAt,
      c.email_subject, c.custom_excerpt from newsletter_content c
      join newsletter_recipients r on r.email_id = c.email_id where r.token = ?`)
      .bind(token),
  ]);
  const row = recipient.results[0] as {
    id: string;
    attempt: number;
    post_id: string;
    newsletter_id: string;
    track_opens: number;
    track_clicks: number;
    authors: string;
    tiers: string;
    member_id: string;
    member_uuid: string;
    address: string;
    name: string | null;
    status: Delivery["member"]["status"];
    member_tiers: string;
  };
  if (!row) return null;
  const post = body.results[0] as Omit<Snapshot, "authors" | "tiers" | "id" | "status">;
  return {
    id: row.id,
    token,
    emailId,
    newsletterId: row.newsletter_id,
    track_opens: !!row.track_opens,
    track_clicks: !!row.track_clicks,
    attempt: row.attempt,
    post: {
      ...post,
      lexical: readLexical(post.lexical),
      id: row.post_id,
      status: "published",
      showTitleAndFeatureImage: !!post.showTitleAndFeatureImage,
      authors: JSON.parse(row.authors),
      tiers: JSON.parse(row.tiers),
    },
    member: {
      id: row.member_id,
      uuid: row.member_uuid,
      email: row.address,
      name: row.name,
      status: row.status,
      tiers: JSON.parse(row.member_tiers),
    },
  };
}

export async function finishDelivery(
  db: D1Database,
  delivery: Delivery,
  outcome: "submitted" | "failed" | "unknown" | "retry",
  now = Date.now(),
) {
  // Only known rejections can be retried. The attempt token prevents a
  // delayed response from overwriting another attempt or a terminal result.
  const retry = outcome === "retry" && delivery.attempt < 3;
  const status = retry ? "pending" : outcome === "retry" ? "failed" : outcome;
  const retryAfterSeconds = retry ? delivery.attempt * 5 : null;
  const due = retryAfterSeconds ? now + retryAfterSeconds * 1000 : null;
  const result = await db
    .prepare(`update newsletter_recipients set status = ?, due = ?, token = null
    where id = ? and token = ? and status = 'submitting' returning id`)
    .bind(status, due, delivery.id, delivery.token)
    .first();
  return result ? { retryAfterSeconds } : null;
}
