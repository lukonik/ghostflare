import { afterEach, beforeEach, expect, test } from "vitest";
import { analyticsPosts, createPostRepository, publicRevision } from "../src";
import { addAdminMember, listNewsletters } from "../src/members";
import {
  claimDelivery,
  finishDelivery,
  followNewsletterLink,
  getEmail,
  getNewsletterBasicStats,
  getNewsletterClickStats,
  getNewsletterStats,
  getPostEmail,
  newsletterLinks,
  recordEmailEvent,
  registerNewsletterLinks,
  retryEmail,
  type NewsletterSend,
} from "../src/newsletters";
import { content } from "./content";
import {
  databaseRuntime,
  migrate,
  migrateThroughAnalytics,
  migrateThroughAuthors,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let newsletter: NewsletterSend;
const when = "2026-01-10T12:00:00.000Z";
const first = "https://example.test/first";
const second = "https://example.test/second";

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrateThroughAnalytics(db);
  const [list] = await listNewsletters(db);
  newsletter = { id: list.id, filter: "all", audience: { newsletterSlug: list.slug } };
});

afterEach(async () => runtime.dispose());

async function upgrade(readers = 0) {
  await migrate(db, "0022_newsletter_performance.sql");
  for (let i = 0; i < readers; i++) {
    await addAdminMember(
      db,
      {
        email: "reader" + i + "@example.test",
        name: null,
        tiers: [],
        newsletters: [newsletter.id],
      },
      "owner",
    );
  }
}

async function send(id: string, publishedAt = when, body = content("Letter")) {
  const posts = createPostRepository(db);
  const draft = await posts.create({ id, slug: id, title: id, authorId: "owner", ...body });
  await posts.edit(id, draft.updatedAt, { status: "published", publishedAt, newsletter });
  return (await getPostEmail(db, id))!;
}

test("upgrades an accepted edition without claiming it had engagement tracking", async () => {
  await db.batch([
    db
      .prepare(`insert into post_emails (id, post_id, newsletter_id, status, requested_at, submitted_count)
      values ('old','post',?,'submitted',1,1)`)
      .bind(newsletter.id),
    db.prepare(`insert into newsletter_recipients (id,email_id,member_uuid,address,status,due)
      values ('recipient','old','gone','gone@example.test','submitted',null)`),
  ]);
  await upgrade();
  expect(await recordEmailEvent(db, "recipient", "opened", when)).toBe(false);
  expect(await recordEmailEvent(db, "recipient", "delivered", when)).toBe(true);
  expect(await getEmail(db, "old")).toMatchObject({
    email_count: 1,
    delivered_count: 1,
    track_opens: false,
    track_clicks: false,
    opened_count: 0,
    clicked_count: 0,
  });
});

test("counts each observation once across early callbacks, failed writes, replays and retries", async () => {
  await upgrade(2);
  const email = await send("news");
  const accepted = (await claimDelivery(db, email.id))!;
  const refused = (await claimDelivery(db, email.id))!;
  const revision = await publicRevision(db);
  const open = () => recordEmailEvent(db, accepted.id, "opened", when);
  expect(await open()).toBe("pending");
  await finishDelivery(db, accepted, "submitted");
  await finishDelivery(db, refused, "failed");
  expect(await recordEmailEvent(db, refused.id, "failed", when)).toBe(false);
  expect(await recordEmailEvent(db, "missing", "opened", when)).toBe(false);
  await db
    .prepare(`create trigger reject_aggregate before update of opened_count on post_emails
    begin select raise(abort, 'Aggregate unavailable'); end`)
    .run();
  await expect(open()).rejects.toThrow(/Aggregate unavailable/);
  expect(await getEmail(db, email.id)).toMatchObject({
    opened_count: 0,
    failed_count: 1,
    delivery_failed_count: 0,
  });
  await db.prepare("drop trigger reject_aggregate").run();
  expect((await Promise.all([open(), open()])).sort()).toEqual([false, true]);
  expect(await recordEmailEvent(db, accepted.id, "opened", "2025-01-01")).toBe(false);
  for (const type of ["delivered", "failed"] as const) {
    expect(await recordEmailEvent(db, accepted.id, type, when)).toBe(true);
    expect(await recordEmailEvent(db, accepted.id, type, when)).toBe(false);
  }
  expect(
    await db
      .prepare("select opened_at from newsletter_recipients where id=?")
      .bind(accepted.id)
      .first("opened_at"),
  ).toBe(when);
  expect(await retryEmail(db, email.id)).toMatchObject({
    failed_count: 0,
    delivery_failed_count: 1,
    opened_count: 1,
  });
  const retried = (await claimDelivery(db, email.id))!;
  expect(retried.id).toBe(refused.id);
  await finishDelivery(db, retried, "submitted");
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "submitted",
    email_count: 2,
    opened_count: 1,
    delivered_count: 1,
    delivery_failed_count: 1,
    failed_count: 0,
    can_retry: false,
  });
  expect(await retryEmail(db, email.id)).toBeNull();
  expect(await publicRevision(db)).toBe(revision);
});

test("counts distinct submitted members per placement and per edition independently", async () => {
  await upgrade(4);
  const email = await send("news");
  const options = { newsletter_id: newsletter.id, post_ids: ["news", ...Array(110).fill("other")] };
  expect(await getNewsletterClickStats(db, options)).toEqual({ data: [] });
  const jobs = await Promise.all(
    Array.from({ length: 4 }, async () => (await claimDelivery(db, email.id))!),
  );
  const [a, b, c, d] = jobs;
  const [links, same] = await Promise.all(
    [a, b].map((job) => registerNewsletterLinks(db, job, [first, second])),
  );
  expect(same).toEqual(links);
  expect(links.size).toBe(2);
  const one = links.get(0)!;
  const two = links.get(1)!;
  for (const job of jobs) await finishDelivery(db, job, job === d ? "failed" : "submitted");
  await followNewsletterLink(db, one, null);
  await followNewsletterLink(db, one, "unknown");
  expect(await followNewsletterLink(db, one, d.member.uuid)).toBe(first);
  expect(await followNewsletterLink(db, "missing", a.member.uuid)).toBeNull();
  expect(await getNewsletterClickStats(db, options)).toEqual({
    data: [{ post_id: "news", email_count: 4, total_clicks: 0, click_rate: 0 }],
  });
  for (const reader of [a, a, b])
    expect(await followNewsletterLink(db, one, reader.member.uuid)).toBe(first);
  expect(await followNewsletterLink(db, two, a.member.uuid)).toBe(second);
  for (const reader of [b, c]) await recordEmailEvent(db, reader.id, "opened", when);
  expect(await newsletterLinks(db)).toEqual([
    { id: one, from: "/r/" + one, to: first, post_id: "news", count: { clicks: 2 } },
    { id: two, from: "/r/" + two, to: second, post_id: "news", count: { clicks: 1 } },
  ]);
  expect(await getNewsletterClickStats(db, options)).toEqual({
    data: [{ post_id: "news", email_count: 4, total_clicks: 2, click_rate: 0.5 }],
  });
  const basic = {
    post_id: "news",
    post_title: "news",
    send_date: "2026-01-10 12:00:00",
    sent_to: 4,
    total_opens: 2,
    open_rate: 0.5,
  };
  expect(await getNewsletterBasicStats(db, options)).toEqual({ data: [basic] });
  expect(await getNewsletterBasicStats(db, { ...options, order: "click_rate DESC" })).toEqual({
    data: [{ ...basic, total_clicks: 2, click_rate: 0.5 }],
  });
  expect(await getNewsletterStats(db, options)).toEqual({
    data: [{ ...basic, total_clicks: 2, open_rate: 0, click_rate: 0 }],
  });
  expect(await getNewsletterClickStats(db, { ...options, newsletter_id: "different" })).toEqual({
    data: [],
  });
  expect(await getEmail(db, email.id)).toMatchObject({
    opened_count: 2,
    clicked_count: 2,
    delivered_count: 0,
  });
  expect(await analyticsPosts(db, { latest: 1 })).toMatchObject([
    { sentCount: 4, openedCount: 2, clickedCount: 2 },
  ]);
  await db.prepare("delete from member_user where id = ?").bind(a.member.uuid).run();
  expect(await followNewsletterLink(db, one, a.member.uuid)).toBe(first);
  expect(await getEmail(db, email.id)).toMatchObject({ clicked_count: 1 });
});

test("shares each repeated link across recipients while counting both placements separately", async () => {
  await upgrade(2);
  const email = await send("news");
  const a = (await claimDelivery(db, email.id))!;
  const b = (await claimDelivery(db, email.id))!;
  const [links, shifted] = await Promise.all([
    registerNewsletterLinks(db, a, [first, first]),
    registerNewsletterLinks(db, b, ["mailto:ignored@example.test", first, first]),
  ]);
  const one = links.get(0)!;
  const two = links.get(1)!;
  expect(one).not.toBe(two);
  expect(shifted).toEqual(
    new Map([
      [1, one],
      [2, two],
    ]),
  );
  for (const job of [a, b]) await finishDelivery(db, job, "submitted");
  for (const id of [one, two, two]) {
    expect(await followNewsletterLink(db, id, a.member.uuid)).toBe(first);
  }
  const rows = await newsletterLinks(db, "news");
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => [row.to, row.count.clicks])).toEqual([
    [first, 1],
    [first, 1],
  ]);
  expect(await getEmail(db, email.id)).toMatchObject({ clicked_count: 1 });
});

test("returns a resolved destination even when recording a click fails", async () => {
  await upgrade(1);
  const email = await send("news");
  const job = (await claimDelivery(db, email.id))!;
  const links = await registerNewsletterLinks(db, job, [first]);
  await finishDelivery(db, job, "submitted");
  await db
    .prepare(`create trigger reject_click before insert on newsletter_clicks
    begin select raise(abort, 'Click unavailable'); end`)
    .run();
  const follow = () => followNewsletterLink(db, links.get(0)!, job.member.uuid);
  expect(await follow()).toBe(first);
  expect(await getEmail(db, email.id)).toMatchObject({ clicked_count: 0 });
  await db.prepare("drop trigger reject_click").run();
  expect(await follow()).toBe(first);
  expect(await getEmail(db, email.id)).toMatchObject({ clicked_count: 1 });
});

test("rolls back registration, then tracks bounded destinations on a near-limit edition", async () => {
  await upgrade(1);
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const email = await send("news", when, large);
  const job = (await claimDelivery(db, email.id))!;
  expect(job).toMatchObject({ track_opens: true, track_clicks: true });
  await db
    .prepare(`create trigger reject_link before insert on newsletter_links when new.destination like '%second'
    begin select raise(abort, 'Unavailable'); end`)
    .run();
  await expect(registerNewsletterLinks(db, job, [first, second])).rejects.toThrow(/Unavailable/);
  expect(await newsletterLinks(db, "news")).toEqual([]);
  await db.prepare("drop trigger reject_link").run();
  const urls = Array.from({ length: 201 }, (_, i) => first + i + "岸".repeat(1950));
  const links = await registerNewsletterLinks(db, job, [
    "javascript:alert(0)",
    "https://u:p@example.test/",
    first + "1".repeat(2000),
    ...urls,
  ]);
  expect([...links.keys()]).toEqual(Array.from({ length: 200 }, (_, i) => i + 3));
  expect(await followNewsletterLink(db, links.get(202)!, null)).toBe(urls[199]);
  await finishDelivery(db, job, "submitted");
  expect((await registerNewsletterLinks(db, job, [second])).size).toBe(0);
  expect(await getNewsletterBasicStats(db, { newsletter_id: newsletter.id })).toMatchObject({
    data: [{ sent_to: 1 }],
  });
});

test("pages tied sends by observed cursor and respects local-day boundaries", async () => {
  await upgrade();
  for (const id of ["a", "c", "b"]) await send(id);
  await send("before", "2026-01-10T02:59:59.000Z");
  await send("start", "2026-01-10T03:00:00.000Z");
  await send("end", "2026-01-11T02:59:59.000Z");
  await send("after", "2026-01-11T03:00:00.000Z");
  const query = {
    newsletter_id: newsletter.id,
    page: 1,
    limit: 2,
    date_from: "2026-01-10",
    date_to: "2026-01-10",
    timezone: "America/Sao_Paulo",
  };
  const first = await getNewsletterBasicStats(db, query);
  expect(first.data.map((r) => r.post_id)).toEqual(["end", "c"]);
  expect(first.meta?.pagination).toEqual({ page: 1, limit: 2, next: 2 });
  await db.prepare("delete from posts where id = 'c'").run();
  const next = await getNewsletterBasicStats(db, {
    ...query,
    page: 2,
    after_id: "c",
    after_date: first.data[1].send_date,
  });
  expect(next.data.map((r) => r.post_id)).toEqual(["b", "a"]);
  const last = await getNewsletterBasicStats(db, {
    ...query,
    page: 3,
    after_id: "a",
    after_date: next.data[1].send_date,
  });
  expect(last.data).toMatchObject([{ post_id: "start", sent_to: 0, open_rate: 0 }]);
  expect(last.meta?.pagination.next).toBeNull();
  await expect(getNewsletterBasicStats(db, { ...query, page: 2 })).rejects.toThrow(/cursor/);
  await expect(getNewsletterBasicStats(db, { ...query, order: "click_rate desc" })).rejects.toThrow(
    /date-ordered/i,
  );
  expect(await getNewsletterStats(db, { ...query, order: "date bad" })).toEqual({ data: [] });
});

test("propagates failures for paginated and strict reports, keeping optional reads empty", async () => {
  await upgrade();
  const options = { newsletter_id: newsletter.id, post_ids: "hello, world" };
  await db.prepare("drop table newsletter_content").run();
  expect(await getNewsletterClickStats(db, options)).toEqual({ data: [] });
  await expect(getNewsletterClickStats(db, { ...options, fail_on_error: "true" })).rejects.toThrow(
    /newsletter_content/,
  );
  expect(await getNewsletterBasicStats(db, options)).toEqual({ data: [] });
  await expect(getNewsletterBasicStats(db, { ...options, page: 1 })).rejects.toThrow(
    /newsletter_content/,
  );
});
