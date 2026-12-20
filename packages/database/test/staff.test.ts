import { databaseRuntime, migrate, type TestDatabase } from "./d1";
import { afterEach, beforeEach, expect, test } from "vitest";
import { acceptStaffInvite, reserveStaffInvite } from "../src/staff";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;

const sender = { id: "sender", role: "Editor" };
const email = "writer@example.test";
const invite = {
  id: "invite",
  email,
  role: "Contributor",
  digest: "test-digest",
  expires: Date.now() + 3_600_000,
};
const person = { name: "Writer", slug: "writer", passwordHash: "unused-test-value" };

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrate(db, "0002_staff.sql");
  await db
    .prepare(`INSERT INTO staff_user
    (id, name, email, created_at, updated_at, status, role)
    VALUES ('owner', 'Owner', 'owner@example.test', 1, 1, 'active', 'Owner')`)
    .run();
  await migrate(db, "0006_staff_invites.sql");
  await db
    .prepare(`INSERT INTO staff_user
    (id, name, email, created_at, updated_at, status, role)
    VALUES ('sender', 'Editor', 'editor@example.test', 1, 1, 'active', 'Editor')`)
    .run();
  expect(await reserveStaffInvite(db, sender, invite)).toBe(true);
});

afterEach(async () => runtime.dispose());

const accept = () => acceptStaffInvite(db, invite.digest, person);
const deliver = () => db.prepare("UPDATE staff_invite SET status = 'sent'").run();

test("overlapping acceptances consume the sent invite once and keep both identities consistent", async () => {
  await deliver();
  expect((await Promise.all([accept(), accept()])).sort()).toEqual([false, true]);
  expect(await reserveStaffInvite(db, sender, invite)).toBe(false);
  expect(await db.prepare("SELECT COUNT(*) AS total FROM staff_invite").first("total")).toBe(0);
  const users = await db
    .prepare(`SELECT u.role, u.email, a.provider_id FROM staff_user u
    LEFT JOIN staff_account a ON u.id = a.user_id WHERE u.id != 'sender' ORDER BY u.role`)
    .all();
  expect(users.results).toEqual([
    { role: "Contributor", email, provider_id: "credential" },
    { role: "Owner", email: "owner@example.test", provider_id: null },
  ]);
});

test("a failed credential insert rolls back the staff user and keeps the invitation usable", async () => {
  await deliver();
  await db
    .prepare(`CREATE TRIGGER reject_credential BEFORE INSERT ON staff_account BEGIN
    SELECT RAISE(ABORT, 'rejected test credential'); END`)
    .run();
  await expect(accept()).rejects.toThrow(/rejected test credential/);
  await db.prepare("DROP TRIGGER reject_credential").run();
  expect(await accept()).toBe(true);
});

test("a delayed acceptance cannot use a pending, expired, replaced or revoked invitation", async () => {
  expect(await accept()).toBe(false);
  await deliver();
  await db.prepare("UPDATE staff_invite SET expires = 0").run();
  expect(await accept()).toBe(false);
  expect(
    await reserveStaffInvite(db, sender, { ...invite, digest: "replacement", id: "replacement" }),
  ).toBe(true);
  await deliver();
  expect(await accept()).toBe(false);
  await db.prepare("DELETE FROM staff_invite").run();
  expect(await acceptStaffInvite(db, "replacement", person)).toBe(false);
  await db.prepare("UPDATE staff_user SET role = 'Contributor' WHERE id = 'sender'").run();
  expect(await reserveStaffInvite(db, sender, invite)).toBe(false);
  expect(await db.prepare("SELECT COUNT(*) AS total FROM staff_account").first("total")).toBe(0);
});
