import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  confirmDraftSave,
  createPostRepository,
  listPostRevisions,
  publicRevision,
  type Post,
} from "../src";
import { content } from "./content";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let repo: ReturnType<typeof createPostRepository>;
const draft = {
  id: "one",
  slug: "one",
  title: "Start",
  authorId: "owner",
  ...content("First version"),
};
const read = (post: Post) =>
  listPostRevisions(db, post.id, { kind: "draft", updatedAt: post.updatedAt });

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  repo = createPostRepository(db);
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(async () => {
  vi.useRealTimers();
  await runtime.dispose();
});

test("the draft includes a later recovery snapshot without changing the webhook cutoff", async () => {
  const first = await repo.create(draft);
  const edited = (await repo.edit(first.id, first.updatedAt, { title: "New edit" }))!;
  vi.setSystemTime(Date.now() + 660_000);
  expect(await confirmDraftSave(db, edited, "writer")).toBe(true);
  await repo.create({ ...draft, id: "two", slug: "two", title: "Other draft" });
  const cache = await publicRevision(db);
  expect(await read(first)).toBeNull();
  const history = (await read(edited))!;
  expect(history).toHaveLength(2);
  expect(await history[0].read()).toMatchObject({
    post_id: first.id,
    author_id: "owner",
    title: first.title,
    reason: "initial_revision",
  });
  expect(await history[1].read()).toMatchObject({
    post_id: first.id,
    author_id: "writer",
    title: edited.title,
    reason: "background_save",
    created_at_ts: Date.now(),
  });
  expect(await listPostRevisions(db, edited.id, edited.updatedAt)).toHaveLength(1);
  expect(await repo.findById(edited.id)).toEqual(edited);
  expect(await publicRevision(db)).toBe(cache);
  const live = (await repo.edit(edited.id, edited.updatedAt, {
    status: "published",
    publisherId: "writer",
  }))!;
  expect(await read(live)).toBeNull();
  expect(await read(edited)).toBeNull();
});

test("a legacy draft with no snapshots and a removed writer are distinct from a missing draft", async () => {
  const post = await repo.create({ ...draft, revisionAuthorId: "guest" });
  const history = (await read(post))!;
  expect(history[0].author_id).toBe("guest");
  await db.prepare("DELETE FROM staff_user WHERE id = 'guest'").run();
  expect((await history[0].read()).author_id).toBeNull();
  await db.prepare("DELETE FROM post_revisions WHERE post_id = ?").bind(post.id).run();
  expect(await read(post)).toEqual([]);
});

test("a retained history expands one large document at a time and never substitutes a rotated version", async () => {
  const large = content("Šibenik ⛴ ".repeat(60), 1160);
  let post = await repo.create({ ...draft, ...large });
  async function change(i: number) {
    vi.setSystemTime(Date.now() + 660_000);
    post = (await repo.edit(post.id, post.updatedAt, { title: String(i) }))!;
  }
  for (let i = 1; i <= 24; i++) await change(i);
  const history = (await read(post))!;
  expect(history).toHaveLength(25);
  for (const [index, entry] of history.entries()) {
    const row = await entry.read();
    expect(row.lexical === large.lexical).toBe(true);
    expect(row.title).toBe(index ? String(index) : draft.title);
  }
  await change(25);
  await expect(history[0].read()).rejects.toThrow("Revision unavailable");
  expect((await history[1].read()).title).toBe("1");
  const latest = (await read(post))!;
  expect(latest).toHaveLength(25);
  expect((await latest[24].read()).title).toBe("25");
  await repo.remove(post.id, post.updatedAt);
  expect(await read(post)).toBeNull();
  await expect(latest[24].read()).rejects.toThrow("Revision unavailable");
}, 30_000);
