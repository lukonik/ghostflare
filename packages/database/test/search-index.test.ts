import { afterEach, beforeEach, expect, test } from "vitest";
import { createAuthorRepository, createPostRepository, createTagRepository } from "../src";
import { content } from "./content";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  posts = createPostRepository(db);
});
afterEach(() => runtime.dispose());

function draft(id: string) {
  return { id, slug: id, title: id, authorId: "owner", ...content("Ferry departures") };
}

test("indexes public excerpts and restricted titles without passing protected text to the renderer", async () => {
  const pages = createPostRepository(db, "page");
  await pages.create(draft("page"), "owner");
  await posts.create(draft("draft"));
  await posts.create({
    ...draft("scheduled"),
    status: "scheduled",
    publishedAt: "2070-01-01T00:00:00.000Z",
  });
  const live = await posts.create({ ...draft("long"), ...content("A".repeat(880_000)) }, "owner");
  await posts.create({ ...draft("custom"), custom_excerpt: "Schedule" }, "owner");
  for (const visibility of ["members", "paid", "tiers"] as const) {
    await posts.create(
      {
        ...draft(visibility),
        visibility,
        custom_excerpt: "Restricted blurb",
        html: "<p>Lead</p><!--members-only--><p>Hidden</p>",
      },
      "owner",
    );
  }
  const rendered: string[] = [];
  const rows = await posts.searchIndex((html) => {
    rendered.push(html);
    return html.replace(/^<p>/, "");
  });
  expect(rendered).toHaveLength(1);
  expect(rendered[0].length).toBeLessThan(2000);
  expect(rows).toHaveLength(5);
  expect(rows.find((row) => row.id === "long")).toEqual({
    id: "long",
    slug: "long",
    title: "long",
    visibility: "public",
    updatedAt: live.updatedAt,
    excerpt: "A".repeat(500),
  });
  expect(rows.find((row) => row.id === "custom")?.excerpt).toBe("Schedule");
  expect(rows.filter((row) => row.visibility !== "public").map((row) => row.excerpt)).toEqual([
    "",
    "",
    "",
  ]);
  await expect(pages.searchIndex(String)).rejects.toThrow(/post repository/);
});

test("finds the first text after long markup and drops it on access changes", async () => {
  const html = '<img alt="' + "x".repeat(3000) + '"><p>Departure</p>';
  const text = (body: string) => (body === html ? "Departure" : "");
  const saved = await posts.create({ ...draft("ticket"), html }, "owner");
  expect(await posts.searchIndex(text)).toMatchObject([{ excerpt: "Departure" }]);
  const restricted = await posts.edit(saved.id, saved.updatedAt, { visibility: "members" });
  expect(await posts.searchIndex(text)).toMatchObject([{ excerpt: "" }]);
  await posts.edit(saved.id, restricted!.updatedAt, { status: "draft" });
  expect(await posts.searchIndex(text)).toEqual([]);
});

test.each(["status:free", "status:-free", "status:free,status:-free"])(
  "search filters %s cards even when the prefix ends inside a restricted label",
  async (segment) => {
    for (const size of [5, 1500]) {
      const html =
        `<!--kg-gated-block:begin nonMember:false memberSegment:"${segment}" -->` +
        "<div>" +
        "X".repeat(size) +
        "</div><!--kg-gated-block:end-->" +
        '<!--kg-gated-block:begin nonMember:true memberSegment:"" -->Visitor<!--kg-gated-block:end-->' +
        '<!--kg-gated-block:begin nonMember:true memberSegment:"status:free" -->Day<!--kg-gated-block:end-->' +
        '<!--kg-gated-block:begin nonMember:true memberSegment:"status:-free" -->Season<!--kg-gated-block:end-->' +
        "<p>Public</p>";
      await posts.create({ ...draft("button-" + size), html }, "owner");
    }
    const index = await posts.searchIndex((html) => {
      expect(html).not.toContain("X");
      expect(html).not.toContain("kg-gated-block");
      return html.replace(/<[^>]+>/g, "");
    });
    expect(index.map((row) => row.excerpt)).toEqual([
      "VisitorDaySeasonPublic",
      "VisitorDaySeasonPublic",
    ]);
  },
);

test("decodes a split character reference before truncating the excerpt", async () => {
  const image = '<img alt="' + "x".repeat(512) + '">';
  const lead = "A".repeat(497);
  await posts.create({ ...draft("quote"), html: image + lead + "&quot;Hi" }, "owner");
  const rows = await posts.searchIndex((html) => html.replace(image, "").replace("&quot;", '"'));
  expect(rows).toMatchObject([{ excerpt: lead + '"Hi' }]);
});

test("shows unused public tags and only published bylines in last-updated order", async () => {
  const tags = createTagRepository(db);
  const authors = createAuthorRepository(db);
  await posts.create({ ...draft("unpublished"), authorId: "guest" });
  await posts.create(
    { ...draft("live"), tags: [{ name: "#Private" }, { name: "North" }] },
    "owner",
  );
  const page = await createPostRepository(db, "page").create(
    { ...draft("page"), authorId: "writer" },
    "writer",
  );
  const spare = await tags.create({ name: "Unused" });
  await db
    .prepare(`UPDATE tags SET updated_at = CASE WHEN id = ? THEN '2070-01-01T00:00:00.002Z'
      ELSE '2070-01-01T00:00:00.001Z' END`)
    .bind(spare.id)
    .run();
  await db
    .prepare("UPDATE staff_user SET image = '/staff.png', updated_at = 2 WHERE id = 'writer'")
    .run();
  expect(await tags.searchIndex()).toEqual([
    { id: spare.id, name: "Unused", slug: "unused" },
    { id: expect.any(String), name: "North", slug: "north" },
  ]);
  expect(await authors.searchIndex()).toEqual([
    { id: "writer", name: "Writer", slug: "writer", profile_image: "/staff.png" },
    { id: "owner", name: "Owner Name", slug: "owner", profile_image: null },
  ]);
  await createPostRepository(db, "page").edit(page.id, page.updatedAt, { status: "draft" });
  expect(await authors.searchIndex()).toMatchObject([{ id: "owner" }]);
});

test("orders 10,000 posts by revision and finds text beyond the initial markup", async () => {
  await db
    .prepare(`WITH RECURSIVE series(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM series WHERE n < 10001)
    INSERT INTO posts (id, uuid, title, slug, author_id, lexical, html, visibility, status,
      created_at, updated_at, published_at, published_by)
    SELECT n, n, n, n, 'owner', '{}',
      CASE WHEN n = 10000 THEN '' ELSE printf('<img alt="%01100d"><p>%d</p>', n, n) END,
      'public', 'published', '2025-01-01',
      strftime('%Y-%m-%dT%H:%M:%fZ', '2025-01-01', (min(n, 10000) / 1000.0) || ' seconds'),
      '2025-01-01', 'owner' FROM series`)
    .run();
  const rows = await posts.searchIndex((body) => body.match(/<p>(\d+)<\/p>/)?.[1] ?? "");
  expect(rows).toHaveLength(10_000);
  expect(rows.slice(0, 3).map((row) => row.id)).toEqual(["10000", "10001", "9999"]);
  expect(rows.at(0)?.excerpt).toBeNull();
  expect(rows.slice(1).every((row) => row.excerpt === row.id)).toBe(true);
  expect(rows.at(-1)?.id).toBe("2");
});
