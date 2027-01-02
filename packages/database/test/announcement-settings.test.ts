import { afterEach, beforeEach, expect, test } from "vitest";
import { publicRevision } from "../src";
import {
  adminPublicationSettings,
  publicationSettings,
  updatePublicationSettings,
} from "../src/staff";
import {
  databaseRuntime,
  migrate,
  migrateThroughAuthors,
  migrateThroughLocale,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const upgrade = () => migrate(db, "0038_announcement_settings.sql");
const notice = {
  announcement_content: "<p>Private notice</p>",
  announcement_visibility: '["free_members"]',
  announcement_background: "light",
} as const;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrateThroughLocale(db);
  await migrate(db, "0037_staff_comment_notifications.sql");
});
afterEach(async () => runtime.dispose());

test("the announcement migration preserves existing publication and staff metadata", async () => {
  await db
    .prepare(`INSERT INTO publication(id,title,description,locale,timezone,members_support_address)
  VALUES(1,'Harbor','Schedules','de','Pacific/Auckland','crew@example.test')`)
    .run();
  await db.prepare("UPDATE staff_user SET comment_notifications = 0 WHERE id = 'owner'").run();
  const raw = () => db.prepare("SELECT * FROM publication").first();
  const before = await raw();
  const revision = await publicRevision(db);
  await upgrade();
  expect(await raw()).toEqual({
    ...before,
    announcement_content: null,
    announcement_visibility: "[]",
    announcement_background: "dark",
  });
  expect(
    await db
      .prepare("SELECT comment_notifications FROM staff_user WHERE id = 'owner'")
      .first("comment_notifications"),
  ).toBe(0);
  expect(await publicRevision(db)).toBe(revision);
});

test("partial edits on a new site preserve other settings and do not publish the notice", async () => {
  await upgrade();
  await db.prepare("INSERT INTO publication(id,title) VALUES(1,'Harbor')").run();
  const initial = await adminPublicationSettings(db);
  const site = await publicationSettings(db);
  expect(initial).toMatchObject({
    announcement_content: null,
    announcement_visibility: "[]",
    announcement_background: "dark",
  });
  for (const key of Object.keys(notice)) expect(site).not.toHaveProperty(key);
  expect(await updatePublicationSettings(db, "owner", notice)).toEqual({ ...initial, ...notice });
  expect(await publicationSettings(db)).toEqual(site);
  await db.prepare("UPDATE staff_user SET role='Administrator' WHERE id='writer'").run();
  // A variation selector counts with its glyph in Ghost's setting validator.
  const body = { announcement_content: "⛴️".repeat(65535) };
  const details = { title: "Schedules" };
  await Promise.all([
    updatePublicationSettings(db, "writer", body),
    updatePublicationSettings(db, "owner", details),
  ]);
  const saved = { ...initial, ...notice, ...body, ...details };
  expect(await adminPublicationSettings(db)).toEqual(saved);
  expect(await publicationSettings(db)).toEqual({ ...site, ...details });
  const revision = await publicRevision(db);
  await db.prepare("UPDATE staff_user SET role='Author' WHERE id='writer'").run();
  expect(await updatePublicationSettings(db, "writer", notice)).toBeNull();
  expect(await adminPublicationSettings(db)).toEqual(saved);
  expect(await publicRevision(db)).toBe(revision);
  expect(await updatePublicationSettings(db, "owner", { announcement_content: null })).toEqual({
    ...saved,
    announcement_content: null,
  });
});

test("a rejected stored value rolls back the title and revision as well", async () => {
  await upgrade();
  await db.prepare("INSERT INTO publication(id,title) VALUES(1,'Harbor')").run();
  const before = await updatePublicationSettings(db, "owner", notice);
  const revision = await publicRevision(db);
  for (const [key, value] of [
    ["announcement_background", "blue"],
    ["announcement_visibility", "{}"],
    ["announcement_visibility", "not JSON"],
  ]) {
    await expect(
      db
        .prepare("UPDATE publication SET title = 'Lost', " + key + " = ?")
        .bind(value)
        .run(),
    ).rejects.toThrow();
    expect(await adminPublicationSettings(db)).toEqual(before);
    expect(await publicRevision(db)).toBe(revision);
  }
});
