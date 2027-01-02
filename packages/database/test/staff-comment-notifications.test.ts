import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createAuthorRepository, createPostRepository, publicRevision } from "../src";
import { browseMembers, registerMember } from "../src/members";
import { staffByIds, user } from "../src/staff";
import { content } from "./content";
import {
  databaseRuntime,
  migrate,
  migrateThroughAuthors,
  migrateThroughLocale,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrate(db, "0004_content.sql");
  await migrateThroughLocale(db);
});

afterEach(async () => runtime.dispose());

async function finishUpgrade() {
  await migrate(db, "0038_announcement_settings.sql");
  await migrate(db, "0039_staff_recommendation_notifications.sql");
}

test("upgrading populated staff and inserting a new account both enable Comments", async () => {
  await db
    .prepare(`WITH RECURSIVE people(i) AS
    (VALUES(1) UNION ALL SELECT i+1 FROM people WHERE i < 200)
    INSERT INTO staff_user (id, name, email, created_at, updated_at, status, role)
    SELECT 'staff-' || i, 'Staff ' || i, 'staff-' || i || '@example.test',
    1, 1, 'active', 'Author' FROM people`)
    .run();
  const rows = async () => (await db.prepare("SELECT * FROM staff_user ORDER BY id").all()).results;
  const before = await rows();
  expect(before).toHaveLength(203);
  const revision = await publicRevision(db);
  await migrate(db, "0037_staff_comment_notifications.sql");
  expect(await rows()).toEqual(before.map((row) => ({ ...row, comment_notifications: 1 })));
  await finishUpgrade();
  await db
    .prepare(`INSERT INTO staff_user (id, name, email, created_at, updated_at, status, role)
    VALUES ('new', 'New', 'new@example.test', 2, 2, 'active', 'Administrator')`)
    .run();
  const ids = ["owner", "staff-200", "new"];
  const staff = await staffByIds(db, ids);
  expect(ids.map((id) => staff.get(id)?.comment_notifications)).toEqual([true, true, true]);
  expect(await publicRevision(db)).toBe(revision);
});

test("a private edit leaves the byline, revision and same-email member unchanged", async () => {
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Harbor')").run();
  await registerMember(db, { email: "writer@example.test", name: "Reader" });
  const members = () => browseMembers(db, { limit: 10, offset: 0 });
  const before = await members();
  expect(before.members[0]).toMatchObject({
    email: "writer@example.test",
    enable_comment_notifications: true,
  });
  await createPostRepository(db).create(
    { id: "news", title: "News", slug: "news", authorId: "writer", ...content("Tide") },
    "writer",
  );
  const authors = createAuthorRepository(db);
  const byline = await authors.findById("writer");
  expect(byline).toMatchObject({ id: "writer" });
  expect(byline).not.toHaveProperty("comment_notifications");
  const revision = await publicRevision(db);
  await migrate(db, "0037_staff_comment_notifications.sql");
  await finishUpgrade();
  const ids = ["writer", "owner"];
  for (const enabled of [false, false, true]) {
    await drizzle(db)
      .update(user)
      .set({ comment_notifications: enabled })
      .where(eq(user.id, "writer"));
    const staff = await staffByIds(db, ids);
    expect(ids.map((id) => staff.get(id)?.comment_notifications)).toEqual([enabled, true]);
    expect(await authors.findById("writer")).toEqual(byline);
    expect(await publicRevision(db)).toBe(revision);
    expect(await members()).toEqual(before);
  }
});

test("invalid stored values refuse the whole profile edit", async () => {
  await migrate(db, "0037_staff_comment_notifications.sql");
  await finishUpgrade();
  const read = () => staffByIds(db, ["writer"]);
  const before = await read();
  const revision = await publicRevision(db);
  for (const value of [null, 2, -1, "invalid"]) {
    await expect(
      db
        .prepare("UPDATE staff_user SET comment_notifications = ?, bio = 'Bad' WHERE id = 'writer'")
        .bind(value)
        .run(),
    ).rejects.toThrow(/constraint failed/i);
    expect(await read()).toEqual(before);
    expect(await publicRevision(db)).toBe(revision);
  }
});
