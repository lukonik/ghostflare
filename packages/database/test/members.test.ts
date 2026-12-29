import { afterEach, beforeEach, expect, test } from "vitest";
import {
  addNewsletter,
  allowMemberEmail,
  browseMembers,
  editMember,
  getMember,
  getMemberByUuid,
  listNewsletters,
  registerMember,
} from "../src/members";
import {
  databaseRuntime,
  migrateThroughAuthors,
  migrateAfterAuthors,
  type TestDatabase,
} from "./d1";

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
  await migrateThroughAuthors(db);
  await db
    .prepare(
      "UPDATE staff_user SET name = 'Publisher', email = 'reader@example.test' WHERE id = 'owner'",
    )
    .run();
});

afterEach(async () => runtime.dispose());

async function setup() {
  await migrateAfterAuthors(db);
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

async function addSession(uuid: string, id: string, expiresAt = Date.now() + 60000) {
  await db
    .prepare(`INSERT INTO member_session (id,token,user_id,expires_at,created_at,updated_at)
    VALUES (?,?,?,?,1,1)`)
    .bind(id, id, uuid, expiresAt)
    .run();
}

test("upgrading keeps earlier reader identities and records no unverified newsletter consent", async () => {
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Existing')").run();
  await db
    .prepare(`INSERT INTO member_user (id, name, email, created_at, updated_at)
    VALUES ('legacy', 'Reader', 'reader@example.test', 1, 1)`)
    .run();
  await migrateAfterAuthors(db);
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

test("newsletter count excludes other choices, opt-outs and disabled email without changing consent", async () => {
  const { daily, weekly } = await setup();
  const audience = { newsletterSlug: weekly.slug };
  const page = () => browseMembers(db, { ...all, audience });
  await registerMember(db, { ...reader, newsletters: [daily.id, weekly.id] });
  await registerMember(db, { name: "Other", email: "other@example.test" });
  await registerMember(db, { name: "None", email: "none@example.test", newsletters: [] });
  const {
    members: [person],
    total,
  } = await page();
  expect(total).toBe(1);
  expect(person).toMatchObject({ ...reader, newsletters: [daily, weekly] });
  expect(person.email_suppression).toEqual({ suppressed: false, info: null });
  expect(await browseMembers(db, { ...all, audience, search: "other" })).toEqual({
    members: [],
    total: 0,
  });
  expect(await browseMembers(db, { ...all, audience: { newsletterSlug: "unknown" } })).toEqual({
    members: [],
    total: 0,
  });
  await editMember(db, person.uuid, { removeNewsletterUuid: weekly.uuid });
  expect(await page()).toEqual({ members: [], total: 0 });
  await db
    .prepare("UPDATE member_profile SET email_disabled = 1 WHERE uuid = ?")
    .bind(person.uuid)
    .run();
  await editMember(db, person.uuid, {
    name: "New",
    newsletters: [weekly.id],
    expertise: "Sailing",
  });
  const before = await events();
  expect(await page()).toEqual({ members: [], total: 0 });
  const saved = await getMemberByUuid(db, person.uuid);
  expect(saved).toMatchObject({ subscribed: true, newsletters: [weekly] });
  expect(saved?.email_suppression).toEqual({ suppressed: true, info: null });
  expect(saved).not.toHaveProperty("email_disabled");
  const directory = await browseMembers(db, all);
  expect(directory.total).toBe(3);
  expect(directory.members).toContainEqual(saved);
  for (const member of directory.members) {
    expect(member.email_suppression).toEqual({ suppressed: member.id === person.id, info: null });
    expect(member).not.toHaveProperty("email_disabled");
  }
  expect(await events()).toEqual(before);
  await addSession(person.uuid, "reader-session");
  expect(await allowMemberEmail(db, person.uuid, person.email, "reader-session")).toBe(true);
  expect(await allowMemberEmail(db, person.uuid, person.email, "reader-session")).toBe(true);
  const restored = { ...saved, email_suppression: { suppressed: false, info: null } };
  expect(await page()).toEqual({ members: [restored], total: 1 });
  expect(await getMember(db, person.id)).toEqual(restored);
  expect(await events()).toEqual(before);
  await db.prepare("UPDATE newsletters SET status = 'archived' WHERE id = ?").bind(weekly.id).run();
  expect(await page()).toEqual({ members: [], total: 0 });
});

test("restoring email requires a live session for the current owner of a reassigned address", async () => {
  await setup();
  await registerMember(db, reader, "original");
  const current = "new@example.test";
  await db.prepare("UPDATE member_user SET email = ? WHERE id = 'original'").bind(current).run();
  await registerMember(db, { ...reader, newsletters: [] }, "replacement");
  await addSession("original", "first");
  await addSession("replacement", "second");
  await addSession("replacement", "expired", 1);
  await db.prepare("UPDATE member_profile SET email_disabled = 1").run();
  const before = await browseMembers(db, all);
  const consent = await events();
  expect(await allowMemberEmail(db, "original", reader.email, "first")).toBe(false);
  expect(await allowMemberEmail(db, "missing", reader.email, "first")).toBe(false);
  for (const session of ["first", "expired", "missing"]) {
    expect(await allowMemberEmail(db, "replacement", reader.email, session)).toBe(false);
  }
  expect(await browseMembers(db, all)).toEqual(before);

  expect(await allowMemberEmail(db, "replacement", reader.email, "second")).toBe(true);
  expect(await getMemberByUuid(db, "replacement")).toMatchObject({
    email_suppression: { suppressed: false, info: null },
    subscribed: false,
    newsletters: [],
  });
  expect(await getMemberByUuid(db, "original")).toMatchObject({
    email: current,
    email_suppression: { suppressed: true, info: null },
  });
  expect((await browseMembers(db, { ...all, activeSubscribers: true })).total).toBe(0);
  expect(await events()).toEqual(consent);
});

test("page and count newsletter recipients before expanding their memberships, beyond 100 matches", async () => {
  const { weekly } = await setup();
  await db.batch([
    db.prepare(`WITH RECURSIVE readers(i) AS (VALUES(1) UNION ALL SELECT i + 1 FROM readers WHERE i < 210)
      INSERT INTO member_user (id, name, email, created_at, updated_at)
      SELECT i, 'Reader', i || '@example.test', i, i FROM readers`),
    db.prepare(
      `INSERT INTO member_newsletters SELECT p.uuid, n.id FROM member_profile p CROSS JOIN newsletters n`,
    ),
    db.prepare(`INSERT INTO member_tiers (member_uuid, tier_id)
      SELECT uuid, (SELECT id FROM tiers WHERE type = 'paid') FROM member_profile WHERE uuid % 2 = 0`),
  ]);
  const audience = {
    newsletterSlug: weekly.slug,
    segments: [
      ...Array.from({ length: 110 }, (_, i) => ({ tierId: String(i) })),
      { tierSlug: "default-product" },
    ],
  };
  const page = (offset: number) => browseMembers(db, { limit: 100, offset, order: "id", audience });
  const first = await page(0);
  const last = await page(100);
  expect(first.total).toBe(105);
  expect(first.members).toHaveLength(100);
  expect(last.total).toBe(105);
  expect(last.members).toHaveLength(5);
  const members = [...first.members, ...last.members];
  const ids = members.map((m) => m.id);
  expect(ids).toEqual([...new Set(ids)].sort());
  expect(members.every((m) => m.status === "comped" && m.newsletters.length === 2)).toBe(true);
  expect(await page(100)).toEqual(last);
  expect(await page(105)).toEqual({ members: [], total: 105 });
});
