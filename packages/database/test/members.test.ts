import { afterEach, beforeEach, expect, test } from "vitest";
import {
  addNewsletter,
  browseMembers,
  editMember,
  getMember,
  getMemberByUuid,
  listNewsletters,
  registerMember,
} from "../src/members";
import { databaseRuntime, migrate, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const reader = { email: "reader@example.test", name: "Harbor Reader" };
const optional = {
  name: "Weekly notes",
  slug: "weekly",
  subscribe_on_signup: false,
  description: null,
};

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrate(db, "0002_staff.sql");
  await migrate(db, "0003_members.sql");
  await db
    .prepare(`INSERT INTO staff_user (id, name, email, created_at, updated_at, status, role)
    VALUES ('owner', 'Publisher', 'reader@example.test', 1, 1, 'active', 'Owner')`)
    .run();
});

afterEach(async () => runtime.dispose());

async function setup() {
  await migrate(db, "0015_member_preferences.sql");
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Harbor')").run();
  await db.prepare("UPDATE publication SET title = 'New title'").run();
  const [daily] = await listNewsletters(db);
  expect(daily).toMatchObject({
    name: "Harbor",
    slug: "default-newsletter",
    subscribe_on_signup: true,
  });
  expect(daily.id).toMatch(/^[a-f0-9]{24}$/);
  expect(daily.uuid).toMatch(/^[a-f0-9-]{36}$/);
  expect(await addNewsletter(db, optional, "unknown")).toBeNull();
  const weekly = await addNewsletter(db, optional, "owner");
  if (!weekly) throw new Error("Missing optional newsletter");
  expect(weekly).toEqual({
    ...optional,
    sort_order: 1,
    visibility: "members",
    status: "active",
    id: expect.any(String),
    uuid: expect.any(String),
  });
  return { daily, weekly };
}

const all = { limit: 10, offset: 0 };
const events = async () =>
  (
    await db
      .prepare("SELECT newsletter_id, subscribed FROM member_newsletter_events ORDER BY id")
      .all()
  ).results;

test("upgrading keeps earlier reader identities and records no unverified newsletter consent", async () => {
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Existing')").run();
  await db
    .prepare(`INSERT INTO member_user (id, name, email, created_at, updated_at)
    VALUES ('legacy', 'Reader', 'reader@example.test', 1, 1)`)
    .run();
  await migrate(db, "0015_member_preferences.sql");
  expect((await listNewsletters(db))[0].name).toBe("Existing");
  expect(await getMemberByUuid(db, "legacy")).toMatchObject({
    uuid: "legacy",
    name: "Reader",
    subscribed: false,
    newsletters: [],
  });
  expect(await events()).toEqual([]);
});

test("one confirmed signup creates defaults once, without changing another identity or a later opt-out", async () => {
  const { daily, weekly } = await setup();
  await Promise.all([registerMember(db, reader), registerMember(db, reader)]);
  const {
    members: [member],
    total,
  } = await browseMembers(db, all);
  expect(total).toBe(1);
  expect(member).toMatchObject({
    ...reader,
    subscribed: true,
    newsletters: [daily],
    enable_comment_notifications: true,
    enable_updates_and_announcements: null,
  });
  expect(await getMember(db, member.id)).toEqual(member);
  expect(await getMember(db, member.uuid)).toBeNull();
  await editMember(db, member.uuid, { name: "New Member", newsletters: [] });
  await registerMember(db, { ...reader, newsletters: [weekly.id] });
  expect(await getMemberByUuid(db, member.uuid)).toMatchObject({
    name: "New Member",
    newsletters: [],
  });
  expect(await db.prepare("SELECT name FROM staff_user WHERE id = 'owner'").first("name")).toBe(
    "Publisher",
  );
  expect(await events()).toEqual([
    { newsletter_id: daily.id, subscribed: 1 },
    { newsletter_id: daily.id, subscribed: 0 },
  ]);
});

test("mail choices survive profile writes, stale sessions, repeated updates and archived newsletters", async () => {
  const { daily, weekly } = await setup();
  await registerMember(db, { ...reader, newsletters: [] });
  const {
    members: [{ uuid, id, newsletters }],
  } = await browseMembers(db, all);
  expect(newsletters).toEqual([]);
  await db
    .prepare(`INSERT INTO member_session (id,token,user_id,expires_at,created_at,updated_at)
    VALUES ('reader-session','test',?, ?,1,1)`)
    .bind(uuid, Date.now() + 60000)
    .run();
  expect(
    await editMember(
      db,
      uuid,
      { newsletters: [weekly.id], enable_comment_notifications: false },
      "reader-session",
    ),
  ).toBe(true);
  await db.prepare("UPDATE member_session SET expires_at = 1").run();
  expect(await editMember(db, uuid, { newsletters: [] }, "reader-session")).toBe(false);
  await db.prepare("DELETE FROM member_session").run();
  expect(
    await editMember(
      db,
      uuid,
      { name: "Untrusted", newsletters: [daily.id], enable_comment_notifications: true },
      "reader-session",
    ),
  ).toBe(false);
  await editMember(db, uuid, { subscribed: true });
  await editMember(db, uuid, { expertise: "Sailing", enable_updates_and_announcements: false });
  expect(await getMember(db, id)).toMatchObject({
    ...reader,
    newsletters: [weekly],
    expertise: "Sailing",
    enable_comment_notifications: false,
    enable_updates_and_announcements: false,
  });
  await editMember(db, uuid, { newsletters: [weekly.id, weekly.id] });
  expect(await events()).toEqual([{ newsletter_id: weekly.id, subscribed: 1 }]);
  await db.prepare("UPDATE newsletters SET status = 'archived' WHERE id = ?").bind(weekly.id).run();
  await editMember(db, uuid, { subscribed: false });
  expect(await getMember(db, id)).toMatchObject({ subscribed: false, newsletters: [] });
  await editMember(db, uuid, { subscribed: true });
  expect((await getMemberByUuid(db, uuid))?.newsletters.map((n) => n.id)).toEqual([
    daily.id,
    weekly.id,
  ]);
  expect(await getMember(db, id)).toMatchObject({ subscribed: true, newsletters: [daily] });
});

test("signup and legacy resubscription choose all active, member-visible defaults only", async () => {
  const { daily, weekly } = await setup();
  const second = await addNewsletter(
    db,
    { ...optional, slug: "second", name: "Second", subscribe_on_signup: true },
    "owner",
  );
  await addNewsletter(
    db,
    { ...optional, slug: "paid", name: "Paid", subscribe_on_signup: true },
    "owner",
  );
  await db.prepare("UPDATE newsletters SET visibility = 'paid' WHERE slug = 'paid'").run();
  await db
    .prepare("UPDATE newsletters SET status = 'archived', subscribe_on_signup = 1 WHERE id = ?")
    .bind(weekly.id)
    .run();
  await registerMember(db, reader);
  const {
    members: [member],
  } = await browseMembers(db, all);
  expect(member.newsletters).toEqual([daily, second]);
  await editMember(db, member.uuid, { subscribed: false });
  expect((await getMember(db, member.id))?.newsletters).toEqual([]);
  await editMember(db, member.uuid, { subscribed: true });
  expect((await getMemberByUuid(db, member.uuid))?.newsletters).toEqual([daily, second]);
});

test("filter and page by member, keeping all newsletter rows for each person", async () => {
  const { daily, weekly } = await setup();
  await registerMember(db, { ...reader, newsletters: [weekly.id, daily.id] });
  await registerMember(db, { email: "other@example.test", name: "Other", newsletters: [] });
  const page = await browseMembers(db, { ...all, email: reader.email.toUpperCase() });
  expect(page.total).toBe(1);
  expect(page.members[0].newsletters).toEqual([daily, weekly]);
  expect(await browseMembers(db, { ...all, search: "harBOR" })).toEqual(page);
  expect(await browseMembers(db, { ...all, limit: 1, offset: 2 })).toEqual({
    members: [],
    total: 2,
  });
  const a = await browseMembers(db, { limit: 1, offset: 0 });
  const b = await browseMembers(db, { limit: 1, offset: 1 });
  expect(a.members[0].uuid).not.toBe(b.members[0].uuid);
  const { uuid } = page.members[0];
  const other = await browseMembers(db, { ...all, email: "other@example.test" });
  await db
    .prepare(`INSERT INTO member_session (id,token,user_id,expires_at,created_at,updated_at)
    VALUES ('other-session','test',?, ?,1,1)`)
    .bind(other.members[0].uuid, Date.now() + 60000)
    .run();
  expect(
    await editMember(db, uuid, { name: "Wrong member", newsletters: [] }, "other-session"),
  ).toBe(false);
  expect(await getMemberByUuid(db, uuid)).toEqual(page.members[0]);
  await editMember(db, uuid, { removeNewsletterUuid: weekly.uuid });
  expect((await getMemberByUuid(db, uuid))?.newsletters).toEqual([daily]);
});

test("a rejected subscription rolls back the signup or entire profile edit including events", async () => {
  const { weekly } = await setup();
  await db
    .prepare(`CREATE TRIGGER reject_membership BEFORE INSERT ON member_newsletters BEGIN
      SELECT RAISE(ABORT, 'rejected subscription'); END`)
    .run();
  await expect(registerMember(db, reader)).rejects.toThrow(/rejected subscription/);
  expect((await browseMembers(db, all)).total).toBe(0);
  await registerMember(db, { ...reader, newsletters: [] });
  const {
    members: [before],
  } = await browseMembers(db, all);
  await expect(
    editMember(db, before.uuid, {
      name: "Renamed",
      enable_comment_notifications: false,
      newsletters: [weekly.id],
    }),
  ).rejects.toThrow(/rejected subscription/);
  expect(await getMember(db, before.id)).toEqual(before);
  expect(await events()).toEqual([]);
});
