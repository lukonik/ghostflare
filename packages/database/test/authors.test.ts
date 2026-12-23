import { eq, getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  AuthorInputError,
  createAuthorRepository,
  createPostRepository,
  createTagRepository,
  publicRevision,
} from "../src";
import { authorPostCount, staffByIds, user } from "../src/staff";
import { content } from "./content";
import { databaseRuntime, newsletterFixture, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;
let authors: ReturnType<typeof createAuthorRepository>;

const draft = {
  id: "news",
  title: "Harbor news",
  slug: "news",
  authorId: "owner",
  ...content("Tide"),
};
const list = { page: 1, limit: 10 };
const next = (id: string) => ({ ...draft, id, slug: id });

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  posts = createPostRepository(db);
  authors = createAuthorRepository(db);
});

afterEach(async () => runtime.dispose());

test("matches by ID, slug or email in order, falling back to the owner without creating staff", async () => {
  const ids = await authors.resolve([
    { id: "writer", slug: "guest" },
    { id: "unknown", email: "guest@example.test" },
    { slug: "guest", email: "writer@example.test" },
    { email: "writer@example.test" },
    { slug: "owner" },
  ]);
  expect(ids).toEqual(["writer", "owner", "guest"]);
  expect(await authors.resolve([{ email: "GUEST@example.test" }, { slug: "writer" }])).toEqual([
    "guest",
    "writer",
  ]);
  await expect(authors.resolve([])).rejects.toThrow(AuthorInputError);
  await expect(posts.create({ ...draft, authorIds: [] })).rejects.toThrow(AuthorInputError);
  expect(await posts.findById(draft.id)).toBeNull();
  const saved = await posts.create({ ...draft, authorIds: [...ids, "guest"] }, "owner");
  expect(saved.authorId).toBe("writer");
  expect(saved.primaryAuthor).toEqual(saved.authors[0]);
  expect(saved.authors.map((a) => a.id)).toEqual(ids);
  const reopened = await posts.findByUuid(saved.uuid);
  expect(reopened).toEqual(saved);
  const edited = await posts.edit(saved.id, saved.updatedAt, { title: "Tide chart" });
  expect(edited?.authors).toEqual(saved.authors);
  expect((await posts.findPublicById(saved.id))?.authors).toEqual(saved.authors);
  expect((await staffByIds(db, ids)).get("writer")?.email).toBe("writer@example.test");
  await posts.remove(saved.id, edited!.updatedAt);
  expect((await db.prepare("SELECT * FROM posts_authors").all()).results).toEqual([]);
});

test("archives include coauthors, apply primary and tag filters before paging, and skip pages and drafts", async () => {
  await posts.create(
    { ...draft, authorIds: ["owner", "writer"], tags: [{ name: "News" }] },
    "owner",
  );
  await posts.create(
    { ...next("staff"), authorIds: ["writer", "owner"], visibility: "members" },
    "writer",
  );
  await posts.create({ ...next("draft"), authorIds: ["guest", "writer"] });
  expect(await authors.findById("guest")).toBeNull();
  expect(await authors.list({ ...list, slug: "guest" })).toEqual({ rows: [], total: 0 });
  await createPostRepository(db, "page").create(
    { ...next("about"), authorIds: ["guest", "writer"] },
    "owner",
  );
  expect(await authors.findBySlug("guest")).toMatchObject({ id: "guest", postCount: 0 });
  expect(await authors.findBySlug("owner")).toMatchObject({
    id: "owner",
    slug: "owner",
    postCount: 2,
  });
  expect(await authors.findById("writer")).toMatchObject({ postCount: 2 });
  const [writer] = await drizzle(db)
    .select({ ...getTableColumns(user), postCount: authorPostCount() })
    .from(user)
    .where(eq(user.id, "writer"));
  expect(writer.postCount).toBe(4);
  const sorted = await authors.list({ ...list, slug: ["writer", "guest", "owner"] });
  expect(sorted.total).toBe(3);
  expect(sorted.rows.map((a) => a.id)).toEqual(["writer", "guest", "owner"]);
  expect(await authors.list({ ...list, order: "count.posts asc", limit: 1 })).toMatchObject({
    total: 3,
    rows: [{ id: "guest" }],
  });
  expect(await posts.listAdmin(1, 1, { authorId: "writer" })).toMatchObject({ total: 3 });
  const query = { ...list, reader: "anonymous" as const };
  expect(await posts.listPublic({ ...query, authorId: "guest" })).toEqual({ total: 0, posts: [] });
  expect(await posts.listPublic({ ...query, authorId: "writer", limit: 1 })).toMatchObject({
    total: 2,
  });
  expect(
    await posts.listPublic({ ...query, author: ["writer", "owner"], page: 2, limit: 1 }),
  ).toMatchObject({ total: 2 });
  expect(
    await posts.listPublic({ ...query, author: "writer", primaryAuthor: "owner", tag: "news" }),
  ).toMatchObject({
    total: 1,
    posts: [{ id: "news", authors: [{ id: "owner" }, { id: "writer" }] }],
  });
  expect(
    await posts.listPublic({ ...query, author: "owner", primaryAuthor: "writer" }),
  ).toMatchObject({
    total: 1,
    posts: [{ id: "staff", html: "" }],
  });
});

test("profile updates refresh archive keys and public bylines, without disclosing staff fields", async () => {
  await posts.create({ ...draft, authorIds: ["writer", "owner"] }, "owner");
  const before = await publicRevision(db);
  await db.prepare("UPDATE staff_user SET last_seen=200, role='Editor' WHERE id='writer'").run();
  expect(await publicRevision(db)).toBe(before);
  const fields = {
    slug: "harbor",
    bio: "Weather reporter",
    location: "Šibenik",
    website: "https://example.test/",
    cover_image: "/cover.jpg",
    facebook: "reporter",
    twitter: "@reporter",
    threads: "abc",
    bluesky: "def",
    mastodon: "ghi",
    tiktok: "jkl",
    youtube: "mno",
    instagram: "pqr",
    linkedin: "stu",
    meta_title: "Forecast",
    meta_description: "Outlook",
  };
  await drizzle(db)
    .update(user)
    .set({ ...fields, image: "/profile.jpg" })
    .where(eq(user.id, "writer"));
  const changed = await publicRevision(db);
  expect(changed).not.toBe(before);
  const profile = { id: "writer", name: "Writer", profile_image: "/profile.jpg", ...fields };
  expect(await authors.findBySlug("writer")).toBeNull();
  expect(await authors.findBySlug("harbor")).toEqual({ ...profile, postCount: 1 });
  expect((await posts.findPublicById(draft.id))?.primaryAuthor).toEqual(profile);
  expect((await posts.listPublic({ ...list, author: "writer" })).total).toBe(0);
  expect((await posts.listPublic({ ...list, author: "harbor" })).total).toBe(1);
  await db.prepare("UPDATE staff_user SET bio=NULL WHERE id='writer'").run();
  expect(await publicRevision(db)).not.toBe(changed);
  expect((await authors.findById("writer"))?.bio).toBeNull();
});

test("a failed assignment rolls back every change and only one concurrent reorder commits", async () => {
  const newsletter = await newsletterFixture(db);
  const saved = await posts.create({
    ...draft,
    authorIds: ["owner", "guest"],
    tags: [{ name: "Old" }],
  });
  const before = await publicRevision(db);
  const publish = (authorIds: string[]) =>
    posts.edit(saved.id, saved.updatedAt, {
      authorIds,
      status: "published",
      tags: [{ name: "New" }],
      newsletter,
    });
  await expect(publish(["writer", "missing"])).rejects.toThrow(/FOREIGN KEY/);
  expect(await posts.findById(saved.id)).toEqual(saved);
  expect(await createTagRepository(db).findBySlug("new")).toBeNull();
  expect(await db.prepare("SELECT * FROM post_emails").first()).toBeNull();
  expect(await publicRevision(db)).toBe(before);
  const results = await Promise.all([publish(["writer", "owner"]), publish(["guest", "writer"])]);
  expect(results.filter(Boolean)).toHaveLength(1);
  const winner = results.find(Boolean)!;
  expect(winner.primaryAuthor?.id).toBe(winner.authorId);
  expect(winner.authors).toHaveLength(2);
  expect(winner.tags[0].name).toBe("New");
  expect((await db.prepare("SELECT * FROM post_emails").all()).results).toHaveLength(1);
  const live = await publicRevision(db);
  expect(live).not.toBe(before);
  expect(await posts.edit(saved.id, saved.updatedAt, { authorIds: ["missing"] })).toBeNull();
  expect(await posts.findById(saved.id)).toEqual(winner);
  expect(await publicRevision(db)).toBe(live);
  const reversed = await posts.edit(saved.id, winner.updatedAt, {
    authorIds: winner.authors.map((a) => a.id).reverse(),
  });
  expect(reversed?.primaryAuthor).toEqual(winner.authors[1]);
  expect(await publicRevision(db)).not.toBe(live);
});

test("round-trips a near-limit post and more than 100 ordered bylines without aggregating either row", async () => {
  const ids = Array.from({ length: 110 }, (_, i) => "author-" + i);
  await db
    .prepare(`INSERT INTO staff_user (id,slug,name,email,created_at,updated_at,status,role,bio)
    SELECT value,value,value,value || '@example.test',1,1,'active','Author',? FROM json_each(?)`)
    .bind("⛴".repeat(240), JSON.stringify(ids))
    .run();
  expect(await authors.resolve(ids.map((id) => ({ id })))).toEqual(ids);
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const saved = await posts.create({ ...draft, ...large, authorIds: ids });
  const ordered = [...ids].reverse();
  await posts.edit(saved.id, saved.updatedAt, { authorIds: ordered, status: "published" });
  const reopened = await posts.findById(saved.id);
  expect(reopened?.lexical === large.lexical).toBe(true);
  expect(reopened?.html === large.html).toBe(true);
  expect(reopened?.authors.map((a) => a.id)).toEqual(ordered);
  expect((await posts.listPublic({ ...list, author: ids })).total).toBe(1);
  expect((await authors.list({ ...list, slug: ordered })).rows.map((a) => a.id)).toEqual(
    ordered.slice(0, 10),
  );
});
