import { afterEach, beforeEach, expect, test } from "vitest";
import {
  addNewsletter,
  browseContentNewsletters,
  listNewsletters,
  registerMember,
} from "../src/members";
import {
  databaseRuntime,
  migrate,
  migratePosts,
  migrateThroughAuthors,
  migrateThroughPreferences,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
});
afterEach(() => runtime.dispose());

const first = { page: 1, limit: 15 };
const weekly = {
  name: "Harbor weekly",
  slug: "weekly",
  description: "Weekly arrivals",
  subscribe_on_signup: false,
};
const timestamp = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/);

test("the directory upgrade keeps existing subscriptions, IDs and signup history", async () => {
  await migrateThroughAuthors(db);
  await migrateThroughPreferences(db);
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Harbor')").run();
  const [daily] = await listNewsletters(db);
  await registerMember(db, { email: "reader@example.test", name: "Reader" });
  await migrate(db, "0026_content_newsletters.sql");
  expect(await listNewsletters(db)).toEqual([daily]);
  const original = await browseContentNewsletters(db, first);
  expect(original).toEqual({
    total: 1,
    newsletters: [
      {
        id: daily.id,
        uuid: daily.uuid,
        name: "Harbor",
        slug: "default-newsletter",
        description: null,
        sender_email: null,
        visibility: "members",
        subscribe_on_signup: true,
        sort_order: 0,
        created_at: timestamp,
        updated_at: timestamp,
      },
    ],
  });
  expect(await db.prepare("SELECT newsletter_id FROM member_newsletters").first()).toEqual({
    newsletter_id: daily.id,
  });
  expect(
    (await db.prepare("SELECT subscribed FROM member_newsletter_events").all()).results,
  ).toEqual([{ subscribed: 1 }]);
  expect(await browseContentNewsletters(db, first)).toEqual(original);
});

test("a failed or unauthorized creation leaves the active list unchanged", async () => {
  await migratePosts(db);
  const created = await addNewsletter(db, weekly, "owner");
  const directory = await browseContentNewsletters(db, first);
  expect(directory.newsletters[1]).toMatchObject({
    ...weekly,
    id: created?.id,
    sender_email: null,
    created_at: timestamp,
    updated_at: timestamp,
  });
  expect(await addNewsletter(db, { ...weekly, name: "Other", slug: "other" }, "writer")).toBeNull();
  await expect(addNewsletter(db, weekly, "owner")).rejects.toThrow();
  expect(await browseContentNewsletters(db, first)).toEqual(directory);
});

test("active constraints survive nested filters, restricted ordering and tied sort keys", async () => {
  await migratePosts(db);
  await db.prepare("UPDATE newsletters SET status = 'archived'").run();
  await db
    .prepare(`INSERT INTO newsletters
    (id, uuid, name, slug, sender_email, visibility, subscribe_on_signup, sort_order, created_at)
    VALUES ('c','3','Daily','daily',NULL,'members',1,1,'2024-04-01 00:00:00'),
           ('b','2','Weekly','weekly','editor@example.test','paid',0,1,'2024-04-01 00:00:00'),
           ('a','1','Monthly','monthly',NULL,'members',0,1,'2024-04-02 00:00:00'),
           ('d','4','Special','special',NULL,'members',0,0,'2024-04-03 00:00:00')`)
    .run();
  async function slugs(filter?: string, order?: string) {
    const { newsletters, total } = await browseContentNewsletters(db, { ...first, filter, order });
    expect(newsletters).toHaveLength(total);
    return newsletters.map((n) => n.slug);
  }
  expect(await slugs()).toEqual(["special", "weekly", "daily", "monthly"]);
  expect(await slugs("status:archived", "reply_to asc")).toEqual(await slugs());
  expect(await slugs(undefined, "slug asc extra")).toEqual([
    "daily",
    "weekly",
    "monthly",
    "special",
  ]);
  expect(await slugs(undefined, "slug asc,slug desc")).toEqual([
    "weekly",
    "special",
    "monthly",
    "daily",
  ]);
  expect(await slugs("NAME:Weekly")).toEqual(["weekly"]);
  expect(await slugs("name:weekly")).toEqual([]);
  expect(await slugs("-(sender_reply_to:'no@example.test')", "status desc")).toEqual(await slugs());
  expect(await slugs("private.name:other+newsletters.slug:weekly")).toEqual(["weekly"]);
  expect(
    await slugs(
      "visibility:members+-(slug:daily,status:active)",
      "sender_name asc,newsletters.name asc",
    ),
  ).toEqual(["monthly", "special"]);
  expect(await slugs("subscribe_on_signup:false+sender_email:-null")).toEqual(["weekly"]);
  expect(await slugs("created_at:>'2024-04-01 00:00:00'", "sort_order desc")).toEqual([
    "monthly",
    "special",
  ]);
  expect(await slugs("slug:[daily,default-newsletter]")).toEqual(["daily"]);
  expect(await slugs("slug:~$'ly'+visibility:paid")).toEqual(["weekly"]);
  await expect(browseContentNewsletters(db, { ...first, filter: "slug:[" })).rejects.toMatchObject({
    code: "FILTER_SYNTAX",
  });
  await expect(
    browseContentNewsletters(db, { ...first, filter: Array(33).fill("slug:weekly").join("+") }),
  ).rejects.toMatchObject({ code: "FILTER_UNSUPPORTED" });
});

test("pages and counts use the same scope across a large slug list and after archiving", async () => {
  await migratePosts(db);
  await db
    .prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<201)
    INSERT INTO newsletters (uuid, name, slug, description, sort_order)
    SELECT 'uuid-' || n, 'List ' || n, 'list-' || n, printf('%02000d', n), n FROM seq`)
    .run();
  const filter =
    "slug:[" + Array.from({ length: 201 }, (_, i) => "list-" + (i + 1)).join(",") + "]";
  const last = { page: 3, limit: 100, filter };
  const page = await browseContentNewsletters(db, last);
  expect(page).toMatchObject({ total: 201, newsletters: [{ slug: "list-201" }] });
  expect(page.newsletters[0].description).toHaveLength(2000);
  await db.prepare("UPDATE newsletters SET status = 'archived' WHERE slug = 'list-1'").run();
  expect(await browseContentNewsletters(db, last)).toEqual({ newsletters: [], total: 200 });
  const middle = await browseContentNewsletters(db, { ...last, page: 2 });
  expect(middle.newsletters).toHaveLength(100);
  expect(middle.newsletters[99].slug).toBe("list-201");
  expect(await browseContentNewsletters(db, { ...last, page: 1e20 })).toEqual({
    newsletters: [],
    total: 200,
  });
});
