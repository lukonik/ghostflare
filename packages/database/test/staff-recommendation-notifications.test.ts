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
  migrateThroughAnnouncements,
  migrateThroughAuthors,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const upgrade = () => migrate(db, "0039_staff_recommendation_notifications.sql");
const rows = async () => (await db.prepare("SELECT * FROM staff_user ORDER BY id").all()).results;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrate(db, "0004_content.sql");
  await migrateThroughAnnouncements(db);
  await db
    .prepare("UPDATE staff_user SET comment_notifications = 0, bio = 'About' WHERE id = 'writer'")
    .run();
});
afterEach(async () => runtime.dispose());

test("existing and new staff default to Recommendations on independently of Comments", async () => {
  const before = await rows();
  expect(before).toHaveLength(3);
  const revision = await publicRevision(db);
  await upgrade();
  expect(await rows()).toStrictEqual(
    before.map((row) => ({ ...row, recommendation_notifications: 1 })),
  );
  await db
    .prepare(`INSERT INTO staff_user (id, name, email, created_at, updated_at, status, role)
    VALUES ('new', 'New', 'new@example.test', 2, 2, 'active', 'Administrator')`)
    .run();
  const staff = await staffByIds(db, ["writer", "new"]);
  expect(staff.get("writer")).toMatchObject({
    comment_notifications: false,
    recommendation_notifications: true,
  });
  expect(staff.get("new")).toMatchObject({
    comment_notifications: true,
    recommendation_notifications: true,
  });
  expect(await publicRevision(db)).toBe(revision);
});

test("private edits leave the public byline, revision, other staff and same-email member alone", async () => {
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Harbor')").run();
  await registerMember(db, { email: "writer@example.test", name: "Reader" });
  const members = () => browseMembers(db, { limit: 10, offset: 0 });
  const readers = await members();
  expect(readers.members).toHaveLength(1);
  await createPostRepository(db).create(
    { id: "news", title: "News", slug: "news", authorId: "writer", ...content("Tide") },
    "writer",
  );
  const authors = createAuthorRepository(db);
  const byline = await authors.findById("writer");
  expect(byline).toMatchObject({ id: "writer", bio: "About" });
  expect(byline).not.toHaveProperty("recommendation_notifications");
  const revision = await publicRevision(db);
  await upgrade();
  const before = await rows();
  for (const enabled of [false, false, true]) {
    await drizzle(db)
      .update(user)
      .set({ recommendation_notifications: enabled })
      .where(eq(user.id, "writer"));
    expect(await rows()).toStrictEqual(
      before.map((row) =>
        row.id === "writer" ? { ...row, recommendation_notifications: Number(enabled) } : row,
      ),
    );
    const staff = await staffByIds(db, ["writer"]);
    expect(staff.get("writer")?.recommendation_notifications).toBe(enabled);
    expect(await authors.findById("writer")).toStrictEqual(byline);
    expect(await publicRevision(db)).toBe(revision);
    expect(await members()).toStrictEqual(readers);
  }
});

test("invalid Recommendations storage rolls back Comments, role, bio and public revision", async () => {
  await upgrade();
  const before = await rows();
  const revision = await publicRevision(db);
  for (const value of [null, 2, -1, "invalid"]) {
    await expect(
      db
        .prepare(`UPDATE staff_user SET recommendation_notifications = ?, comment_notifications = 1,
        role = 'Editor', bio = 'Unsaved' WHERE id = 'writer'`)
        .bind(value)
        .run(),
    ).rejects.toThrow(/constraint failed/i);
    expect(await rows()).toStrictEqual(before);
    expect(await publicRevision(db)).toBe(revision);
  }
});
