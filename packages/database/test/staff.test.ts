import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test } from "vitest";
import { acceptStaffInvite, reserveStaffInvite } from "../src/staff";

let runtime: Miniflare;
let db: Awaited<ReturnType<Miniflare["getD1Database"]>>;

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

async function migrate(file: string) {
  const sql = await readFile(new URL("../migrations/" + file, import.meta.url), "utf8");
  await db.batch(
    sql
      .split(";")
      .filter((statement) => statement.trim())
      .map((statement) => db.prepare(statement)),
  );
}

beforeEach(async () => {
  runtime = new Miniflare({
    workers: [
      {
        config: {
          name: "staff-test",
          compatibilityDate: "2026-12-16",
          compatibilityFlags: ["nodejs_compat"],
          env: { DB: { type: "d1", id: "test" } },
          manifest: {
            mainModule: "index.mjs",
            modules: { "index.mjs": { type: "esm", contents: "export default {}" } },
          },
        },
      },
    ],
  });
  db = await runtime.getD1Database("DB");
  await migrate("0002_staff.sql");
  await db
    .prepare(`INSERT INTO staff_user
    (id, name, email, created_at, updated_at, status, role)
    VALUES ('owner', 'Owner', 'owner@example.test', 1, 1, 'active', 'Owner')`)
    .run();
  await migrate("0006_staff_invites.sql");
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
