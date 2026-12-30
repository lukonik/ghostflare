import { afterEach, beforeEach, expect, test } from "vitest";
import {
  analyticsPosts,
  createPostRepository,
  publicRevision,
  topReportedCommenters,
} from "../src";
import { claimDelivery, finishDelivery, getPostEmail } from "../src/newsletters";
import { addAdminMember, editMember } from "../src/members";
import { content } from "./content";
import { databaseRuntime, migratePosts, newsletterFixture, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let posts: ReturnType<typeof createPostRepository>;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  posts = createPostRepository(db);
});

afterEach(async () => runtime.dispose());

const draft = {
  id: "post",
  slug: "harbor",
  title: "Harbor",
  authorId: "owner",
  ...content("Private"),
};

test("ranks reported comments once per comment within the UTC range, breaking ties by member ID", async () => {
  await posts.create(draft);
  const members = [];
  for (const name of [null, "Harbor", "Marina"]) {
    const member = await addAdminMember(
      db,
      { name, email: (name ?? "guest") + "@example.test", tiers: [] },
      "owner",
    );
    members.push({ member_id: member!.id, name });
  }
  const [a, b, c] = members.sort((x, y) => (x.member_id < y.member_id ? -1 : 1));
  const from = "2020-01-02T00:00:00.000Z";
  const until = "2020-01-04T00:00:00.000Z";
  const comments = [
    ["early", a.member_id, "2020-01-01T23:59:59.999Z", "published"],
    ["start", a.member_id, from, "published"],
    ["hidden", b.member_id, from, "hidden"],
    ["last", c.member_id, "2020-01-03T23:59:59.999Z", "published"],
    ["other", c.member_id, from, "published"],
    ["deleted", a.member_id, from, "deleted"],
    ["late", b.member_id, until, "published"],
    ["unreported", a.member_id, from, "published"],
    ["anonymous", null, from, "published"],
  ];
  await db.batch(
    comments.map(([id, memberId, time, status]) =>
      db
        .prepare(`insert into comments (id, post_id, member_id, html, created_at, status)
        values (?, 'post', ?, 'Comment', ?, ?)`)
        .bind(id, memberId, time, status),
    ),
  );
  await db
    .prepare(`insert into comment_reports (comment_id, member_id)
    select id, null from comments where id <> 'unreported'`)
    .run();
  await db
    .prepare("insert into comment_reports (comment_id, member_id) values ('start', ?)")
    .bind(b.member_id)
    .run();

  const ranked = (limit: number) => topReportedCommenters(db, { from, until, limit });
  const expected = [
    { ...c, comments: 2 },
    { ...a, comments: 1 },
    { ...b, comments: 1 },
  ];
  expect(await ranked(25)).toEqual(expected);
  expect(await ranked(2)).toEqual(expected.slice(0, 2));
});

test("analytics keeps private historical matches separate from live slug and latest lookups", async () => {
  const post = await posts.create({
    ...draft,
    ...content("Šibenik ⛴ ".repeat(60), 1140),
    authorIds: ["writer", "owner"],
    visibility: "paid",
    featureImage: "/content/images/harbor.jpg",
  });
  const metadata = {
    id: post.id,
    uuid: post.uuid,
    slug: post.slug,
    type: "post",
    title: "Harbor",
    status: "draft",
    publishedAt: null,
    featureImage: post.featureImage,
    authors: "Writer, Owner Name",
    sentCount: null,
    openedCount: 0,
    clickedCount: 0,
  };
  const live = () => analyticsPosts(db, { slugs: [post.slug], latest: 1 });
  expect(await live()).toEqual([]);
  expect(await analyticsPosts(db, { ids: [post.id] })).toEqual([metadata]);
  expect(await analyticsPosts(db, { uuids: [post.uuid] })).toEqual([metadata]);
  const published = (await posts.edit(post.id, post.updatedAt, { status: "published" }))!;
  expect(await live()).toEqual([
    { ...metadata, status: "published", publishedAt: published.publishedAt },
  ]);
  await posts.edit(post.id, published.updatedAt, { status: "draft", authorIds: ["owner"] });
  expect(await live()).toEqual([]);
  expect(await analyticsPosts(db, { uuids: [post.uuid] })).toEqual([
    { ...metadata, publishedAt: published.publishedAt, authors: "Owner Name" },
  ]);
});

test("combines over 100 UUIDs with live pages and recent posts once, newest first", async () => {
  await db
    .prepare(`with recursive n(i) as (values(1) union all select i+1 from n where i < 120)
    insert into posts (id, uuid, title, slug, author_id, lexical, html, visibility, status,
      published_by, created_at, updated_at, published_at)
    select printf('%03d', i), 'uuid-' || i, 'Post', 'post-' || i, 'owner', '{}', '', 'members',
      'published', 'owner', '2025-01-01', '2025-01-01', '2025-01-01T00:00:00.000Z' from n`)
    .run();
  const page = await createPostRepository(db, "page").create(
    {
      ...draft,
      id: "page",
      publishedAt: "2025-02-01T00:00:00.000Z",
    },
    "owner",
  );
  const scheduled = await posts.create({
    ...draft,
    id: "scheduled",
    slug: "future",
    status: "scheduled",
    publishedAt: "2035-02-01T00:00:00.000Z",
  });
  const before = await publicRevision(db);
  expect(await analyticsPosts(db, {})).toEqual([]);
  expect(await analyticsPosts(db, { latest: -1 })).toEqual([]);
  expect(await analyticsPosts(db, { latest: 1 })).toMatchObject([{ id: "120" }]);
  const lookup = {
    ids: ["001", "missing"],
    uuids: Array.from({ length: 110 }, (_, i) => "uuid-" + (i + 1)),
    slugs: [page.slug, scheduled.slug, "post-2", "missing"],
    latest: 2,
  };
  const rows = await analyticsPosts(db, lookup);
  expect(rows).toHaveLength(113);
  expect(rows.slice(0, 4)).toMatchObject([
    { id: "page", type: "page" },
    { id: "120" },
    { id: "119" },
    { id: "110" },
  ]);
  expect(rows.at(-1)).toMatchObject({ id: "001", authors: "" });
  expect(await analyticsPosts(db, lookup)).toEqual(rows);
  expect(await publicRevision(db)).toBe(before);
});

test("uses the newsletter report's intended audience until submission, then actual recipients", async () => {
  const newsletter = await newsletterFixture(db);
  const leaving = (await addAdminMember(
    db,
    {
      name: "Unsubscribing",
      email: "leaving@example.test",
      tiers: [],
      newsletters: [newsletter.id],
    },
    "owner",
  ))!;
  const post = await posts.create(draft);
  await posts.edit(post.id, post.updatedAt, { status: "published", newsletter });
  const lookup = () => analyticsPosts(db, { latest: 1 });
  expect(await lookup()).toMatchObject([{ sentCount: 2 }]);
  await editMember(db, leaving.uuid, { subscribed: false });
  const email = (await getPostEmail(db, post.id))!;
  const job = (await claimDelivery(db, email.id))!;
  await finishDelivery(db, job, "submitted");
  expect(await lookup()).toMatchObject([{ sentCount: 1 }]);
  await editMember(db, job.member.uuid, { subscribed: false });
  const empty = await posts.create({ ...draft, id: "empty", slug: "empty" });
  await posts.edit(empty.id, empty.updatedAt, { status: "published", newsletter });
  expect((await getPostEmail(db, empty.id))?.email_count).toBe(0);
  expect(await analyticsPosts(db, { ids: [empty.id] })).toMatchObject([{ sentCount: null }]);
});
