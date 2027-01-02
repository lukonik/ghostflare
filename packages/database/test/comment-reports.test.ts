import { afterEach, beforeEach, expect, test } from "vitest";
import { createPostRepository, listTiers, setMemberTiers } from "../src";
import { createCommentRepository } from "../src/comments";
import { addAdminMember, setMemberCommenting } from "../src/members";
import { adminPublicationSettings, updatePublicationSettings } from "../src/staff";
import { content } from "./content";
import {
  databaseRuntime,
  migrate,
  migrateThroughAuthors,
  migrateThroughSchedules,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const page = { limit: 15, offset: 0 };
const upgrade = () => migrate(db, "0033_comment_reports.sql");
const member = async (name: string) =>
  (await addAdminMember(db, { name, email: name + "@example.test", tiers: [] }, "owner"))!;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrateThroughSchedules(db);
  await db.prepare("insert into publication (id,title) values (1,'Harbor')").run();
  await createPostRepository(db).create(
    { id: "pier", slug: "pier", authorId: "owner", title: "Pier", ...content("Tide") },
    "owner",
  );
});

afterEach(async () => runtime.dispose());

test("an interrupted upgrade retries without losing anonymous reports or inventing times", async () => {
  const comments = createCommentRepository(db);
  const reporter = await member("Dana");
  const author = await member("Cody");
  const question = await comments.add(reporter.id, { postId: "pier", html: "Question" });
  const { id } = await comments.add(author.id, { parentId: question.id, html: "Answer" });
  await comments.report(reporter.id, id);
  await db
    .prepare(`with recursive former(i) as (values(1) union all select i+1 from former where i<256)
    insert into comment_reports (comment_id, member_id) select ?, null from former`)
    .bind(id)
    .run();
  await db
    .prepare("create index newsletter_recipient_member on newsletter_recipients(member_uuid)")
    .run();
  await expect(upgrade()).rejects.toThrow(/already exists/);
  expect(await db.prepare("select count(*) as n from comment_reports").first("n")).toBe(257);
  await db.prepare("drop index newsletter_recipient_member").run();
  await upgrade();
  const before = await comments.reports("owner", id, { limit: 300, offset: 0 });
  expect(before.total).toBe(257);
  expect(new Set(before.rows.map((row) => row.id)).size).toBe(257);
  expect(before.rows.every((row) => row.created_at === null && row.updated_at === null)).toBe(true);
  expect(before.rows.filter((row) => row.member_id === null && row.member === null)).toHaveLength(
    256,
  );
  expect(before.rows.find((row) => row.member_id === reporter.id)?.member).toMatchObject({
    uuid: reporter.uuid,
    transient_id: expect.any(String),
    last_commented_at: question.created_at,
  });
  await comments.report(reporter.id, id);
  expect(await createCommentRepository(db).reports("owner", id, { limit: 300, offset: 0 })).toEqual(
    before,
  );
  await comments.report(author.id, id);
  expect(await comments.reports("owner", id, { limit: 1, offset: 0 })).toMatchObject({
    total: 258,
    rows: [{ member_id: author.id, created_at: expect.any(String) }],
  });
  expect(await comments.reports("owner", id, { limit: 1, offset: 1 })).toEqual({
    total: 258,
    rows: [before.rows[0]],
  });
  expect(await db.prepare("pragma foreign_key_check").first()).toBeNull();
});

test("staff see the original report with the current member and no private data reaches the discussion", async () => {
  await upgrade();
  const comments = createCommentRepository(db);
  const reporter = await member("Dana");
  const author = await member("Cody");
  const question = await comments.add(reporter.id, { postId: "pier", html: "Question" });
  const { id } = await comments.add(author.id, { parentId: question.id, html: "Answer" });
  const read = (actor = "owner") => comments.reports(actor, id, page);
  const discussion = await comments.get(question.id);
  await comments.report(reporter.id, id);
  expect(await comments.reports("owner", question.id, page)).toEqual({ total: 0, rows: [] });
  const result = await read();
  const report = result.rows[0];
  expect(result).toEqual({
    total: 1,
    rows: [
      {
        id: expect.stringMatching(/^[a-f0-9]{24}$/),
        comment_id: id,
        member_id: reporter.id,
        created_at: expect.any(String),
        updated_at: report.created_at,
        member: {
          id: reporter.id,
          uuid: reporter.uuid,
          transient_id: expect.stringMatching(
            /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
          ),
          email: reporter.email,
          name: reporter.name,
          status: "free",
          expertise: null,
          avatar_image: null,
          note: null,
          geolocation: "{}",
          enable_comment_notifications: true,
          enable_updates_and_announcements: null,
          email_disabled: false,
          email_count: 0,
          email_opened_count: 0,
          email_open_rate: null,
          last_seen_at: question.created_at,
          last_commented_at: question.created_at,
          created_at: reporter.created_at,
          updated_at: question.created_at,
          can_comment: true,
          commenting: { disabled: false, disabled_reason: null, disabled_until: null },
        },
      },
    ],
  });
  expect(report.member!.transient_id).not.toBe(reporter.uuid);
  expect(new Date(report.created_at!).toISOString()).toBe(report.created_at);
  expect(await comments.get(question.id)).toEqual(discussion);
  await comments.report(reporter.id, id);
  expect(await read()).toEqual(result);
  await expect(comments.reports("owner", "absent", page)).rejects.toMatchObject({
    code: "notFound",
  });
  await expect(comments.reports("writer", "absent", page)).rejects.toMatchObject({
    code: "forbidden",
  });
  await expect(read(reporter.id)).rejects.toMatchObject({ code: "forbidden" });
  await db.prepare("update staff_user set role = 'Super Editor' where id = 'writer'").run();
  expect(await read("writer")).toEqual(result);
  await db.prepare("update staff_user set status = 'inactive' where id = 'writer'").run();
  await expect(read("writer")).rejects.toMatchObject({ code: "forbidden" });
  await migrate(db, "0034_members_support_address.sql");
  const address = "crew@example.test";
  await db.prepare("UPDATE publication SET members_support_address = ?").bind(address).run();
  await migrate(db, "0035_publication_timezone.sql");
  const zone = await db.prepare("SELECT timezone FROM publication").first("timezone");
  expect(zone).toBe("Etc/UTC");
  await db.prepare("UPDATE publication SET timezone = 'Pacific/Auckland'").run();
  await migrate(db, "0036_publication_locale.sql");
  await migrate(db, "0037_staff_comment_notifications.sql");
  await migrate(db, "0038_announcement_settings.sql");
  await migrate(db, "0039_staff_recommendation_notifications.sql");
  expect(await adminPublicationSettings(db)).toMatchObject({
    title: "Harbor",
    timezone: "Pacific/Auckland",
    locale: "en",
    members_support_address: address,
  });
  const support = { members_support_address: "help@example.test" };
  expect(await updatePublicationSettings(db, "owner", support)).toMatchObject({
    title: "Harbor",
    timezone: "Pacific/Auckland",
    locale: "en",
    comments_enabled: "all",
    ...support,
  });
  expect(await read()).toEqual(result);
  expect(await comments.get(question.id)).toEqual(discussion);
  await updatePublicationSettings(db, "owner", { comments_enabled: "off" });
  expect(await read()).toEqual(result);
  await setMemberCommenting(db, "owner", reporter.id, { reason: "Restricted" });
  const tier = (await listTiers(db)).find((item) => item.type === "paid")!;
  await setMemberTiers(db, reporter.id, [tier.id], "owner");
  expect((await read()).rows[0].member).toMatchObject({
    transient_id: report.member!.transient_id,
    status: "comped",
    can_comment: false,
    commenting: { disabled: true, disabled_reason: "Restricted" },
  });
  await db.prepare("delete from member_user where id = ?").bind(reporter.uuid).run();
  expect(await read()).toEqual({ total: 1, rows: [{ ...report, member_id: null, member: null }] });
});

test("only a committed first comment of the UTC day advances the reporter's activity", async () => {
  await upgrade();
  const comments = createCommentRepository(db);
  const reporter = await member("Dana");
  const author = await member("Cody");
  const { id } = await comments.add(author.id, { postId: "pier", html: "Post" });
  await comments.report(reporter.id, id);
  const read = async () => (await comments.reports("owner", id, page)).rows[0].member!;
  const { transient_id } = await read();
  expect(await read()).toMatchObject({ last_seen_at: null, last_commented_at: null });
  const reply = (createdAt: string) =>
    comments.add(reporter.id, { parentId: id, html: "Reply", staffId: "owner", createdAt });
  const first = "2026-03-01T01:00:00.000Z";
  const next = "2026-03-02T00:00:00.000Z";
  await reply(first);
  await reply("2026-03-01T23:59:59.000Z");
  expect(await read()).toMatchObject({ last_seen_at: first, last_commented_at: first });
  await db
    .prepare(`create trigger fail_activity after update on member_comment_activity
    begin select raise(abort,'activity failed'); end`)
    .run();
  await expect(reply(next)).rejects.toThrow(/activity failed/);
  expect((await comments.get(id)).count.replies).toBe(2);
  expect(await read()).toMatchObject({ last_seen_at: first, last_commented_at: first });
  await db.prepare("drop trigger fail_activity").run();
  await reply(next);
  await db.batch([
    db.prepare(`with recursive editions(i) as (values (1) union all select i+1 from editions where i<6)
      insert into post_emails (post_id, newsletter_id, status, id, requested_at, track_opens)
      select i, 'default', 'submitted', i, 1, i<=5 from editions`),
    db
      .prepare(`insert into newsletter_recipients (email_id, member_uuid, address, status, due, opened_at)
      select id, ?, ?, 'submitted', null, case when id='1' then ? end from post_emails`)
      .bind(reporter.uuid, reporter.email, first),
  ]);
  expect(await read()).toMatchObject({
    transient_id,
    last_seen_at: next,
    last_commented_at: next,
    email_count: 6,
    email_opened_count: 1,
    email_open_rate: 20,
  });
});
