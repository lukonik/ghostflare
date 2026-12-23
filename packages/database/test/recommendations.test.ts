import { afterEach, beforeEach, expect, test } from "vitest";
import { browseContentRecommendations, parseContentFilter, RecommendationOrderError } from "../src";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const first = { page: 1, limit: 5 };

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
});
afterEach(() => runtime.dispose());

test("invalid recommendations leave holes in the selected page and remain in the total", async () => {
  expect(await browseContentRecommendations(db, first)).toEqual({ recommendations: [], total: 0 });
  await db
    .prepare(`INSERT INTO recommendations
    (id, title, url, description, excerpt, featured_image, favicon, created_at, updated_at)
    VALUES ('a','First','https://FIRST.test','','','https://first.test/image 1',NULL,
            '2025-04-02 01:02:03.678','2025-04-02 02:03:04.789'),
           ('b','','https://b.test',NULL,NULL,NULL,NULL,'2025-04-02',NULL),
           ('c','Wrong scheme','ftp://c.test',NULL,NULL,NULL,NULL,'2025-04-02',NULL),
           ('d','Broken icon','https://d.test',NULL,NULL,NULL,'bad','2025-04-02',NULL),
           ('e','Long description','https://e.test',printf('%0201d',1),NULL,NULL,NULL,'2025-04-02',NULL),
           ('f','Last','http://f.test',printf('%0200d',1),printf('%02001d',1),NULL,NULL,'2025-04-02',NULL)`)
    .run();
  const initial = await browseContentRecommendations(db, first);
  expect(initial).toEqual({
    total: 6,
    recommendations: [
      {
        id: "a",
        title: "First",
        url: "https://first.test/",
        description: null,
        excerpt: null,
        featured_image: "https://first.test/image%201",
        favicon: null,
        one_click_subscribe: false,
        created_at: "2025-04-02T01:02:03.000Z",
        updated_at: "2025-04-02T02:03:04.000Z",
      },
    ],
  });
  expect(await browseContentRecommendations(db, { ...first, page: 2 })).toMatchObject({
    total: 6,
    recommendations: [{ id: "f", excerpt: "0".repeat(1997) + "...", updated_at: null }],
  });
  expect(await browseContentRecommendations(db, first)).toEqual(initial);
});

test("sorting selects only the requested event totals and counts anonymous events", async () => {
  await db
    .prepare(`INSERT INTO recommendations (id, title, url, created_at)
    VALUES ('a','Harbor','https://harbor.test','2025-01-01'),
           ('b','Ferry','https://ferry.test','2025-01-02')`)
    .run();
  await db
    .prepare(`INSERT INTO member_user (id, name, email, created_at, updated_at)
    VALUES ('reader', 'Reader', 'reader@example.test', 1, 1)`)
    .run();
  await db
    .prepare(`INSERT INTO recommendation_click_events (id, recommendation_id, member_id, created_at)
    SELECT 'visit', 'a', id, CURRENT_TIMESTAMP FROM member_profile WHERE uuid = 'reader'`)
    .run();
  await db
    .prepare(`INSERT INTO recommendation_click_events (id, recommendation_id, created_at)
    VALUES ('anonymous', 'a', CURRENT_TIMESTAMP)`)
    .run();
  await db
    .prepare(`INSERT INTO recommendation_subscribe_events (id, recommendation_id, created_at)
    VALUES ('join', 'b', CURRENT_TIMESTAMP)`)
    .run();
  const read = async (order?: string) =>
    (await browseContentRecommendations(db, { ...first, order })).recommendations.map(
      ({ id, count }) => [id, count],
    );
  expect(await read()).toEqual([
    ["b", undefined],
    ["a", undefined],
  ]);
  expect(await read("count.clicks")).toEqual([
    ["a", { clicks: 2 }],
    ["b", { clicks: 0 }],
  ]);
  expect(await read("count.subscribers")).toEqual([
    ["b", { subscribers: 1 }],
    ["a", { subscribers: 0 }],
  ]);
  const both = "count.clicks asc,count.subscribers";
  const prior = await read(both);
  expect(prior).toEqual([
    ["b", { clicks: 0, subscribers: 1 }],
    ["a", { clicks: 2, subscribers: 0 }],
  ]);
  await expect(
    db.batch([
      db.prepare(
        "INSERT INTO recommendation_click_events (id, recommendation_id, created_at) VALUES ('extra','b',CURRENT_TIMESTAMP)",
      ),
      db.prepare(
        "INSERT INTO recommendation_subscribe_events (id, recommendation_id, created_at) VALUES ('lost','absent',CURRENT_TIMESTAMP)",
      ),
    ]),
  ).rejects.toThrow(/FOREIGN KEY/);
  await db.prepare("DELETE FROM member_user WHERE id = 'reader'").run();
  expect(await read(both)).toEqual(prior);
  await db.prepare("DELETE FROM recommendations WHERE id = 'a'").run();
  expect(await read(both)).toEqual([prior[0]]);
  expect(
    await db.prepare("SELECT count(*) FROM recommendation_click_events").first("count(*)"),
  ).toBe(0);
});

test("filters narrow the page without changing the full directory count", async () => {
  await db
    .prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<201)
    INSERT INTO recommendations (id, title, url, one_click_subscribe, excerpt, created_at)
    SELECT n, printf('List %03d', n), 'https://list-' || n || '.test', n%2, printf('%02000d', n),
      '2025-01-01' FROM seq`)
    .run();
  const query = {
    page: 2,
    limit: 100,
    filter: parseContentFilter("oneClickSubscribe:true"),
    order: "title asc",
  };
  const last = await browseContentRecommendations(db, query);
  expect(last).toMatchObject({
    total: 201,
    recommendations: [{ id: "201", one_click_subscribe: true }],
  });
  expect(last.recommendations[0].excerpt).toHaveLength(2000);
  const filtered = await browseContentRecommendations(db, {
    ...first,
    filter: "one_click_subscribe:true+(title:~'199',recommendations.id:'201')",
    order: "title",
  });
  expect(filtered.recommendations.map((row) => row.id)).toEqual(["201", "199"]);
  const zero = await browseContentRecommendations(db, { page: 0, limit: 0 });
  expect(zero.recommendations).toHaveLength(15);
  expect(zero.recommendations[14].id).toBe("15");
  await db.prepare("UPDATE recommendations SET one_click_subscribe = 0 WHERE id = '3'").run();
  expect(await browseContentRecommendations(db, query)).toEqual({
    total: 201,
    recommendations: [],
  });
});

test("a bad order clause identifies the field or direction and its position", async () => {
  await expect(
    browseContentRecommendations(db, { ...first, order: "title asc,id" }),
  ).rejects.toMatchObject({
    index: 1,
    problem: "field",
    value: "id",
  });
  await expect(browseContentRecommendations(db, { ...first, order: "title ASC" })).rejects.toThrow(
    RecommendationOrderError,
  );
  await expect(browseContentRecommendations(db, { ...first, order: "title  asc" })).rejects.toThrow(
    "order.0.direction must be one of asc, desc",
  );
  await expect(
    browseContentRecommendations(db, { ...first, filter: "title:", order: "id" }),
  ).rejects.toMatchObject({ code: "FILTER_SYNTAX" });
  await expect(
    browseContentRecommendations(db, { ...first, filter: "member_id:guest", order: "id" }),
  ).rejects.toThrow(RecommendationOrderError);
  await expect(
    browseContentRecommendations(db, { ...first, filter: "member_id:guest" }),
  ).rejects.toMatchObject({ code: "SQLITE_ERROR" });
});
