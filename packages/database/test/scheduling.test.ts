import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createPostRepository,
  listPostRevisions,
  publishDue,
  publicRevision,
  type ScheduledPublication,
} from "../src";
import { content } from "./content";
import {
  databaseRuntime,
  migrate,
  migrateAfterAuthors,
  migrateThroughAuthors,
  migrateThroughPortal,
  type TestDatabase,
} from "./d1";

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
const upgrade = () => migrateAfterAuthors(db);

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
  // Seed the 0010 schema directly. Today's repository expects feature image columns.
  await db.batch([
    db
      .prepare(`INSERT INTO posts
      (id, uuid, title, slug, author_id, lexical, html, visibility, status, created_at,
       updated_at, published_at, published_by, type, show_title_and_feature_image)
      VALUES ('tide','one','Tide','tide','writer',?,?,'public','published',?,?,?,'owner','post',1),
             ('about','two','About','about','writer',?,?,'public','draft',?,?,NULL,NULL,'page',0)`)
      .bind(draft.lexical, draft.html, due, due, due, draft.lexical, draft.html, due, due),
    db.prepare(
      `INSERT INTO posts_authors VALUES ('tide','writer',0), ('tide','owner',1), ('about','writer',0)`,
    ),
    db
      .prepare(
        `INSERT INTO tags VALUES ('a','Sea','sea',NULL,'public',?,?), ('b','#Port','hash-port',NULL,'internal',?,?)`,
      )
      .bind(due, due, due, due),
    db.prepare("INSERT INTO posts_tags VALUES ('tide','a',0), ('tide','b',1)"),
    db.prepare("INSERT INTO post_emails VALUES ('tide','daily','pending')"),
  ]);
  const snapshot = async () =>
    (
      await db.batch([
        db.prepare("SELECT * FROM posts ORDER BY id"),
        db.prepare("SELECT * FROM posts_authors ORDER BY post_id, sort_order"),
        db.prepare("SELECT * FROM posts_tags ORDER BY post_id, sort_order"),
        db.prepare("SELECT * FROM post_emails"),
      ])
    ).map(({ results }) => results);
  const original = await snapshot();
  const before = await publicRevision(db);
  const check = async () => {
    expect(await snapshot()).toEqual(original);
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
  await migrate(db, "0011_scheduling.sql");
  await check();
  await db
    .prepare(`CREATE TRIGGER fail_revision BEFORE UPDATE ON public_revision
    BEGIN SELECT RAISE(ABORT, 'revision failed'); END`)
    .run();
  await expect(migrate(db, "0012_feature_images.sql")).rejects.toThrow(/revision failed/);
  await check();
  await db.prepare("DROP TRIGGER fail_revision").run();
  await migrate(db, "0012_feature_images.sql");
  await migrate(db, "0013_featured_posts.sql");
  await migrate(db, "0014_sharing_metadata.sql");
  await migrate(db, "0015_member_preferences.sql");
  await migrate(db, "0016_tiers.sql");
  await migrate(db, "0017_paid_subscriptions.sql");
  await migrate(db, "0018_newsletter_audience.sql");
  const migrated = await publicRevision(db);
  expect(migrated).not.toBe(before);
  expect(await posts.findByUuid("one")).toMatchObject({
    featured: false,
    email_subject: null,
    custom_excerpt: null,
    meta_title: null,
    featureImage: null,
    featureImageAlt: null,
    authors: [{ id: "writer" }, { id: "owner" }],
    tags: [{ name: "Sea" }, { name: "#Port" }],
  });
  expect(await pages.findById("about")).toMatchObject({
    featureImage: null,
    featureImageAlt: null,
    showTitleAndFeatureImage: false,
  });
  const added = await pages.create({ ...draft, id: "visit", slug: "visit" }, "owner");
  const changed = await publicRevision(db);
  expect(changed).not.toBe(migrated);
  await pages.remove(added.id, added.updatedAt);
  expect(await publicRevision(db)).not.toBe(changed);
});

test("upgrading existing web schedules never enrolls them in a newsletter", async () => {
  await migrateThroughPortal(db);
  const planned = await posts.create({ ...draft, ...schedule });
  const before = await publicRevision(db);
  await migrate(db, "0032_scheduled_newsletters.sql");
  expect(await posts.findById(planned.id)).toEqual(planned);
  expect(await publicRevision(db)).toBe(before);
  expect(await publishDue(db, tick)).toBe(1);
  expect(await posts.findPublicById(planned.id)).toMatchObject({ id: planned.id });
  expect(await db.prepare("SELECT * FROM post_emails").first()).toBeNull();
});

test("a tick publishes both types once at the deadline and stale writes cannot undo it", async () => {
  await upgrade();
  const saved = await posts.create(draft);
  const image = { featureImage: "/content/images/tide.jpg", featureImageAlt: "High tide" };
  const scheduled = (await posts.edit(saved.id, saved.updatedAt, {
    ...schedule,
    ...image,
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
  expect(await posts.listAdmin(1, 1, { status: "scheduled", authorId: "writer" })).toMatchObject({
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
    ...image,
    html: draft.html,
    publishedAt: due,
  });
  expect(await pages.findPublicById(page.id, "anonymous")).toMatchObject({ html: "" });
  expect(await pages.findPublicById(page.id, "member")).toMatchObject({ html: draft.html });
  expect((await pages.findById(page.id))?.publishedBy).toBe("owner");
  expect(await publicRevision(db)).toBe(live);
  expect(await db.prepare("SELECT * FROM post_emails").first()).toBeNull();
});

test("only the committed tick reports the before and after versions of due posts", async () => {
  await upgrade();
  await pages.create({ ...draft, ...schedule, id: "page", slug: "page" });
  await posts.create({ ...draft, ...schedule, id: "later", slug: "later", publishedAt: later });
  vi.setSystemTime(tick + 999);
  const post = await posts.create({ ...draft, ...schedule });
  const notify = vi.fn(async (published: ScheduledPublication[]) => {
    expect((await posts.findById(post.id))?.updatedAt).toBe(published[0].updatedAt);
  });
  await db.prepare("UPDATE staff_user SET role = 'Administrator' WHERE id = 'owner'").run();
  await expect(publishDue(db, tick, notify)).rejects.toThrow(/published_requires_publisher/);
  expect(notify).not.toHaveBeenCalled();
  await db.prepare("UPDATE staff_user SET role = 'Owner' WHERE id = 'owner'").run();
  const counts = await Promise.all([publishDue(db, tick, notify), publishDue(db, tick, notify)]);
  expect(counts.sort()).toEqual([0, 2]);
  expect(notify).toHaveBeenCalledExactlyOnceWith([
    {
      id: post.id,
      previousUpdatedAt: post.updatedAt,
      updatedAt: new Date(tick + 1000).toISOString(),
    },
  ]);
  const through = new Date(tick + 1000).toISOString();
  expect(await listPostRevisions(db, post.id, through)).toMatchObject([
    { reason: "initial_revision", author_id: "writer", post_status: "scheduled" },
    { reason: "published", author_id: "owner", created_at: through },
  ]);
  expect(await listPostRevisions(db, "page", through)).toEqual([]);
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
  expect(await posts.listAdmin(1, 1, { status: "scheduled" })).toMatchObject({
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

test.each([1140, 1160])("retries a failed tick with %i paragraphs", async (count) => {
  await upgrade();
  const large = content("Šibenik ⛴ ".repeat(60), count);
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
  const revisions = await listPostRevisions(db, planned.id, reopened.updatedAt);
  expect(revisions.map(({ reason }) => reason)).toEqual(["initial_revision", "published"]);
  expect(revisions.every(({ lexical }) => lexical === large.lexical)).toBe(true);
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
