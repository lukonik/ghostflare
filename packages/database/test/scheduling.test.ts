import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostRepository, publishDue, publicRevision } from "../src";
import { content } from "./content";
import { databaseRuntime, migrate, migrateThroughAuthors, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;
let pages: ReturnType<typeof createPostRepository>;

const due = "2027-01-01T00:00:00.000Z";
const tick = Date.parse(due);
const later = new Date(tick + 600_000).toISOString();
const draft = {
  id: "tide",
  slug: "tide",
  title: "Harbor tides",
  authorId: "writer",
  ...content("High tide at midnight."),
};
const schedule = { status: "scheduled", publishedAt: due } as const;
const upgrade = () => migrate(db, "0011_scheduling.sql");

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  posts = createPostRepository(db);
  pages = createPostRepository(db, "page");
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(tick - 300_000);
});

afterEach(async () => {
  vi.useRealTimers();
  await runtime.dispose();
});

test("a failed upgrade rolls back and retry preserves bylines, tags, pending mail and page settings", async () => {
  const saved = await posts.create({
    ...draft,
    authorIds: ["writer", "owner"],
    tags: [{ name: "Sea" }, { name: "#Port" }],
  });
  const live = await posts.edit(saved.id, saved.updatedAt, {
    status: "published",
    publisherId: "owner",
    newsletterId: "daily",
  });
  const page = await pages.create({
    ...draft,
    id: "about",
    slug: "about",
    showTitleAndFeatureImage: false,
  });
  const before = await publicRevision(db);
  const check = async () => {
    expect(await posts.findByUuid(saved.uuid)).toEqual(live);
    expect(await pages.findById(page.id)).toEqual(page);
    expect(await db.prepare("SELECT * FROM post_emails").first()).toEqual({
      post_id: saved.id,
      newsletter_id: "daily",
      status: "pending",
    });
    expect(await publicRevision(db)).toBe(before);
    expect(await db.prepare("PRAGMA foreign_key_check").first()).toBeNull();
  };
  await db
    .prepare(`CREATE TRIGGER fail_restore BEFORE INSERT ON posts_tags
    BEGIN SELECT RAISE(ABORT, 'restore failed'); END`)
    .run();
  await expect(upgrade()).rejects.toThrow(/restore failed/);
  await check();
  await db.prepare("DROP TRIGGER fail_restore").run();
  await upgrade();
  await check();
  const added = await pages.create({ ...draft, id: "visit", slug: "visit" }, "owner");
  const changed = await publicRevision(db);
  expect(changed).not.toBe(before);
  await pages.remove(added.id, added.updatedAt);
  expect(await publicRevision(db)).not.toBe(changed);
});

test("a tick publishes both types once at the deadline and stale writes cannot undo it", async () => {
  await upgrade();
  const saved = await posts.create(draft);
  const scheduled = (await posts.edit(saved.id, saved.updatedAt, {
    ...schedule,
    publisherId: "writer",
    tags: [{ name: "Sea" }],
  }))!;
  expect(scheduled.publishedBy).toBeNull();
  const page = await pages.create({
    ...draft,
    ...schedule,
    id: "page",
    slug: "page",
    visibility: "members",
  });
  expect(page.publishedBy).toBeNull();
  const before = await publicRevision(db);
  expect(await publishDue(db, tick - 1)).toBe(0);
  expect(await publicRevision(db)).toBe(before);
  expect(await posts.findPublicBySlug(saved.slug)).toBeNull();
  expect(await pages.findPublicById(page.id, "member")).toBeNull();
  expect(await posts.findByUuid(saved.uuid)).toEqual(scheduled);
  expect(await posts.listAdmin(1, 1, "scheduled", "writer")).toMatchObject({
    total: 1,
    rows: [{ id: saved.id, publishedAt: due, tags: [{ name: "Sea" }] }],
  });
  expect((await Promise.all([publishDue(db, tick), publishDue(db, tick)])).sort()).toEqual([0, 2]);
  const live = await publicRevision(db);
  expect(live).not.toBe(before);
  expect(await publishDue(db, tick)).toBe(0);
  expect(
    await posts.edit(saved.id, scheduled.updatedAt, {
      status: "draft",
      tags: [],
      authorIds: ["guest"],
    }),
  ).toBeNull();
  expect(await pages.remove(page.id, page.updatedAt)).toBeUndefined();
  expect(await posts.findById(saved.id)).toEqual({
    ...scheduled,
    updatedAt: due,
    status: "published",
    publishedBy: "owner",
  });
  expect(await posts.findPublicBySlug(saved.slug)).toMatchObject({
    html: draft.html,
    publishedAt: due,
  });
  expect(await pages.findPublicById(page.id, "anonymous")).toMatchObject({ html: "" });
  expect(await pages.findPublicById(page.id, "member")).toMatchObject({ html: draft.html });
  expect((await pages.findById(page.id))?.publishedBy).toBe("owner");
  expect(await publicRevision(db)).toBe(live);
  expect(await db.prepare("SELECT * FROM post_emails").first()).toBeNull();
});

test("scheduling and cancellation preserve a former publisher until the current Owner publishes", async () => {
  await upgrade();
  const published = await posts.create(draft, "writer");
  const withdrawn = (await posts.edit(published.id, published.updatedAt, { status: "draft" }))!;
  const planned = (await posts.edit(published.id, withdrawn.updatedAt, {
    ...schedule,
    publisherId: "owner",
  }))!;
  const moved = (await posts.edit(published.id, planned.updatedAt, {
    publishedAt: later,
    publisherId: "owner",
  }))!;
  const cancelled = (await posts.edit(published.id, moved.updatedAt, { status: "draft" }))!;
  for (const post of [withdrawn, planned, moved, cancelled]) {
    expect(post.publishedBy).toBe("writer");
  }
  const queued = await posts.edit(published.id, cancelled.updatedAt, schedule);
  await db.prepare("UPDATE staff_user SET role = 'Administrator' WHERE id = 'owner'").run();
  const before = await publicRevision(db);
  await expect(publishDue(db, tick)).rejects.toThrow(/published_requires_publisher/);
  expect(await posts.findById(published.id)).toEqual(queued);
  expect(await publicRevision(db)).toBe(before);
  await db.prepare("UPDATE staff_user SET role = 'Owner' WHERE id = 'guest'").run();
  expect(await publishDue(db, tick)).toBe(1);
  expect(await posts.findById(published.id)).toMatchObject({
    status: "published",
    publishedBy: "guest",
    publishedAt: due,
  });
});

test("rescheduling, cancellation, deletion and manual publication supersede the original tick", async () => {
  await upgrade();
  const plan = (id: string) => posts.create({ ...draft, id, slug: id, ...schedule });
  const moved = await plan("later");
  const rescheduled = (await posts.edit(moved.id, moved.updatedAt, {
    publishedAt: later,
    publisherId: "owner",
  }))!;
  expect(rescheduled.publishedBy).toBeNull();
  const cancelled = await plan("cancel");
  expect(await posts.listAdmin(1, 1, "scheduled")).toMatchObject({
    total: 2,
    rows: [{ id: moved.id, publishedAt: later }],
  });
  const kept = await posts.edit(cancelled.id, cancelled.updatedAt, { status: "draft" });
  expect(kept).toMatchObject({ status: "draft", publishedAt: due, publishedBy: null });
  const deleted = await plan("remove");
  await posts.remove(deleted.id, deleted.updatedAt);
  const manual = await plan("manual");
  const live = (await posts.edit(manual.id, manual.updatedAt, {
    status: "published",
    publishedAt: null,
    publisherId: "owner",
  }))!;
  expect(live).toMatchObject({ publishedAt: live.updatedAt, publishedBy: "owner" });
  expect(
    await posts.edit(live.id, live.updatedAt, { ...schedule, tags: [{ name: "Bad" }] }),
  ).toBeNull();
  expect((await posts.listAdmin(1, 3)).rows.map(({ id }) => id)).toEqual([
    "later",
    "cancel",
    "manual",
  ]);
  const before = await publicRevision(db);
  expect(await publishDue(db, tick)).toBe(0);
  expect(await publicRevision(db)).toBe(before);
  expect(await posts.findById(moved.id)).toEqual(rescheduled);
  expect(await publishDue(db, Date.parse(later) + 60_000)).toBe(1);
  expect(await posts.findById(moved.id)).toMatchObject({
    status: "published",
    publishedAt: later,
    publishedBy: "owner",
  });
  expect(await posts.findById(cancelled.id)).toEqual(kept);
  expect(await posts.findById(manual.id)).toEqual(live);
  expect(await posts.findById(deleted.id)).toBeNull();
});

test("a failed tick keeps a large document private and retry advances a late edit's version", async () => {
  await upgrade();
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const planned = await posts.create({ ...draft, ...schedule, ...large });
  vi.setSystemTime(tick + 999);
  const edited = (await posts.edit(planned.id, planned.updatedAt, {
    title: "Last change",
    publisherId: "writer",
    status: "scheduled",
  }))!;
  const before = await publicRevision(db);
  await db
    .prepare(`CREATE TRIGGER fail_revision BEFORE UPDATE ON public_revision
    BEGIN SELECT RAISE(ABORT, 'revision failed'); END`)
    .run();
  await expect(publishDue(db, tick)).rejects.toThrow(/revision failed/);
  expect(await posts.findByUuid(planned.uuid)).toEqual(edited);
  expect(await posts.findPublicById(planned.id)).toBeNull();
  expect(await publicRevision(db)).toBe(before);
  await db.prepare("DROP TRIGGER fail_revision").run();
  expect(await publishDue(db, tick)).toBe(1);
  const reopened = (await posts.findById(planned.id))!;
  expect(reopened).toMatchObject({
    updatedAt: new Date(tick + 1000).toISOString(),
    publishedAt: due,
    publishedBy: "owner",
    title: edited.title,
  });
  expect(reopened.lexical === large.lexical).toBe(true);
  expect((await posts.findPublicById(planned.id))?.html === large.html).toBe(true);
  expect(await posts.edit(planned.id, edited.updatedAt, { status: "draft" })).toBeNull();
  expect(await publishDue(db, tick + 60_000)).toBe(0);
});

test("invalid deadlines roll back assignment writes and only a canonical UTC schedule enters the due index", async () => {
  await upgrade();
  const saved = await posts.create(draft);
  const before = await publicRevision(db);
  for (const publishedAt of [null, "invalid", "2027-01-01T01:00:00+01:00"]) {
    await expect(
      posts.edit(saved.id, saved.updatedAt, {
        status: "scheduled",
        publishedAt,
        publisherId: "owner",
        tags: [{ name: "Rejected" }],
        authorIds: ["owner"],
      }),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining("CHECK constraint") } });
    expect(await posts.findById(saved.id)).toEqual(saved);
    expect(await publicRevision(db)).toBe(before);
  }
  const planned = (await posts.edit(saved.id, saved.updatedAt, {
    ...schedule,
    publisherId: "owner",
  }))!;
  const cancelled = (await posts.edit(saved.id, planned.updatedAt, {
    status: "draft",
    publishedAt: null,
  }))!;
  expect(cancelled).toMatchObject({ status: "draft", publishedAt: null, publishedBy: null });
  const direct = (await posts.edit(saved.id, cancelled.updatedAt, {
    status: "published",
    publishedAt: later,
    publisherId: "writer",
  }))!;
  expect(await posts.findPublicById(saved.id)).toMatchObject({ publishedAt: later });
  const edited = (await posts.edit(saved.id, direct.updatedAt, {
    publishedAt: null,
    publisherId: "owner",
  }))!;
  expect(edited).toMatchObject({ publishedAt: edited.updatedAt, publishedBy: "writer" });
  expect(await publishDue(db, Date.parse(later))).toBe(0);
});
