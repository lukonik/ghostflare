import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostRepository, createTagRepository, publicRevision, TagInputError } from "../src";
import { content } from "./content";
import { databaseRuntime, newsletterFixture, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;
let pages: ReturnType<typeof createPostRepository>;
let tags: ReturnType<typeof createTagRepository>;

const draft = {
  id: "news",
  title: "Harbor news",
  slug: "news",
  authorId: "owner",
  ...content("Tide"),
};
const list = { page: 1, limit: 10 };
const publicList = { ...list, public: true };

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  posts = createPostRepository(db);
  pages = createPostRepository(db, "page");
  tags = createTagRepository(db);
});
afterEach(async () => {
  vi.useRealTimers();
  await runtime.dispose();
});

test("sharing overrides persist across partial edits and rejected assignments", async () => {
  const tag = await tags.create({
    name: "Port",
    meta_title: "Port archive",
    twitter_title: "Port news",
    og_image: "https://example.test/archive.jpg",
    canonical_url: "https://example.test/archive/",
  });
  const entry = await pages.create(
    {
      ...draft,
      tags: [{ id: tag.id }],
      custom_excerpt: "Morning arrivals",
      meta_title: "Timetable",
      og_description: "This week's schedule",
      twitter_image: "https://example.test/schedule.jpg",
      canonical_url: "https://example.test/schedule/",
    },
    "owner",
  );
  const before = await publicRevision(db);
  const updated = await tags.edit(tag.id, tag.updatedAt, {
    twitter_title: null,
    canonical_url: null,
  });
  expect(updated).toMatchObject({
    meta_title: "Port archive",
    twitter_title: null,
    canonical_url: null,
  });
  expect(await publicRevision(db)).not.toBe(before);
  const current = await pages.edit(entry.id, entry.updatedAt, { meta_title: null });
  expect(current).toMatchObject({ custom_excerpt: "Morning arrivals", meta_title: null });
  const revision = await publicRevision(db);
  await expect(
    pages.edit(entry.id, current!.updatedAt, {
      og_description: "x".repeat(501),
      tags: [{ name: "Other" }],
    }),
  ).rejects.toThrow();
  expect(await publicRevision(db)).toBe(revision);
  expect(await pages.findPublicBySlug(entry.slug)).toMatchObject({
    custom_excerpt: "Morning arrivals",
    meta_title: null,
    og_description: "This week's schedule",
    twitter_image: "https://example.test/schedule.jpg",
    canonical_url: "https://example.test/schedule/",
    tags: [
      {
        meta_title: "Port archive",
        twitter_title: null,
        og_image: "https://example.test/archive.jpg",
      },
    ],
  });
  expect(await tags.findBySlug("other")).toBeNull();
});

test("inline names, normalized slugs and IDs preserve the first occurrence and order", async () => {
  const created = await posts.create(
    {
      ...draft,
      tags: [
        { name: "#Desk" },
        { name: "C" },
        { name: "C++" },
        { name: "C#" },
        { name: "c++" },
        { slug: "Port News" },
      ],
    },
    "owner",
  );
  const [desk, c, plus, sharp, port] = created.tags;
  expect(created.tags.map((tag) => tag.slug)).toEqual([
    "hash-desk",
    "c",
    "c-2",
    "c-3",
    "port-news",
  ]);
  expect(desk.visibility).toBe("internal");
  expect(port.name).toBe("port-news");
  expect(created.primaryTag).toBeNull();
  expect(await posts.findPublicById(created.id)).toMatchObject({
    tags: created.tags,
    primaryTag: null,
  });
  expect(await posts.listPublic({ ...list, primaryTag: "c" })).toEqual({ posts: [], total: 0 });
  expect(await posts.listPublic({ ...list, primaryTag: "hash-desk" })).toEqual({
    posts: [],
    total: 0,
  });
  expect(await posts.listPublic({ ...list, tag: "hash-desk" })).toMatchObject({ total: 1 });
  const saved = (await posts.edit(created.id, created.updatedAt, {
    tags: [
      { slug: "C 2" },
      { id: desk.id },
      { id: desk.id },
      { name: "C#" },
      { id: c.id },
      { name: "C++" },
    ],
  }))!;
  expect(saved.tags).toEqual([plus, desk, sharp, c]);
  expect(saved.primaryTag).toEqual(plus);
  expect(await posts.listPublic({ ...list, primaryTag: "c-2", tag: "hash-desk" })).toMatchObject({
    total: 1,
    posts: [{ tags: saved.tags, primaryTag: plus }],
  });
  const omitted = (await posts.edit(saved.id, saved.updatedAt, { title: "New title" }))!;
  expect(omitted.tags).toEqual(saved.tags);
  await expect(
    posts.edit(saved.id, omitted.updatedAt, { tags: [{ id: "missing" }] }),
  ).rejects.toThrow(TagInputError);
  expect(await posts.findByUuid(created.uuid)).toEqual(omitted);
  const cleared = await posts.edit(created.id, omitted.updatedAt, { tags: [] });
  expect(cleared).toMatchObject({ tags: [], primaryTag: null });
  expect((await tags.list(list)).total).toBe(5);
  expect(await tags.list(publicList)).toEqual({ rows: [], total: 5 });
});

test("archives scope published posts, keep internal tags, and count before paging", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const port = await tags.create({ name: "Port" });
  const desk = await tags.create({ name: "#Desk" });
  const island = await tags.create({ name: "Island" });
  const tagged = { ...draft, tags: [port, desk] };
  await posts.create(tagged, "owner");
  vi.advanceTimersByTime(1000);
  await posts.create(
    { ...tagged, id: "access", slug: "access", visibility: "members", tags: [port] },
    "owner",
  );
  await posts.create({ ...tagged, id: "private", slug: "private", tags: [port, island] });
  expect(await tags.findBySlug(island.slug, publicList)).toBeNull();
  const visit = await pages.create(
    { ...tagged, id: "visit", slug: "visit", tags: [port, island] },
    "owner",
  );
  expect(await tags.findById(port.id)).toMatchObject({ postCount: 4 });
  expect(await tags.findById(port.id, { public: true })).toMatchObject({ postCount: 2 });
  expect(await tags.findBySlug(island.slug, publicList)).toMatchObject({ postCount: 0 });
  expect(await posts.listPublic({ ...list, tagId: island.id, reader: "anonymous" })).toEqual({
    total: 0,
    posts: [],
  });
  expect(await tags.list(publicList)).toMatchObject({
    total: 3,
    rows: [
      { id: desk.id, postCount: 1 },
      { id: island.id, postCount: 0 },
      { id: port.id, postCount: 2 },
    ],
  });
  expect(await tags.list({ ...publicList, order: "count.posts desc", limit: 1 })).toMatchObject({
    total: 3,
    rows: [{ id: port.id, postCount: 2 }],
  });
  expect(await tags.list({ ...publicList, visibility: "internal" })).toMatchObject({
    total: 1,
    rows: [{ id: desk.id }],
  });
  expect(
    await posts.listAdmin(1, 1, "draft", undefined, [], undefined, { tagId: port.id }),
  ).toMatchObject({ total: 1, rows: [{ id: "private", tags: [port, island] }] });
  expect(await posts.listPublic({ ...list, tagId: port.id })).toMatchObject({
    total: 1,
    posts: [{ id: "news" }],
  });
  const archive = { ...list, reader: "anonymous" as const, tag: port.slug };
  expect(await posts.listPublic({ ...archive, page: 2, limit: 1 })).toMatchObject({
    total: 2,
    posts: [{ tags: [port, desk] }],
  });
  expect((await posts.listPublic(archive)).posts.find((post) => post.id === "access")?.html).toBe(
    "",
  );
  expect(await pages.listPublic(archive)).toMatchObject({ total: 1, posts: [{ id: "visit" }] });
  expect(await posts.listPublic({ ...archive, tag: "%" })).toEqual({ total: 0, posts: [] });
  const revision = await publicRevision(db);
  await pages.edit(visit.id, visit.updatedAt, { status: "draft" });
  expect(await publicRevision(db)).not.toBe(revision);
  expect(await tags.findBySlug(island.slug, publicList)).toBeNull();
  expect(await tags.list({ ...publicList, slug: island.slug })).toEqual({ total: 1, rows: [] });
});

test("tag edits advance the revision, reject stale updates, and delete only assignments", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const tag = await tags.create({ name: "New", description: "Harbor posts" });
  expect(tag.slug).toBe("new-tag");
  expect((await tags.create({ name: "New" })).slug).toBe("new-tag-2");
  const other = await tags.create({ name: "Island" });
  const post = await posts.create({ ...draft, tags: [tag, other] }, "owner");
  const before = await publicRevision(db);
  const updated = (await tags.edit(tag.id, tag.updatedAt, { name: "#Local", slug: "Ghost" }))!;
  expect(updated).toMatchObject({
    slug: "ghost-tag",
    visibility: "internal",
    description: "Harbor posts",
  });
  const changed = await publicRevision(db);
  expect(changed).not.toBe(before);
  expect(await tags.edit(tag.id, tag.updatedAt, { name: "Old" })).toBeNull();
  expect(await tags.remove(tag.id, tag.updatedAt)).toBeUndefined();
  expect(await publicRevision(db)).toBe(changed);
  expect(await posts.findPublicById(post.id)).toMatchObject({
    tags: [updated, other],
    primaryTag: null,
  });
  await tags.remove(tag.id, updated.updatedAt);
  expect(await publicRevision(db)).not.toBe(changed);
  expect(await posts.listPublic({ ...list, tag: other.slug })).toMatchObject({
    total: 1,
    posts: [{ tags: [other], primaryTag: other }],
  });
  expect(await posts.listPublic({ ...list, primaryTag: other.slug })).toEqual({
    total: 0,
    posts: [],
  });
  expect(
    await posts.listAdmin(1, 10, undefined, undefined, [], undefined, { primaryTag: other.slug }),
  ).toEqual({ total: 0, rows: [] });
  await posts.remove(post.id, post.updatedAt);
  expect(await tags.findById(other.id)).toMatchObject({ postCount: 0 });
  expect(await db.prepare("SELECT * FROM posts_tags").first()).toBeNull();
});

test("only the winning save can create tags or change order, even on a same-tick retry", async () => {
  const newsletter = await newsletterFixture(db);
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const created = await posts.create({ ...draft, tags: [{ name: "Port" }] });
  const edits = await Promise.all(
    ["A", "B"].map((name) =>
      posts.edit(created.id, created.updatedAt, {
        tags: [{ name }, ...created.tags],
        status: "published",
        newsletter,
      }),
    ),
  );
  expect(edits.filter(Boolean)).toHaveLength(1);
  const winner = edits.find(Boolean)!;
  const revision = await publicRevision(db);
  expect(await posts.edit(created.id, created.updatedAt, { tags: [{ name: "Stale" }] })).toBeNull();
  expect(
    await pages.edit(created.id, winner.updatedAt, { tags: [{ name: "Wrong type" }] }),
  ).toBeNull();
  expect(await publicRevision(db)).toBe(revision);
  expect(await posts.findById(created.id)).toEqual(winner);
  expect((await tags.list(list)).total).toBe(2);
  expect((await db.prepare("SELECT * FROM post_emails").all()).results).toHaveLength(1);
});

test("a failed link or email rolls back inline tags, assignments, publication and revision", async () => {
  const newsletter = await newsletterFixture(db);
  const created = await posts.create({ ...draft, tags: [{ name: "Original" }] });
  const initial = await publicRevision(db);
  const save = () =>
    posts.edit(created.id, created.updatedAt, {
      tags: [{ name: "Retry" }],
      status: "published",
      newsletter,
    });
  for (const table of ["posts_tags", "post_emails"]) {
    await db
      .prepare(`CREATE TRIGGER fail_write BEFORE INSERT ON ${table}
      BEGIN SELECT RAISE(ABORT, 'Write failed'); END`)
      .run();
    await expect(save()).rejects.toThrow(/Write failed/);
    expect(await posts.findById(created.id)).toEqual(created);
    expect(await tags.findBySlug("retry")).toBeNull();
    expect(await publicRevision(db)).toBe(initial);
    expect(await db.prepare("SELECT * FROM post_emails").first()).toBeNull();
    await db.prepare("DROP TRIGGER fail_write").run();
  }
  expect(await save()).toMatchObject({ status: "published", tags: [{ name: "Retry" }] });
  expect(await save()).toBeNull();
});

test("large bodies and more than 100 assignments round-trip without expanding the D1 row", async () => {
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const inputs = Array.from({ length: 105 }, (_, index) => ({ name: "Port " + index }));
  const post = await posts.create({ ...draft, ...large, tags: inputs }, "owner");
  expect(post.tags.map((tag) => tag.name)).toEqual(inputs.map((tag) => tag.name));
  expect(await posts.findById(post.id)).toEqual(post);
  expect((await posts.listPublic(list)).posts[0].tags).toEqual(post.tags);
});

test("concurrent inline creation reuses one identity across posts", async () => {
  const pair = await Promise.all(
    ["a", "b"].map((id) => posts.create({ ...draft, id, slug: id, tags: [{ name: "Ferry" }] })),
  );
  expect(pair[0].tags).toEqual(pair[1].tags);
  expect(await tags.list(list)).toMatchObject({ total: 1, rows: [{ postCount: 2 }] });
});
