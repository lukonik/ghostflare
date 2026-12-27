import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, assert, beforeEach, expect, test } from "vitest";
import {
  addIntegration,
  addTier,
  contentKey,
  createPostRepository,
  deleteIntegration,
  editIntegration,
  editTier,
  getIntegration,
  getTier,
  integrationPermission,
  listIntegrations,
  lookupApiKey,
  lookupContentKeyType,
  refreshIntegrationKey,
  setMemberTiers,
  staffToken,
} from "../src";
import { createCommentRepository } from "../src/comments";
import { addAdminMember, addNewsletter, getMember, listNewsletters } from "../src/members";
import { reserveStaffInvite } from "../src/staff";
import { content as postContent } from "./content";
import {
  databaseRuntime,
  migrate,
  migrateAfterAuthors,
  migrateThroughAuthors,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let original: string;

async function setup(binding: TestDatabase) {
  await migrateThroughAuthors(binding);
  await migrate(binding, "0004_content.sql");
  const browser = await contentKey(binding);
  await migrateAfterAuthors(binding);
  return browser;
}

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  original = await setup(db);
});

afterEach(async () => runtime.dispose());

// Compare full rows, including credentials, without giving Vitest their values
// to print in a diff on failure.
function expectPrivateEqual(actual: unknown, expected: unknown) {
  expect(isDeepStrictEqual(actual, expected)).toBe(true);
}

async function adminRole() {
  return db.prepare("select id from staff_role where name = 'Admin Integration'").first("id");
}

async function permitted(integrationId: string, keyId: string) {
  const row = await drizzle(db).get<{ allowed: number }>(
    sql`select ${integrationPermission({ integrationId, keyId })} as allowed`,
  );
  return Boolean(row.allowed);
}

test("concurrent first reads issue one raw staff secret and rotation retains the key id", async () => {
  const [first, again] = await Promise.all([staffToken(db, "writer"), staffToken(db, "writer")]);
  assert.isNotNull(first);
  const { secret, ...metadata } = first;
  expect(metadata).toMatchObject({
    user_id: "writer",
    type: "admin",
    integration_id: null,
    role_id: await adminRole(),
    last_seen_at: null,
    last_seen_version: null,
  });
  expect(/^[a-f0-9]{64}$/.test(secret)).toBe(true);
  expectPrivateEqual(first, again);
  const other = await staffToken(db, "guest", true);
  assert.isNotNull(other);
  expect(other.secret !== secret).toBe(true);
  const rotated = await staffToken(db, "writer", true);
  assert.isNotNull(rotated);
  expect(rotated.id).toBe(first.id);
  expect(rotated.created_at).toBe(first.created_at);
  expect(rotated.secret !== secret).toBe(true);
  expectPrivateEqual(await staffToken(db, "writer"), rotated);
  const current = await lookupApiKey(db, first.id);
  expect(current?.user).toMatchObject({ id: "writer", role: "Author" });
  expect(current?.secret === rotated.secret).toBe(true);
  expect(current?.integration_id).toBeNull();
  expect(await lookupContentKeyType(db, rotated.secret)).toBe("admin");
  expect(await lookupContentKeyType(db, secret)).toBeNull();
  expectPrivateEqual(await listIntegrations(db, "owner", true), []);
});

test("staff lookup follows role changes and rejects suspended or removed users", async () => {
  const key = await staffToken(db, "writer");
  assert.isNotNull(key);
  const { id } = key;
  await db.prepare("update staff_user set role='Contributor' where id='writer'").run();
  expect((await lookupApiKey(db, id))?.user?.role).toBe("Contributor");
  await db.prepare("update staff_user set status='inactive' where id='writer'").run();
  expectPrivateEqual(await staffToken(db, "writer", true), null);
  expectPrivateEqual(await lookupApiKey(db, id), null);
  await db.prepare("delete from staff_user where id='writer'").run();
  expectPrivateEqual(await staffToken(db, "writer"), null);
  expectPrivateEqual(await lookupApiKey(db, id), null);
  expect(await db.prepare("select count(*) as n from api_keys").first("n")).toBe(0);
});

test("custom credentials are independent from the upgraded browser key and other publications", async () => {
  expectPrivateEqual(await contentKey(db), original);
  expect(await lookupContentKeyType(db, original)).toBe("content");
  const created = await addIntegration(db, "owner", { name: "Dis-Integrate!!" });
  assert.isNotNull(created);
  const {
    id,
    api_keys: [content, admin],
  } = created;
  expect(created.slug).toBe("dis-integrate");
  const { secret: publicSecret, ...contentMetadata } = content;
  const { secret: adminSecret, ...adminMetadata } = admin;
  expect(contentMetadata).toMatchObject({
    type: "content",
    role_id: null,
    integration_id: id,
    user_id: null,
  });
  expect(/^[a-f0-9]{26}$/.test(publicSecret)).toBe(true);
  expect(adminMetadata).toMatchObject({
    type: "admin",
    role_id: await adminRole(),
    integration_id: id,
    user_id: null,
  });
  const privateKey = await lookupApiKey(db, admin.id);
  assert.isNotNull(privateKey);
  expect(privateKey.user).toBeNull();
  expect(/^[a-f0-9]{64}$/.test(privateKey.secret)).toBe(true);
  expectPrivateEqual(adminSecret, `${admin.id}:${privateKey.secret}`);
  expect((await lookupApiKey(db, content.id))?.type).toBe("content");
  expect(await lookupContentKeyType(db, publicSecret)).toBe("content");
  expect(await lookupContentKeyType(db, privateKey.secret)).toBe("admin");
  expect(await permitted(id, content.id)).toBe(false);
  expect(await permitted(id, admin.id)).toBe(true);
  const detail = await getIntegration(db, "owner", id);
  assert.isNotNull(detail);
  expect("api_keys" in detail).toBe(false);
  expect("api_keys" in (await listIntegrations(db, "owner"))[0]).toBe(false);
  expectPrivateEqual(await getIntegration(db, "owner", id, true), created);
  const second = databaseRuntime();
  try {
    const other = await second.getD1Database("DB");
    await setup(other);
    expect(await lookupContentKeyType(other, original)).toBeNull();
    expect(await lookupContentKeyType(other, publicSecret)).toBeNull();
    expectPrivateEqual(await lookupApiKey(other, admin.id), null);
  } finally {
    await second.dispose();
  }
});

test("rotation is scoped to the parent and key type, deletion revokes both keys", async () => {
  const [created, other] = await Promise.all([
    addIntegration(db, "owner", { name: "Example" }),
    addIntegration(db, "owner", { name: "Example" }),
  ]);
  assert.isNotNull(created);
  assert.isNotNull(other);
  const {
    id,
    api_keys: [content, admin],
  } = created;
  const staff = await staffToken(db, "writer");
  assert.isNotNull(staff);
  expect((await listIntegrations(db, "owner")).map((i) => i.slug)).toEqual([
    "example",
    "example-2",
  ]);
  expectPrivateEqual(await refreshIntegrationKey(db, "owner", other.id, admin.id), null);
  expectPrivateEqual(await refreshIntegrationKey(db, "owner", id, staff.id), null);
  expectPrivateEqual(await staffToken(db, "writer"), staff);
  expect(await permitted(other.id, admin.id)).toBe(false);
  expectPrivateEqual((await getIntegration(db, "owner", id, true))?.api_keys, [content, admin]);
  const updated = await refreshIntegrationKey(db, "owner", id, admin.id);
  assert.isNotNull(updated);
  expect(updated.api_keys[1].secret !== admin.secret).toBe(true);
  expect(updated.api_keys[1].id).toBe(admin.id);
  expectPrivateEqual(updated.api_keys[0], content);
  expect(await lookupContentKeyType(db, admin.secret.split(":")[1])).toBeNull();
  const changed = await refreshIntegrationKey(db, "owner", id, content.id);
  assert.isNotNull(changed);
  expectPrivateEqual(changed.api_keys[1], updated.api_keys[1]);
  const fresh = changed.api_keys[0].secret;
  expect(await lookupContentKeyType(db, content.secret)).toBeNull();
  expect(await lookupContentKeyType(db, fresh)).toBe("content");
  expect(await deleteIntegration(db, "owner", id)).toBe(true);
  expect(await deleteIntegration(db, "owner", id)).toBe(false);
  expectPrivateEqual(await lookupApiKey(db, admin.id), null);
  expect(await permitted(id, admin.id)).toBe(false);
  expect(await lookupContentKeyType(db, fresh)).toBeNull();
  expect(await lookupContentKeyType(db, original)).toBe("content");
  expectPrivateEqual(await listIntegrations(db, "owner", true), [other]);
});

test("an administrator loses access to all integration operations on demotion or suspension", async () => {
  await db.prepare("update staff_user set role='Administrator' where id='writer'").run();
  const created = await addIntegration(db, "writer", { name: "Before" });
  assert.isNotNull(created);
  const updated = await editIntegration(db, "writer", created.id, {
    name: "After",
    description: "x".repeat(2000),
  });
  assert.isNotNull(updated);
  expect(updated.name).toBe("After");
  expect(updated.slug).toBe("before");
  expectPrivateEqual(updated.api_keys, created.api_keys);
  for (const [role, status] of [
    ["Editor", "active"],
    ["Administrator", "inactive"],
  ]) {
    await db
      .prepare("update staff_user set role=?, status=? where id='writer'")
      .bind(role, status)
      .run();
    expectPrivateEqual(await listIntegrations(db, "writer", true), []);
    expectPrivateEqual(await getIntegration(db, "writer", created.id, true), null);
    expectPrivateEqual(await addIntegration(db, "writer", { name: "Denied" }), null);
    expectPrivateEqual(await editIntegration(db, "writer", created.id, { name: "Denied" }), null);
    expectPrivateEqual(
      await refreshIntegrationKey(db, "writer", created.id, created.api_keys[1].id),
      null,
    );
    expect(await deleteIntegration(db, "writer", created.id)).toBe(false);
  }
  expectPrivateEqual(await listIntegrations(db, "owner", true), [updated]);
});

test("member, newsletter, tier and comment writes recheck an integration after authentication", async () => {
  await db.prepare("insert into publication (id, title) values (1, 'Harbor')").run();
  const app = await addIntegration(db, "owner", { name: "Community" });
  assert.isNotNull(app);
  const actor = { integrationId: app.id, keyId: app.api_keys[1].id };
  const newsletter = (slug: string) =>
    addNewsletter(
      db,
      {
        name: slug,
        slug,
        description: null,
        subscribe_on_signup: false,
      },
      actor,
    );
  const weekly = await newsletter("weekly");
  assert.isNotNull(weekly);
  const tier = await addTier(db, { name: "Supporter", currency: "usd" }, actor);
  assert.isNotNull(tier);
  expect((await editTier(db, tier.id, { name: "Patron" }, actor))?.name).toBe("Patron");
  const enroll = (email: string) =>
    addAdminMember(
      db,
      {
        email,
        name: "Dana",
        tiers: [],
        newsletters: [weekly.id],
      },
      actor,
    );
  const member = await enroll("dana@example.test");
  assert.isNotNull(member);
  expect(await setMemberTiers(db, member.id, [tier.id], actor)).toBe(true);
  await createPostRepository(db).create(
    {
      id: "harbor",
      slug: "harbor",
      title: "Harbor",
      authorId: "owner",
      ...postContent("News"),
    },
    "owner",
  );
  const comments = createCommentRepository(db);
  const reply = await comments.add(member.id, { postId: "harbor", html: "<p>Question</p>" });
  expect((await comments.moderate(actor, reply.id, { pinned: true })).pinned).toBe(true);
  const reports = () => comments.reports(actor, reply.id, { limit: 15, offset: 0 });
  expect(await reports()).toEqual({ total: 0, rows: [] });

  expect(await deleteIntegration(db, "owner", app.id)).toBe(true);
  await expect(reports()).rejects.toMatchObject({ code: "forbidden" });
  expect(await newsletter("denied")).toBeNull();
  expect(await addTier(db, { name: "Denied", currency: "usd" }, actor)).toBeNull();
  expect(await editTier(db, tier.id, { name: "Denied" }, actor)).toBeNull();
  expect(await enroll("denied@example.test")).toBeNull();
  expect(await setMemberTiers(db, member.id, [], actor)).toBe(false);
  await expect(comments.moderate(actor, reply.id, { pinned: false })).rejects.toMatchObject({
    code: "forbidden",
  });
  expect((await listNewsletters(db)).map((row) => row.slug)).not.toContain("denied");
  expect((await getTier(db, tier.id))?.name).toBe("Patron");
  expect(await getMember(db, member.id)).toMatchObject({
    newsletters: [{ id: weekly.id }],
    complimentaryTier: { id: tier.id },
  });
  expect((await comments.get(reply.id, undefined, "owner")).pinned).toBe(true);
});

test("integration invites check the live Admin key and restrict the requested staff role", async () => {
  const app = await addIntegration(db, "owner", { name: "Invites" });
  assert.isNotNull(app);
  const [content, admin] = app.api_keys;
  const invite = (keyId: string, role: string) =>
    reserveStaffInvite(
      db,
      { id: { keyId, integrationId: app.id }, role: "Admin Integration" },
      {
        id: crypto.randomUUID(),
        email: "invitee@example.test",
        digest: crypto.randomUUID(),
        role,
        expires: Date.now() + 60000,
      },
    );
  expect(await invite(content.id, "Author")).toBe(false);
  expect(await invite(admin.id, "Author")).toBe(true);
  expect(await invite(admin.id, "Administrator")).toBe(false);
  expect(await deleteIntegration(db, "owner", app.id)).toBe(true);
  expect(await invite(admin.id, "Editor")).toBe(false);
  expect(await db.prepare("select role from staff_invite").first("role")).toBe("Author");
});

test("a failed second key rolls back the integration and first key, constraints reject mixed ownership", async () => {
  await db
    .prepare(`create trigger fail_admin before insert on api_keys when new.type='admin'
    begin select raise(abort,'admin key write failed'); end`)
    .run();
  await expect(addIntegration(db, "owner", { name: "Retry" }).then(Boolean)).rejects.toThrow(
    /admin key write failed/,
  );
  expectPrivateEqual(await listIntegrations(db, "owner", true), []);
  expect(await db.prepare("select count(*) as n from api_keys").first("n")).toBe(0);
  await db.prepare("drop trigger fail_admin").run();
  const created = await addIntegration(db, "owner", { name: "Retry" });
  assert.isNotNull(created);
  expect(created.slug).toBe("retry");
  await expect(
    editIntegration(db, "owner", created.id, {
      name: "Too long",
      icon_image: "x".repeat(2001),
    }).then(Boolean),
  ).rejects.toThrow();
  await expect(
    db.prepare("update api_keys set user_id='guest' where type='admin'").run(),
  ).rejects.toThrow();
  await expect(
    db.prepare("update api_keys set role_id=null where type='admin'").run(),
  ).rejects.toThrow();
  await expect(
    db.prepare("update api_keys set integration_id=null where type='content'").run(),
  ).rejects.toThrow();
  expectPrivateEqual(await listIntegrations(db, "owner", true), [created]);
});
