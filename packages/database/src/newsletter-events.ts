import type { D1Database } from "@cloudflare/workers-types";
import type { Delivery } from "./newsletters";

// As in Ghost's sequential NewsletterEmailEventStorage, these are three
// independent first observations. Only permanent failures reach this path.
export async function recordEmailEvent(
  db: D1Database,
  recipientId: string,
  type: "delivered" | "opened" | "failed",
  at: string,
): Promise<boolean | "pending"> {
  const columns = { delivered: "delivered_at", opened: "opened_at", failed: "failed_at" };
  if (!Object.hasOwn(columns, type) || !Number.isFinite(Date.parse(at))) return false;
  const column = columns[type];
  // A provider callback may race the acceptance receipt. Check in the same
  // transaction so the caller can request replay without losing that event.
  const [changed, pending] = await db.batch([
    db
      .prepare(`update newsletter_recipients set ${column} = ?
      where id = ? and status = 'submitted' and ${column} is null
        and (? != 'opened' or exists (select 1 from post_emails e
          where e.id = newsletter_recipients.email_id and e.track_opens = 1))
      returning id`)
      .bind(new Date(at).toISOString(), recipientId, type),
    db
      .prepare("select 1 from newsletter_recipients where id = ? and status = 'submitting'")
      .bind(recipientId),
  ]);
  return pending.results.length ? "pending" : changed.results.length > 0;
}

// Only the renderer supplies destinations, before member-specific substitutions.
// Keep a single JSON binding below D1's row limit even for escaped Unicode.
export async function registerNewsletterLinks(db: D1Database, delivery: Delivery, urls: string[]) {
  // Repeated anchors pointing to one URL have distinct redirects. Reuse
  // them across recipients even when unrelated links change position.
  const occurrences = new Map<string, number>();
  const placements = [];
  for (const [index, url] of urls.entries()) {
    if (url.length > 2000 || !URL.canParse(url)) continue;
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password)
      continue;
    const occurrence = (occurrences.get(url) ?? 0) + 1;
    occurrences.set(url, occurrence);
    placements.push({ index, url, occurrence });
    if (placements.length === 200) break;
  }
  if (!placements.length || !delivery.track_clicks) return new Map<number, string>();
  const input = JSON.stringify(placements);
  const [, rows] = await db.batch<{ id: string; position: number }>([
    db
      .prepare(`insert into newsletter_links (email_id, destination, occurrence)
      select e.id, j.value ->> 'url', j.value ->> 'occurrence' from newsletter_recipients r
      join post_emails e on e.id = r.email_id, json_each(?) j
      where r.id = ? and r.token = ? and e.id = ? and e.track_clicks = 1
      on conflict (email_id, destination, occurrence) do nothing`)
      .bind(input, delivery.id, delivery.token, delivery.emailId),
    db
      .prepare(`select l.id, j.value ->> 'index' as position
      from json_each(?) j cross join newsletter_links l
      where l.email_id = ? and l.destination = j.value ->> 'url' and l.occurrence = j.value ->> 'occurrence'
      and exists (select 1 from newsletter_recipients where id = ? and token = ? and email_id = ?)`)
      .bind(input, delivery.emailId, delivery.id, delivery.token, delivery.emailId),
  ]);
  return new Map(rows.results.map((row) => [row.position, row.id]));
}

export async function followNewsletterLink(db: D1Database, id: string, memberUuid: string | null) {
  const destination = await db
    .prepare("select destination from newsletter_links where id = ?")
    .bind(id)
    .first<string>("destination");
  // The redirect remains usable for HEAD, forwarded mail and deleted members.
  if (destination && memberUuid) {
    try {
      await db
        .prepare(`insert into newsletter_clicks (link_id, member_uuid)
      select l.id, r.member_uuid from newsletter_links l
      join newsletter_recipients r on r.email_id = l.email_id
      join member_profile m on m.uuid = r.member_uuid
      where l.id = ? and r.member_uuid = ? and r.status = 'submitted'
      on conflict (link_id, member_uuid) do nothing`)
        .bind(id, memberUuid)
        .run();
    } catch {
      // An analytics failure must not break an already resolved link.
      // D1 errors can contain member identifiers, so omit the details.
    }
  }
  return destination;
}

export async function newsletterLinks(db: D1Database, postId?: string) {
  const { results } = await db
    .prepare(`select l.id, l.destination, e.post_id, count(c.member_uuid) as clicks
    from post_emails e join newsletter_links l on l.email_id = e.id
    join newsletter_content n on n.email_id = e.id
    join posts p on p.id = e.post_id and p.uuid = n.uuid
    left join newsletter_clicks c on c.link_id = l.id
    where (? is null or e.post_id = ?) group by l.id order by clicks desc, l.destination desc`)
    .bind(postId ?? null, postId ?? null)
    .all<{ id: string; destination: string; post_id: string; clicks: number }>();
  return results.map(({ id, destination, post_id, clicks }) => ({
    id,
    from: "/r/" + id,
    to: destination,
    post_id,
    count: { clicks },
  }));
}
