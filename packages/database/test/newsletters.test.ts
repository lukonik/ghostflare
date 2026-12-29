import { afterEach, beforeEach, expect, test } from "vitest";
import {
  addTier,
  createPostRepository,
  listTiers,
  publicRevision,
  publishDue,
  setMemberTiers,
} from "../src";
import {
  addAdminMember,
  addNewsletter,
  browseMembers,
  editMember,
  listNewsletters,
  newsletterDirectory,
  type MemberSubscriptionFilter,
} from "../src/members";
import {
  claimDelivery,
  dueEmails,
  finishDelivery,
  getEmail,
  getPostEmail,
  getPostEmails,
  getScheduledNewsletters,
  hasDueDelivery,
  retryEmail,
  type NewsletterSend,
} from "../src/newsletters";
import { content } from "./content";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;
let newsletter: NewsletterSend;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  posts = createPostRepository(db);
  const [letter] = await listNewsletters(db);
  newsletter = { id: letter.id, filter: "all", audience: { newsletterSlug: letter.slug } };
});

afterEach(async () => runtime.dispose());

const draft = {
  id: "post",
  title: "Newsletter",
  slug: "newsletter",
  authorId: "owner",
  ...content("Original"),
};

async function reader(name: string, tiers: string[] = [], newsletters?: string[]) {
  return (await addAdminMember(
    db,
    { name, email: `${name}@example.test`, tiers, newsletters },
    "owner",
  ))!;
}

async function publish() {
  const post = await posts.create(draft);
  await posts.edit(post.id, post.updatedAt, { status: "published", newsletter });
  return (await getPostEmail(db, post.id))!;
}

const deadline = Date.parse("2030-05-04T09:00:00Z");
const schedule = { status: "scheduled", publishedAt: new Date(deadline).toISOString() } as const;

test("scheduled mail uses the last saved body and current subscribers once across simultaneous ticks", async () => {
  const leaving = await reader("leaving");
  const saved = await posts.create(draft);
  const plan = () =>
    posts.edit(saved.id, saved.updatedAt, {
      ...schedule,
      newsletter,
      revisionAuthorId: "owner",
    });
  const planned = (await plan())!;
  expect(await plan()).toBeNull();
  expect((await getScheduledNewsletters(db, [saved.id])).get(saved.id)?.id).toBe(newsletter.id);
  expect((await newsletterDirectory(db))[0].count).toEqual({ active_members: 1, posts: 1 });
  expect(await getPostEmail(db, saved.id)).toBeNull();
  expect(await dueEmails(db)).toEqual([]);
  await editMember(db, leaving.uuid, { newsletters: [] });
  const joined = await reader("joined");
  const latest = content("Later crossing");
  const edited = (await posts.edit(saved.id, planned.updatedAt, {
    ...latest,
    email_subject: "Revised timetable",
  }))!;
  expect(await publishDue(db, deadline - 1)).toBe(0);
  expect(await getPostEmail(db, saved.id)).toBeNull();
  const changes: object[] = [];
  const tick = () =>
    publishDue(db, deadline, async (entries) => {
      changes.push(...entries);
    });
  expect((await Promise.all([tick(), tick()])).sort()).toEqual([0, 1]);
  expect(await tick()).toBe(0);
  expect(changes).toEqual([
    {
      id: saved.id,
      previousUpdatedAt: edited.updatedAt,
      updatedAt: schedule.publishedAt,
    },
  ]);
  expect((await getScheduledNewsletters(db, [saved.id])).size).toBe(0);
  const email = (await getPostEmail(db, saved.id))!;
  expect(email).toMatchObject({
    newsletter_id: newsletter.id,
    recipient_filter: "all",
    status: "pending",
    email_count: 1,
    subject: "Revised timetable",
  });
  expect(await dueEmails(db)).toEqual([email.id]);
  const job = (await claimDelivery(db, email.id, deadline))!;
  expect(job.post).toMatchObject({ ...latest, publishedAt: schedule.publishedAt });
  expect(job.member.uuid).toBe(joined.uuid);
  await finishDelivery(db, job, "submitted");
  expect(await tick()).toBe(0);
  expect(await claimDelivery(db, email.id, deadline)).toBeNull();
});

test("a failed scheduled audience rolls back its publication and retries independently of web posts", async () => {
  const saved = await posts.create(draft);
  await reader("early");
  const planned = await posts.edit(saved.id, saved.updatedAt, { ...schedule, newsletter });
  const web = await posts.create({ ...draft, id: "web", slug: "web", ...schedule });
  await db
    .prepare(`create trigger fail_schedule before insert on newsletter_recipients
    begin select raise(abort, 'Recipient failed'); end`)
    .run();
  await expect(publishDue(db, deadline)).rejects.toThrow(
    "Could not publish a scheduled newsletter",
  );
  expect(await posts.findById(saved.id)).toEqual(planned);
  expect(await posts.findPublicById(saved.id)).toBeNull();
  expect(await posts.findPublicById(web.id)).toMatchObject({ id: web.id });
  expect(await getPostEmail(db, saved.id)).toBeNull();
  expect(await dueEmails(db)).toEqual([]);
  expect((await getScheduledNewsletters(db, [saved.id])).get(saved.id)?.id).toBe(newsletter.id);
  await db.prepare("drop trigger fail_schedule").run();
  expect(await publishDue(db, deadline + 60_000)).toBe(1);
  expect(await getPostEmail(db, saved.id)).toMatchObject({ email_count: 1 });
  expect(await getPostEmail(db, web.id)).toBeNull();
  expect(await posts.findPublicById(saved.id)).toMatchObject({ publishedAt: schedule.publishedAt });
});

test("saved newsletter selection follows the schedule and cannot widen a segment or survive cancellation", async () => {
  const saved = await posts.create(draft);
  await expect(
    posts.edit(saved.id, saved.updatedAt, {
      ...schedule,
      newsletter: { ...newsletter, filter: "status:free" },
    }),
  ).rejects.toThrow("default newsletter audience");
  expect(await posts.findById(saved.id)).toEqual(saved);
  const planned = (await posts.edit(saved.id, saved.updatedAt, { ...schedule, newsletter }))!;
  const canceled = (await posts.edit(saved.id, planned.updatedAt, { status: "draft" }))!;
  expect((await getScheduledNewsletters(db, [saved.id])).size).toBe(0);
  const again = (await posts.edit(saved.id, canceled.updatedAt, { ...schedule, newsletter }))!;
  const selection = (await getScheduledNewsletters(db, [saved.id])).get(saved.id)!;
  await posts.edit(saved.id, again.updatedAt, {
    status: "published",
    publishedAt: null,
    newsletter: selection,
    publisherId: "owner",
  });
  expect(await getPostEmail(db, saved.id)).toMatchObject({
    newsletter_id: newsletter.id,
    status: "submitted",
    email_count: 0,
  });
  expect(await publishDue(db, deadline)).toBe(0);
});

test("settings counts active subscriptions per list and existing posts independently of delivery attempts", async () => {
  const other = await addNewsletter(
    db,
    {
      name: "Weekly",
      slug: "weekly",
      description: null,
      subscribe_on_signup: false,
    },
    "owner",
  );
  if (!other) throw new Error("Missing newsletter");
  const both = await reader("both", [], [newsletter.id, other.id]);
  const disabled = await reader("disabled", [], [newsletter.id]);
  const weekly = await reader("weekly", [], [other.id]);
  const none = await reader("none", [], []);
  await db
    .prepare("update member_profile set email_disabled = 1 where uuid = ?")
    .bind(disabled.uuid)
    .run();
  const eligible = () => browseMembers(db, { limit: 1, offset: 0, activeSubscribers: true });
  expect((await eligible()).total).toBe(2);
  async function directory(
    subscription: MemberSubscriptionFilter,
    expected: readonly { uuid: string }[],
  ) {
    const { total, members } = await browseMembers(db, {
      subscription,
      order: "email asc",
      limit: 4,
      offset: 0,
    });
    expect(total).toBe(expected.length);
    expect(members.map(({ uuid }) => uuid)).toEqual(expected.map(({ uuid }) => uuid));
  }
  // A disabled reader is excluded from the selected list even with a saved association.
  for (const [slug, exclude, expected] of [
    [newsletter.audience.newsletterSlug, false, [both]],
    [newsletter.audience.newsletterSlug, true, [disabled, none, weekly]],
    [other.slug, false, [both, weekly]],
    [other.slug, true, [disabled, none]],
  ] as const) {
    await directory({ value: "newsletter", slug, exclude }, expected);
  }
  await publish();
  await db.prepare("update newsletters set status = 'archived' where id = ?").bind(other.id).run();
  expect(
    await newsletterDirectory(db, undefined, ["members", "active_members", "posts"]),
  ).toMatchObject([
    { id: newsletter.id, count: { members: 2, active_members: 1, posts: 1 } },
    { id: other.id, status: "archived", count: { members: 2, active_members: 2, posts: 0 } },
  ]);
  expect((await newsletterDirectory(db, undefined, ["posts"])).map((row) => row.count)).toEqual([
    { posts: 1 },
    { posts: 0 },
  ]);
  expect(await eligible()).toMatchObject({ total: 1, members: [{ uuid: both.uuid }] });
  // An archived-only association counts as no active choice. Having both still counts once.
  for (const [value, exclude, expected] of [
    ["subscribed", false, [both]],
    ["subscribed", true, [disabled, none, weekly]],
    ["unsubscribed", false, [none, weekly]],
    ["unsubscribed", true, [both, disabled]],
  ] as const) {
    await directory({ value, exclude }, expected);
  }
  expect(await listNewsletters(db)).toMatchObject([{ id: newsletter.id }]);
  await db.prepare("delete from posts where id = ?").bind(draft.id).run();
  expect((await newsletterDirectory(db))[0].count.posts).toBe(0);
});

test("rolls back recipient and newsletter errors, then recovers the single winning send before enqueue", async () => {
  const saved = await posts.create(draft);
  await reader("a");
  const revision = await publicRevision(db);
  const send = () => posts.edit(saved.id, saved.updatedAt, { status: "published", newsletter });
  await db.prepare("update newsletters set status = 'archived'").run();
  await expect(send()).rejects.toThrow();
  await db.prepare("update newsletters set status = 'active'").run();
  await db
    .prepare(`create trigger fail_audience before insert on newsletter_recipients
    begin select raise(abort, 'Audience unavailable'); end`)
    .run();
  await expect(send()).rejects.toThrow(/Audience unavailable/);
  expect(await posts.findById(saved.id)).toEqual(saved);
  expect(await publicRevision(db)).toBe(revision);
  expect(await getPostEmail(db, saved.id)).toBeNull();
  expect(await db.prepare("select * from newsletter_content").first()).toBeNull();
  await db.prepare("drop trigger fail_audience").run();
  expect((await Promise.all([send(), send()])).filter(Boolean)).toHaveLength(1);
  const email = (await getPostEmail(db, saved.id))!;
  expect(email).toMatchObject({
    status: "pending",
    subject: draft.title,
    email_count: 1,
    preflight_email_count: 1,
  });
  expect(await dueEmails(db)).toEqual([email.id]);
  expect(await getPostEmails(db, [saved.id, ...Array(110).fill("missing")])).toEqual(
    new Map([[saved.id, email]]),
  );
  const jobs = (
    await Promise.all([claimDelivery(db, email.id), claimDelivery(db, email.id)])
  ).filter(Boolean);
  expect(jobs).toHaveLength(1);
  expect(await hasDueDelivery(db, email.id)).toBe(false);
  await finishDelivery(db, jobs[0]!, "submitted");
  expect(await getEmail(db, email.id)).toMatchObject({ status: "submitted", submitted_count: 1 });
  expect(await dueEmails(db)).toEqual([]);
  const post = (await posts.findById(saved.id))!;
  const draftAgain = (await posts.edit(saved.id, post.updatedAt, { status: "draft" }))!;
  await posts.edit(saved.id, draftAgain.updatedAt, { status: "published", newsletter });
  expect(await getPostEmail(db, saved.id)).toMatchObject({ id: email.id, status: "submitted" });
  expect(await claimDelivery(db, email.id)).toBeNull();
});

test.each([1140, 1160])("freezes %i paragraphs and rechecks access", async (count) => {
  const [, original] = await listTiers(db);
  const tier = (await addTier(db, { name: "Beacon", currency: "USD" }, "owner"))!;
  const member = await reader("B", [tier.id]);
  await reader("A");
  const saved = await posts.create({ ...draft, visibility: "tiers", tiers: [original.id] });
  const large = content("Šibenik ⛴ ".repeat(60), count);
  const published = (await posts.edit(saved.id, saved.updatedAt, {
    ...large,
    authorIds: ["writer", "owner"],
    visibility: "tiers",
    tiers: [tier.id],
    email_subject: "Morning news",
    status: "published",
    newsletter,
  }))!;
  const email = (await getPostEmail(db, saved.id))!;
  expect(email).toMatchObject({ subject: "Morning news", preflight_email_count: 2 });
  await posts.edit(saved.id, published.updatedAt, {
    ...content("Later"),
    email_subject: "Updated",
    authorIds: ["owner"],
    tiers: [original.id],
  });
  await setMemberTiers(db, member.id, [], "owner");
  const job = (await claimDelivery(db, email.id))!;
  expect(job.post).toMatchObject({
    ...large,
    uuid: saved.uuid,
    email_subject: "Morning news",
    authors: [{ name: "Writer" }, { name: "Owner Name" }],
    tiers: [tier.slug],
    visibility: "tiers",
  });
  await finishDelivery(db, job, "submitted");
  const other = (await claimDelivery(db, email.id))!;
  expect([job.member.status, other.member.status]).toEqual(["free", "free"]);
  expect([job.member.name, other.member.name].sort()).toEqual(["A", "B"]);
  expect(other.post).toEqual(job.post);
});

test("only the original eligible audience can be claimed, even after preference, address or suppression changes", async () => {
  const [, paid] = await listTiers(db);
  newsletter.filter = `status:-free,tier:'${paid.slug}'`;
  newsletter.audience.segments = ["nonFree", { tierSlug: paid.slug }];
  const eligible = await reader("eligible", [paid.id]);
  const leave = await reader("leave", [paid.id]);
  const denied = await reader("denied", [paid.id]);
  const removed = await reader("removed", [paid.id]);
  const changed = await reader("changed", [paid.id]);
  await reader("free");
  await reader("optout", [paid.id], []);
  const email = await publish();
  expect(email).toMatchObject({ email_count: 5, recipient_filter: newsletter.filter });
  await reader("late", [paid.id]);
  await editMember(db, leave.uuid, { subscribed: false });
  await setMemberTiers(db, removed.id, [], "owner");
  await db
    .prepare("update member_profile set email_disabled = 1 where id = ?")
    .bind(denied.id)
    .run();
  await db
    .prepare("update member_user set email = 'new@example.test' where id = ?")
    .bind(changed.uuid)
    .run();
  const job = (await claimDelivery(db, email.id))!;
  expect(job.member).toEqual({
    id: eligible.id,
    uuid: eligible.uuid,
    email: eligible.email,
    name: eligible.name,
    status: "comped",
    tiers: [paid.slug],
  });
  await finishDelivery(db, job, "submitted");
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "submitted",
    preflight_email_count: 5,
    submitted_count: 1,
    email_count: 1,
    skipped_count: 4,
  });
  expect(await claimDelivery(db, email.id)).toBeNull();
});

test("partial failure retries only rejected recipients and stale acknowledgements cannot win", async () => {
  for (const name of ["a", "b", "c"]) await reader(name);
  const email = await publish();
  const [first, second, third] = await Promise.all(
    [1, 2, 3].map(async () => (await claimDelivery(db, email.id))!),
  );
  expect(new Set([first.member.email, second.member.email, third.member.email]).size).toBe(3);
  await finishDelivery(db, first, "submitted");
  await finishDelivery(db, second, "failed");
  expect(await retryEmail(db, email.id)).toBeNull();
  await finishDelivery(db, third, "failed");
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "failed",
    submitted_count: 1,
    failed_count: 2,
    can_retry: true,
  });
  const winners = (await Promise.all([retryEmail(db, email.id), retryEmail(db, email.id)])).filter(
    Boolean,
  );
  expect(winners).toHaveLength(1);
  expect(winners[0]).toMatchObject({
    status: "pending",
    submitted_count: 1,
    failed_count: 0,
    can_retry: false,
  });
  await editMember(db, third.member.uuid, { subscribed: false });
  const retried = (await claimDelivery(db, email.id))!;
  expect(retried.id).toBe(second.id);
  expect(retried.token).not.toBe(second.token);
  expect(await finishDelivery(db, second, "unknown")).toBeNull();
  await finishDelivery(db, retried, "submitted");
  expect(await finishDelivery(db, retried, "failed")).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "submitted",
    email_count: 2,
    submitted_count: 2,
    preflight_email_count: 3,
    skipped_count: 1,
    failed_count: 0,
    can_retry: false,
  });
  expect(await retryEmail(db, email.id)).toBeNull();
  expect(await dueEmails(db)).toEqual([]);
});

test("known temporary refusals back off and stop after three attempts", async () => {
  await reader("a");
  const email = await publish();
  let now = Date.now();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const job = (await claimDelivery(db, email.id, now))!;
    expect(job.attempt).toBe(attempt);
    expect(await finishDelivery(db, job, "retry", now)).toEqual({
      retryAfterSeconds: attempt < 3 ? attempt * 5 : null,
    });
    now += attempt * 5000;
    expect(await dueEmails(db, now - 1)).toEqual([]);
    expect(await claimDelivery(db, email.id, now - 1)).toBeNull();
  }
  expect(await dueEmails(db, now)).toEqual([]);
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "failed",
    failed_count: 1,
    can_retry: true,
  });
});

test("an interrupted acceptance and an explicit unknown both block retry without resubmitting", async () => {
  for (const name of ["a", "b", "c"]) await reader(name);
  const email = await publish();
  const now = Date.now();
  const requests = new Set<string>();
  const accepted = (await claimDelivery(db, email.id, now))!;
  requests.add(accepted.id);
  // Simulate a worker dying before recording the receipt.
  const refused = (await claimDelivery(db, email.id, now))!;
  await finishDelivery(db, refused, "failed");
  const uncertain = (await claimDelivery(db, email.id, now))!;
  await finishDelivery(db, uncertain, "unknown");
  expect(await dueEmails(db, now + 299999)).toEqual([]);
  expect(await dueEmails(db, now + 300000)).toEqual([email.id]);
  const replay = await claimDelivery(db, email.id, now + 300000);
  if (replay) requests.add(replay.id);
  expect(replay).toBeNull();
  expect(requests.size).toBe(1);
  expect(await finishDelivery(db, accepted, "submitted")).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "failed",
    failed_count: 1,
    unknown_count: 2,
    submitted_count: 0,
    can_retry: false,
  });
  expect(await retryEmail(db, email.id)).toBeNull();
  expect(await dueEmails(db, now + 300001)).toEqual([]);
});

test("withdrawal stops pending work and prevents manual retry until republished", async () => {
  await reader("a");
  const email = await publish();
  const saved = (await posts.findById(draft.id))!;
  const withdrawn = (await posts.edit(saved.id, saved.updatedAt, { status: "draft" }))!;
  expect(await claimDelivery(db, email.id)).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({ status: "failed", can_retry: false });
  expect(await retryEmail(db, email.id)).toBeNull();
  expect(await dueEmails(db)).toEqual([]);
  await posts.edit(saved.id, withdrawn.updatedAt, { status: "published" });
  expect(await retryEmail(db, email.id)).toMatchObject({ id: email.id, status: "pending" });
});

test("a zero audience completes without a wake-up, and bulk opt-outs drain in bounded steps", async () => {
  const empty = await publish();
  expect(empty).toMatchObject({ status: "submitted", email_count: 0 });
  expect(await dueEmails(db)).toEqual([]);
  await db.batch([
    db
      .prepare(`insert into member_user (id,name,email,created_at,updated_at)
      select 'user'||key,'Name','reader'||key||'@example.test',1,1 from json_each(?)`)
      .bind(JSON.stringify(Array(105).fill(null))),
    db
      .prepare("insert into member_newsletters select uuid, ? from member_profile")
      .bind(newsletter.id),
  ]);
  const second = await posts.create({ ...draft, id: "other", slug: "other" });
  await posts.edit(second.id, second.updatedAt, { status: "published", newsletter });
  const email = (await getPostEmail(db, second.id))!;
  expect(email.email_count).toBe(105);
  await db.prepare("delete from member_newsletters").run();
  for (const count of [32, 64, 96, 105]) {
    expect(await hasDueDelivery(db, email.id)).toBe(true);
    expect(await claimDelivery(db, email.id)).toBeNull();
    expect((await getEmail(db, email.id))?.skipped_count).toBe(count);
  }
  expect(await dueEmails(db)).toEqual([]);
  expect(await getEmail(db, email.id)).toMatchObject({ status: "submitted", email_count: 0 });
});

test("reusing the newsletter slug cannot redirect consent to another publication list", async () => {
  const member = await reader("a");
  const email = await publish();
  await db.batch([
    db.prepare("update newsletters set slug='renamed' where id=?").bind(newsletter.id),
    db
      .prepare(
        `insert into newsletters (id, uuid, name, slug) values ('other','uuid','New list',?)`,
      )
      .bind(newsletter.audience.newsletterSlug),
  ]);
  await editMember(db, member.uuid, { newsletters: ["other"] });
  expect(await claimDelivery(db, email.id)).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "submitted",
    email_count: 0,
    skipped_count: 1,
  });
});

test("deleting a post preserves recipients and in-flight tokens but fails unclaimed work", async () => {
  for (const name of ["a", "b", "c"]) await reader(name);
  const email = await publish();
  const accepted = (await claimDelivery(db, email.id))!;
  await finishDelivery(db, accepted, "submitted");
  const active = (await claimDelivery(db, email.id))!;
  const parent = (await posts.findById(email.post_id))!;
  expect(await posts.remove(parent.id, parent.updatedAt)).toEqual({ id: parent.id });
  expect(await getEmail(db, email.id)).toMatchObject({ submitted_count: 1, status: "submitting" });
  expect(await claimDelivery(db, email.id)).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({ failed_count: 1, status: "submitting" });
  expect(await finishDelivery(db, active, "submitted")).toBeTruthy();
  expect(await getEmail(db, email.id)).toMatchObject({
    submitted_count: 2,
    failed_count: 1,
    status: "failed",
    can_retry: false,
  });
  expect(
    await db
      .prepare("select attempt, status from newsletter_recipients where id = ?")
      .bind(accepted.id)
      .first(),
  ).toEqual({ attempt: 1, status: "submitted" });
  expect(await retryEmail(db, email.id)).toBeNull();
  expect(await dueEmails(db)).toEqual([]);
  // Even a new post using the same external ID cannot authorize this send.
  await posts.create(draft, "owner");
  expect(await retryEmail(db, email.id)).toBeNull();
});

test("stale work fails after provider downtime, only an explicit retry refreshes the 24-hour deadline", async () => {
  await reader("a");
  const email = await publish();
  const day = 86_400_000;
  const expired = Date.parse(email.created_at) + day + 1;
  expect(await dueEmails(db, expired)).toEqual([email.id]);
  expect(await claimDelivery(db, email.id, expired)).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "failed",
    failed_count: 1,
    can_retry: true,
  });
  expect(await dueEmails(db, expired)).toEqual([]);
  const retryAt = expired + 1;
  expect(await retryEmail(db, email.id, retryAt)).toMatchObject({
    status: "pending",
    created_at: email.created_at,
  });
  // Exactly 24 hours is valid. A delayed provider retry beyond the same
  // cutoff needs a new editorial decision.
  const job = (await claimDelivery(db, email.id, retryAt + day))!;
  expect(job.attempt).toBe(1);
  await finishDelivery(db, job, "retry", retryAt + day);
  expect(await claimDelivery(db, email.id, retryAt + day + 5000)).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({ status: "failed", can_retry: true });
  await retryEmail(db, email.id, retryAt + day + 6000);
  const last = (await claimDelivery(db, email.id, retryAt + day + 6001))!;
  expect(last.id).toBe(job.id);
  await finishDelivery(db, last, "submitted");
  expect(await getEmail(db, email.id)).toMatchObject({ status: "submitted", submitted_count: 1 });
});

test("an abandoned provider claim stays unknown when the remaining audience expires", async () => {
  await reader("a");
  await reader("b");
  const email = await publish();
  const created = Date.parse(email.created_at);
  const job = (await claimDelivery(db, email.id, created))!;
  const stale = created + 86_400_001;
  expect(await claimDelivery(db, email.id, stale)).toBeNull();
  expect(await getEmail(db, email.id)).toMatchObject({
    status: "failed",
    unknown_count: 1,
    failed_count: 1,
    can_retry: false,
  });
  expect(await finishDelivery(db, job, "submitted", stale)).toBeNull();
  expect(await retryEmail(db, email.id, stale)).toBeNull();
  expect(await dueEmails(db, stale)).toEqual([]);
});
