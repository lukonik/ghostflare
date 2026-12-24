import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostRepository, publicRevision } from "../src";
import { content } from "./content";
import {
  databaseRuntime,
  newsletterFixture,
  migrate,
  migrateAfterAuthors,
  migrateLegacyPosts,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;
let pages: ReturnType<typeof createPostRepository>;

const draft = {
  id: "about",
  title: "About",
  slug: "about",
  authorId: "owner",
  ...content("Harbor office"),
};

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateLegacyPosts(db);
  // Upgrade a publication that already has a published post and pending delivery.
  const now = new Date().toISOString();
  await db
    .prepare(`INSERT INTO posts
    (id, uuid, title, slug, author_id, lexical, html, visibility, status,
     created_at, updated_at, published_at, published_by)
    VALUES ('1', 'old-uuid', 'News', 'news', 'owner', ?, ?, 'public', 'published',
            ?, ?, ?, 'owner')`)
    .bind(draft.lexical, draft.html, now, now, now)
    .run();
  await db.prepare("INSERT INTO post_emails VALUES ('1', 'daily', 'pending')").run();
  await migrate(db, "0008_pages.sql");
  await migrate(db, "0009_tags.sql");
  await migrate(db, "0010_authors.sql");
  await migrateAfterAuthors(db);
  posts = createPostRepository(db);
  pages = createPostRepository(db, "page");
});

afterEach(async () => {
  vi.useRealTimers();
  await runtime.dispose();
});

test("upgraded posts and new pages share slugs but cannot read or change one another", async () => {
  const newsletter = await newsletterFixture(db);
  const post = (await posts.findByUuid("old-uuid"))!;
  expect(post).toMatchObject({
    type: "post",
    featureImage: null,
    featureImageAlt: null,
    showTitleAndFeatureImage: true,
    tags: [],
    primaryTag: null,
    authors: [{ id: "owner", slug: "owner" }],
    primaryAuthor: { id: "owner", name: "Owner Name" },
    lexical: draft.lexical,
  });
  const page = await pages.create(draft);
  expect(page).toMatchObject({ type: "page", showTitleAndFeatureImage: true });
  const before = await publicRevision(db);
  const slugConflict = {
    cause: { message: expect.stringContaining("UNIQUE constraint failed: posts.slug") },
  };
  for (const [repo, other] of [
    [pages, post],
    [posts, page],
  ] as const) {
    expect(await repo.availableSlug(other.slug)).toBe(other.slug + "-2");
    expect(await repo.findById(other.id)).toBeNull();
    expect(await repo.findBySlug(other.slug)).toBeNull();
    expect(await repo.findByUuid(other.uuid)).toBeNull();
    expect(await repo.findPublicBySlug(other.slug)).toBeNull();
    expect(await repo.findPublicById(other.id)).toBeNull();
    expect(await repo.edit(other.id, other.updatedAt, { title: "Rejected" })).toBeNull();
    expect(await repo.remove(other.id, other.updatedAt)).toBeUndefined();
    await expect(
      repo.create({ ...draft, id: "duplicate", slug: other.slug }),
    ).rejects.toMatchObject(slugConflict);
  }
  await expect(
    pages.edit(page.id, page.updatedAt, { slug: post.slug, status: "published" }),
  ).rejects.toMatchObject(slugConflict);
  await expect(
    pages.edit(page.id, page.updatedAt, { status: "published", newsletter }),
  ).rejects.toThrow(/newsletter/);
  expect(await pages.findBySlug(page.slug)).toEqual(page);
  expect(await posts.findById(post.id)).toEqual(post);
  expect(await publicRevision(db)).toBe(before);
  expect(
    (await db.prepare("SELECT post_id, newsletter_id, status FROM post_emails").all()).results,
  ).toEqual([{ post_id: "1", newsletter_id: "daily", status: "pending" }]);
  const withdrawn = (await posts.edit(post.id, post.updatedAt, { status: "draft" }))!;
  expect(
    await posts.edit(post.id, withdrawn.updatedAt, { status: "published", newsletter }),
  ).toBeNull();
  expect(await posts.findById(post.id)).toEqual(withdrawn);
  expect(await db.prepare("SELECT * FROM newsletter_recipients").first()).toBeNull();
  await posts.remove(post.id, withdrawn.updatedAt);
  expect(await posts.findById(post.id)).toBeNull();
  expect(
    await db.prepare("select status, id, requested_at from post_emails where post_id='1'").first(),
  ).toEqual({ status: "pending", id: null, requested_at: null });
});

test("slug selection stops at the first free number across posts and pages", async () => {
  // The upgraded publication has a published post at /news/. Fill a long
  // run of draft page slugs, including the transition from -999 to -1000.
  const slugs = Array.from({ length: 999 }, (_, i) => "news-" + (i + 2));
  slugs.push("news-010", "news-10-extra", "news-1002", "news-2-2");
  await db
    .prepare(`INSERT INTO posts
      (id, uuid, title, slug, author_id, lexical, html, visibility, status, type, created_at, updated_at)
      SELECT value, value, 'News', value, 'owner', ?, ?, 'public', 'draft', 'page', ?, ?
      FROM json_each(?)`)
    .bind(draft.lexical, draft.html, "2026-12-01", "2026-12-01", JSON.stringify(slugs))
    .run();
  expect(await posts.availableSlug("news")).toBe("news-1001");
  expect(await pages.availableSlug("news", "1")).toBe("news");
  expect(await posts.availableSlug("news", "news")).toBe("news-1001");
  expect(await pages.availableSlug("news-2")).toBe("news-2-3");
  expect(await pages.availableSlug("news", "news-32")).toBe("news-32");

  await db.prepare("DELETE FROM posts WHERE slug = 'news-10'").run();
  expect(await pages.availableSlug("news")).toBe("news-10");
  expect(await pages.availableSlug("news", "news-32")).toBe("news-10");
  expect(await posts.availableSlug("news-10")).toBe("news-10");
});

test("page preview survives edits and withdrawal while public reads follow the current revision", async () => {
  const before = await publicRevision(db);
  const page = await pages.create({ ...draft, showTitleAndFeatureImage: false });
  expect(await pages.findByUuid(page.uuid)).toEqual(page);
  expect(await pages.findPublicById(page.id, "member")).toBeNull();
  expect(await publicRevision(db)).toBe(before);
  const published = (await pages.edit(page.id, page.updatedAt, { status: "published" }))!;
  const live = await publicRevision(db);
  expect(live).not.toBe(before);
  expect(await pages.edit(page.id, page.updatedAt, { status: "draft" })).toBeNull();
  expect(await pages.remove(page.id, page.updatedAt)).toBeUndefined();
  expect(await publicRevision(db)).toBe(live);
  const detail = await pages.findPublicById(page.id);
  expect(detail).toMatchObject({ type: "page", html: draft.html, showTitleAndFeatureImage: false });
  expect(detail).not.toHaveProperty("uuid");
  expect(detail).not.toHaveProperty("lexical");
  expect(await pages.findPublicBySlug(page.slug)).toEqual(detail);
  expect(await posts.findPublicBySlug(page.slug)).toBeNull();
  expect(await posts.findPublicById(page.id)).toBeNull();
  const updated = (await pages.edit(page.id, published.updatedAt, {
    showTitleAndFeatureImage: true,
    visibility: "members",
    ...content("Private"),
  }))!;
  const gated = await publicRevision(db);
  expect(gated).not.toBe(live);
  expect(await pages.findPublicById(page.id)).toBeNull();
  expect(await pages.findPublicBySlug(page.slug, "anonymous")).toMatchObject({ html: "" });
  expect(await pages.findPublicById(page.id, "member")).toMatchObject({
    html: "<p>Private</p>",
    showTitleAndFeatureImage: true,
  });
  const withdrawn = (await pages.edit(page.id, updated.updatedAt, { status: "draft" }))!;
  expect(await publicRevision(db)).not.toBe(gated);
  expect(await pages.findPublicBySlug(page.slug, "member")).toBeNull();
  expect(await pages.findByUuid(page.uuid)).toEqual(withdrawn);
  expect(await pages.remove(page.id, withdrawn.updatedAt)).toEqual({ id: page.id });
  expect(await pages.findByUuid(page.uuid)).toBeNull();
});

test("counts and paginates pages by title without adding them to post feeds", async () => {
  await pages.create(draft, "owner");
  await pages.create({ ...draft, id: "visit", title: "Visit", slug: "visit" }, "owner");
  await pages.create({ ...draft, id: "draft", title: "A", slug: "draft" });
  expect(await pages.listAdmin(1, 1, { status: "published", authorId: "owner" })).toMatchObject({
    total: 2,
    rows: [{ type: "page" }],
  });
  expect(await posts.listAdmin(1, 10)).toMatchObject({ total: 1, rows: [{ id: "1" }] });
  const list = { page: 1, limit: 1, authorId: "owner" };
  expect(await pages.listPublic(list)).toMatchObject({ total: 2, posts: [{ id: "about" }] });
  expect(await pages.listPublic({ ...list, page: 2 })).toMatchObject({
    total: 2,
    posts: [{ id: "visit" }],
  });
  expect(await posts.listPublic(list)).toMatchObject({ total: 1, posts: [{ id: "1" }] });
});

test("both page listings match an exact slug before counting and paginating", async () => {
  await pages.create({ ...draft, title: "Our office" }, "owner");
  await pages.create({ ...draft, id: "team", title: "About us", slug: "about-us" }, "owner");
  const admin = (page: number, slug: string) =>
    pages.listAdmin(page, 1, { status: "published", authorId: "owner", formats: ["html"], slug });
  const browse = (page: number, slug: string) => pages.listPublic({ page, limit: 1, slug });
  expect(await admin(1, "about")).toMatchObject({ total: 1, rows: [{ id: "about" }] });
  expect(await browse(1, "about")).toMatchObject({ total: 1, posts: [{ id: "about" }] });
  expect(await admin(2, "about")).toEqual({ total: 1, rows: [] });
  expect(await browse(2, "about")).toEqual({ total: 1, posts: [] });
  expect(await admin(1, "about%")).toEqual({ total: 0, rows: [] });
  expect(await browse(1, "about%")).toEqual({ total: 0, posts: [] });
});

test("Admin lists drafts before newer publications and fetches only requested post and page formats", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const create = (id: string, publishBy?: string) =>
    pages.create({ ...draft, id, slug: id }, publishBy);
  const withdrawn = await create("withdrawn", "owner");
  await pages.edit(withdrawn.id, withdrawn.updatedAt, { status: "draft" });
  vi.advanceTimersByTime(1000);
  await create("a");
  await create("b");
  const old = await create("old", "owner");
  vi.advanceTimersByTime(1000);
  await create("new", "owner");
  vi.advanceTimersByTime(1000);
  await pages.edit(old.id, old.updatedAt, { title: "Latest edit" });

  const first = await pages.listAdmin(1, 3);
  expect(first.total).toBe(5);
  expect(first.rows.map((row) => row.id)).toEqual(["b", "a", "withdrawn"]);
  expect(first.rows[0]).toMatchObject({ lexical: draft.lexical });
  expect(first.rows[0]).not.toHaveProperty("html");
  const second = await pages.listAdmin(2, 3, { formats: ["html"] });
  expect(second.rows.map((row) => row.id)).toEqual(["new", "old"]);
  expect(second.rows[0]).toMatchObject({ html: draft.html });
  expect(second.rows[0]).not.toHaveProperty("lexical");
  const both = ["lexical", "html"];
  const page = await pages.listAdmin(1, 1, { status: "draft", authorId: "owner", formats: both });
  expect(page.rows[0]).toMatchObject({ lexical: draft.lexical, html: draft.html });
  const post = await posts.listAdmin(1, 1, { formats: both });
  expect(post.rows[0]).toMatchObject({ lexical: draft.lexical, html: draft.html });
  const brief = await posts.listAdmin(1, 1, { formats: ["mobiledoc"] });
  expect(brief.rows[0]).not.toHaveProperty("lexical");
  expect(brief.rows[0]).not.toHaveProperty("html");
});

test("a failed revision update leaves a large draft intact for a single successful retry", async () => {
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const page = await pages.create({ ...draft, ...large });
  const before = await publicRevision(db);
  await db
    .prepare(`CREATE TRIGGER fail_revision BEFORE UPDATE ON public_revision
    BEGIN SELECT RAISE(ABORT, 'Revision failed'); END`)
    .run();
  const publish = () => pages.edit(page.id, page.updatedAt, { status: "published" });
  await expect(publish()).rejects.toMatchObject({
    cause: { message: expect.stringContaining("Revision failed") },
  });
  expect(await publicRevision(db)).toBe(before);
  expect(await pages.findPublicBySlug(page.slug)).toBeNull();
  expect(await pages.findByUuid(page.uuid)).toEqual(page);
  await db.prepare("DROP TRIGGER fail_revision").run();
  expect((await publish())?.lexical === large.lexical).toBe(true);
  expect(await publish()).toBeNull();
  expect((await pages.findPublicBySlug(page.slug))?.html === large.html).toBe(true);
  expect(await publicRevision(db)).not.toBe(before);
});
