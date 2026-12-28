import { afterEach, beforeEach, expect, test } from "vitest";
import { createPostRepository, listTiers, setMemberTiers } from "../src";
import { createCommentRepository } from "../src/comments";
import { addAdminMember, getMember, setMemberCommenting } from "../src/members";
import { updatePublicationSettings } from "../src/staff";
import { content } from "./content";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let comments: ReturnType<typeof createCommentRepository>;
let first: string, second: string;
const draft = {
  id: "harbor",
  slug: "harbor",
  authorId: "owner",
  title: "Harbor",
  ...content("Gated text"),
};
const page = { page: 1, limit: 10 };
const thread = { ...page, postId: draft.id };
const admin = { ...page, staffId: "owner" };
const root = { postId: draft.id, html: "<p>Question</p>" };

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  await db.prepare("insert into publication (id,title) values (1,'Harbor')").run();
  comments = createCommentRepository(db);
  await createPostRepository(db).create(draft, "owner");
  const reader = async (name: string) =>
    (await addAdminMember(db, { name, email: name + "@example.test", tiers: [] }, "owner"))!.id;
  first = await reader("Dana");
  second = await reader("Cody");
});

afterEach(async () => runtime.dispose());

test("moderation preserves only paths to visible replies and redacts the whole public graph", async () => {
  const { id } = await comments.add(first, root);
  const reply = await comments.add(second, { parentId: id, html: "Private reply" });
  const leaf = await comments.add(second, { parentId: id, html: "Hidden leaf" });
  const last = await comments.add(first, {
    parentId: id,
    inReplyToId: reply.id,
    html: "Public answer",
  });
  await comments.moderate("owner", id, { pinned: true, status: "hidden" });
  await comments.moderate("owner", reply.id, { status: "hidden" });
  await comments.moderate("owner", leaf.id, { status: "hidden" });
  const fresh = createCommentRepository(db);
  const result = await fresh.list(thread);
  expect(result).toMatchObject({
    total: 1,
    rows: [
      {
        id,
        html: null,
        pinned: false,
        count: { replies: 1, direct_replies: 0, likes: 0 },
        replies: [
          { id: reply.id, html: null, count: { direct_replies: 1 } },
          { id: last.id, in_reply_to_id: reply.id, in_reply_to_html: null, html: "Public answer" },
        ],
      },
    ],
  });
  expect(JSON.stringify(result)).not.toMatch(
    /Question|Private|Hidden leaf|@example|reports|dislikes|Gated text/,
  );
  const { uuid } = (await createPostRepository(db).findById(draft.id))!;
  expect(result.rows[0].post.uuid).toBe(uuid);
  expect(result.rows[0].post).not.toHaveProperty("excerpt_html");
  expect((await fresh.get(reply.id)).parent).toBeUndefined();
  expect((await fresh.get(reply.id, undefined, undefined, true)).parent).toMatchObject({
    id,
    html: null,
    pinned: false,
  });
  expect(
    (await fresh.list({ ...admin, includeParent: true })).rows.find((item) => item.id === reply.id)
      ?.parent,
  ).toMatchObject({ id, html: root.html, pinned: true });
  expect((await fresh.get(id, undefined, "owner")).post).toMatchObject({
    status: "published",
    uuid,
    excerpt_html: draft.html,
  });
  expect(await fresh.get(reply.id)).toMatchObject({ html: null, status: "hidden" });
  expect((await fresh.list({ ...page, parentId: id })).rows).toHaveLength(2);
  expect(await fresh.get(id, undefined, "owner")).toMatchObject({
    html: root.html,
    pinned: true,
    member: { email: "Dana@example.test" },
    count: { replies: 3, direct_replies: 2 },
  });
  expect(await fresh.list({ ...admin, status: "hidden" })).toMatchObject({ total: 3 });
  expect(await fresh.list({ ...admin, includeNested: false })).toMatchObject({ total: 1 });
  expect(await fresh.get(last.id, undefined, "owner")).toMatchObject({
    in_reply_to_html: reply.html,
  });
  await fresh.remove(first, last.id);
  expect(await fresh.get(last.id)).toMatchObject({ html: null, status: "deleted" });
  await expect(fresh.moderate("owner", last.id, { status: "published" })).rejects.toMatchObject({
    code: "notFound",
  });
  expect(await fresh.list(thread)).toEqual({ rows: [], total: 0 });
  expect(await fresh.counts([draft.id, "absent"])).toEqual({ harbor: 0, absent: 0 });
  await fresh.moderate("owner", id, { status: "published" });
  expect(await fresh.list(thread)).toMatchObject({
    total: 1,
    rows: [{ pinned: true, replies: [] }],
  });
});

test("showing a question returns public replies before the full staff read", async () => {
  const { id } = await comments.add(first, root);
  const answer = await comments.add(second, { parentId: id, html: "Answer" });
  await comments.moderate("owner", id, { status: "hidden" });
  await comments.moderate("owner", answer.id, { status: "hidden" });

  const shown = await comments.moderate("owner", id, { status: "published" });
  expect(shown).toMatchObject({
    id,
    html: root.html,
    status: "published",
    member: { email: "Dana@example.test", can_comment: true },
    count: { replies: 0, direct_replies: 0 },
    replies: [],
  });
  expect(await comments.get(id, undefined, "owner")).toMatchObject({
    count: { replies: 1, direct_replies: 1 },
    replies: [{ id: answer.id, status: "hidden", html: answer.html }],
  });
  expect((await comments.get(id, second)).replies).toEqual([]);
  await comments.moderate("owner", answer.id, { status: "published" });
  expect(await comments.get(id)).toMatchObject({
    count: { replies: 1, direct_replies: 1 },
    replies: [{ id: answer.id, status: "published", html: answer.html }],
  });
});

test("flat Admin threads count and page only immediate replies to the selected comment", async () => {
  const { id: parentId } = await comments.add(first, root);
  const answer = await comments.add(second, { parentId, html: "Answer" });
  const peer = await comments.add(second, { parentId, html: "Peer" });
  const reply = (inReplyToId: string, day: number) =>
    comments.add(first, {
      parentId,
      inReplyToId,
      html: "Reply " + day,
      staffId: "owner",
      createdAt: `2026-01-0${day}T00:00:00.000Z`,
    });
  const last = await reply(answer.id, 5);
  await reply(peer.id, 1);
  await reply(last.id, 2);
  const deleted = await reply(answer.id, 3);
  const hidden = await reply(answer.id, 4);
  await comments.remove(first, deleted.id);
  await comments.moderate("owner", hidden.id, { status: "hidden" });
  const other = await comments.add(first, root);
  await comments.add(second, { parentId: other.id, html: "Unrelated" });

  const flat = { ...admin, browseAll: true, order: "oldest" as const };
  const roots = await comments.list({ ...flat, directReplyTo: parentId });
  expect(roots.total).toBe(2);
  expect(roots.rows.map((row) => row.id).sort()).toEqual([answer.id, peer.id].sort());
  const selected = { ...flat, directReplyTo: answer.id, limit: 1 };
  expect(await comments.list(selected)).toMatchObject({
    total: 2,
    rows: [{ id: hidden.id, status: "hidden" }],
  });
  expect(await comments.list({ ...selected, page: 2 })).toMatchObject({
    total: 2,
    rows: [{ id: last.id, count: { direct_replies: 1 } }],
  });
  expect(await comments.list({ ...flat, directReplyTo: hidden.id })).toEqual({
    total: 0,
    rows: [],
  });
  await expect(comments.list({ ...selected, staffId: "writer" })).rejects.toMatchObject({
    code: "forbidden",
  });
  await expect(comments.list({ ...thread, directReplyTo: answer.id })).rejects.toMatchObject({
    code: "forbidden",
  });
});

test("Admin can isolate a reply outside the list date range without changing its parent", async () => {
  const dated = (day: number) => `2010-01-0${day}T00:00:00.000Z`;
  const { id } = await comments.add(first, { ...root, staffId: "owner", createdAt: dated(1) });
  const reply = await comments.add(second, {
    parentId: id,
    html: "Answer",
    staffId: "owner",
    createdAt: dated(2),
  });
  await comments.add(first, { ...root, staffId: "owner", createdAt: dated(3) });
  const selected = { ...admin, commentId: reply.id };
  expect(await comments.list(selected)).toMatchObject({
    total: 1,
    rows: [{ id: reply.id, parent_id: id }],
  });
  const createdRange = { from: dated(1), until: dated(2) };
  expect(await comments.list({ ...admin, createdRange })).toMatchObject({
    total: 1,
    rows: [{ id }],
  });
  expect(await comments.list({ ...selected, createdRange })).toEqual({ total: 0, rows: [] });
  await expect(comments.list({ ...selected, staffId: "writer" })).rejects.toMatchObject({
    code: "forbidden",
  });
  for (const filter of [{ commentId: reply.id }, { createdRange }]) {
    await expect(comments.list({ ...thread, ...filter })).rejects.toMatchObject({
      code: "forbidden",
    });
  }
  await comments.remove(second, reply.id);
  expect(await comments.list(selected)).toEqual({ total: 0, rows: [] });
});

test("reply anchors never cross threads or posts and deleted roots remain valid", async () => {
  const postId = "second";
  await createPostRepository(db).create({ ...draft, id: postId, slug: postId }, "owner");
  const { id } = await comments.add(first, root);
  const other = await comments.add(second, { postId, html: "Other" });
  const otherReply = await comments.add(second, { parentId: other.id, html: "Other reply" });
  await comments.remove(first, id);
  await expect(comments.moderate("owner", id, { pinned: true })).rejects.toMatchObject({
    code: "pinDeleted",
  });
  const reply = await comments.add(second, {
    postId,
    parentId: id,
    inReplyToId: otherReply.id,
    html: "New",
  });
  expect(reply).toMatchObject({ parent_id: id, post_id: draft.id, in_reply_to_id: null });
  await expect(comments.moderate("owner", reply.id, { pinned: true })).rejects.toMatchObject({
    code: "pinReply",
  });
  await expect(comments.add(second, { parentId: reply.id, html: "No" })).rejects.toMatchObject({
    code: "replyToReply",
  });
  await expect(
    db
      .prepare("insert into comments(id,post_id,parent_id,html) values ('bad','second',?,'No')")
      .bind(id)
      .run(),
  ).rejects.toThrow(/Invalid comment thread/);
  expect(await comments.list(thread)).toMatchObject({
    total: 1,
    rows: [{ id, html: null, replies: [{ id: reply.id }] }],
  });
  expect(await comments.counts()).toEqual({ harbor: 1, second: 2 });
});

test("permissions are checked again at write time, including off and staff demotion", async () => {
  const { id } = await comments.add(first, root);
  await expect(comments.edit(second, id, "No")).rejects.toMatchObject({ code: "notOwner" });
  await expect(comments.remove(second, id)).rejects.toMatchObject({ code: "notOwner" });
  await expect(comments.list({ ...page, staffId: "writer" })).rejects.toMatchObject({
    code: "forbidden",
  });
  await expect(comments.add(first, { ...root, staffId: "guest" })).rejects.toMatchObject({
    code: "forbidden",
  });
  await db.prepare("update staff_user set role='Super Editor' where id='writer'").run();
  await comments.moderate("writer", id, { pinned: true });
  await db.prepare("update staff_user set status='inactive' where id='writer'").run();
  await expect(comments.moderate("writer", id, { status: "hidden" })).rejects.toMatchObject({
    code: "forbidden",
  });
  expect(await comments.get(id)).toMatchObject({ html: root.html, pinned: true });
  await updatePublicationSettings(db, "owner", { comments_enabled: "off" });
  await expect(comments.list(thread)).rejects.toMatchObject({ code: "disabled" });
  await expect(comments.get(id)).rejects.toMatchObject({ code: "disabled" });
  await expect(comments.list({ ...admin, postId: draft.id })).rejects.toMatchObject({
    code: "disabled",
  });
  await expect(comments.add(first, root)).rejects.toMatchObject({ code: "disabled" });
  await expect(comments.edit(first, id, "No")).rejects.toMatchObject({ code: "disabled" });
  await expect(comments.vote(first, id, 1)).rejects.toMatchObject({ code: "disabled" });
  await expect(comments.report(first, id)).rejects.toMatchObject({ code: "disabled" });
  expect(await comments.list(admin)).toMatchObject({ total: 1, rows: [{ id, html: root.html }] });
  await comments.moderate("owner", id, { status: "hidden" });
  await updatePublicationSettings(db, "owner", { comments_enabled: "all" });
  await expect(comments.edit(first, id, "No")).rejects.toMatchObject({ code: "notFound" });
  await expect(comments.report(first, id)).rejects.toMatchObject({ code: "notFound" });
  await expect(comments.vote(first, id, 1)).rejects.toMatchObject({ code: "notFound" });
  expect(await comments.counts()).toEqual({});
});

test("paid and tier gates apply to new posts, replies and votes, even after a previous grant", async () => {
  const tier = (await listTiers(db)).find((item) => item.type === "paid")!;
  const posts = createPostRepository(db);
  const current = (await posts.findById(draft.id))!;
  await updatePublicationSettings(db, "owner", { comments_enabled: "paid" });
  await expect(comments.add(first, root)).rejects.toMatchObject({ code: "forbidden" });
  await setMemberTiers(db, first, [tier.id], "owner");
  const { id } = await comments.add(first, root);
  expect(await comments.get(id, second)).toMatchObject({ html: root.html });
  await expect(comments.add(second, { parentId: id, html: "No" })).rejects.toMatchObject({
    code: "forbidden",
  });
  const gated = (await posts.edit(draft.id, current.updatedAt, {
    visibility: "tiers",
    tiers: [tier.id],
    custom_excerpt: "Staff excerpt",
  }))!;
  await updatePublicationSettings(db, "owner", { comments_enabled: "all" });
  await comments.vote(first, id, 1);
  await setMemberTiers(db, first, [], "owner");
  const relation = {
    id: draft.id,
    uuid: current.uuid,
    title: draft.title,
    slug: draft.slug,
    feature_image: null,
  };
  expect((await comments.get(id, first)).post).toEqual(relation);
  const discussion = await comments.list(thread);
  expect(discussion.rows[0].post).toEqual(relation);
  expect(discussion).toMatchObject({
    total: 1,
    rows: [{ id, liked: false, html: root.html }],
  });
  await expect(comments.add(first, root)).rejects.toMatchObject({ code: "forbidden" });
  await expect(comments.add(first, { parentId: id, html: "No" })).rejects.toMatchObject({
    code: "forbidden",
  });
  await expect(comments.vote(first, id, -1)).rejects.toMatchObject({ code: "forbidden" });
  await comments.vote(first, id, 1, true);
  await comments.report(second, id);
  expect(await comments.edit(first, id, "Edited")).toMatchObject({
    html: "Edited",
    edited_at: expect.any(String),
    post: relation,
  });
  await posts.edit(draft.id, gated.updatedAt, { status: "draft" });
  await expect(comments.get(id)).rejects.toMatchObject({ code: "notFound" });
  await expect(comments.get(id, first)).rejects.toMatchObject({ code: "notFound" });
  await expect(comments.edit(first, id, "No")).rejects.toMatchObject({ code: "notFound" });
  await expect(comments.add(first, root)).rejects.toMatchObject({ code: "notFound" });
  expect(await comments.list(page)).toEqual({ rows: [], total: 0 });
  expect(await comments.list({ ...thread, memberId: first })).toEqual({ rows: [], total: 0 });
  expect(await comments.list({ ...admin, reported: true })).toMatchObject({
    total: 1,
    rows: [
      { id, html: "Edited", post: { ...relation, status: "draft", excerpt: "Staff excerpt" } },
    ],
  });
  expect(await comments.counts()).toEqual({});
});

test("competing votes, a failed switch, retry and duplicate reports leave one record per member", async () => {
  const { id } = await comments.add(first, root);
  const compete = await Promise.allSettled([
    comments.vote(second, id, 1),
    comments.vote(second, id, 1),
  ]);
  expect(compete.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(compete.find((r) => r.status === "rejected")).toMatchObject({
    reason: { code: "alreadyVoted" },
  });
  await db
    .prepare(
      "create trigger fail_vote after update on comment_likes begin select raise(abort,'test vote rollback'); end",
    )
    .run();
  await expect(comments.vote(second, id, -1)).rejects.toThrow(/test vote rollback/);
  expect(await comments.get(id, second)).toMatchObject({
    liked: true,
    disliked: false,
    count: { likes: 1 },
  });
  await db.prepare("drop trigger fail_vote").run();
  await comments.vote(second, id, -1);
  await expect(comments.vote(second, id, 1, true)).rejects.toMatchObject({ code: "missingVote" });
  await Promise.all([comments.report(second, id), comments.report(second, id)]);
  expect(await comments.get(id, second)).toMatchObject({
    liked: false,
    disliked: true,
    count: { likes: 0 },
  });
  expect((await comments.get(id)).count).toEqual({ likes: 0, replies: 0, direct_replies: 0 });
  expect(await comments.list({ ...admin, reported: true })).toMatchObject({
    total: 1,
    rows: [{ count: { likes: 0, dislikes: 1, reports: 1 } }],
  });
  await db.prepare("delete from member_user").run();
  expect(await comments.get(id, undefined, "owner")).toMatchObject({
    member: null,
    count: { dislikes: 0, reports: 1 },
  });
  await db.prepare("delete from posts where id=?").bind(draft.id).run();
  expect(await comments.list(admin)).toEqual({ rows: [], total: 0 });
  expect(await db.prepare("select count(*) as n from comment_reports").first("n")).toBe(0);
});

test("filters, pinning, score and tied timestamps paginate whole threads consistently", async () => {
  const createdAt = "2021-03-01T00:00:00.000Z";
  const add = (person: string) => comments.add(person, { ...root, staffId: "owner", createdAt });
  const [a, b] = await Promise.all([add(first), add(first)]);
  const late = await comments.add(second, root);
  const options = { ...thread, limit: 1, createdBefore: createdAt, authorId: first };
  const sorted = [a.id, b.id].sort();
  expect(await comments.list(options)).toMatchObject({ total: 2, rows: [{ id: sorted[1] }] });
  expect(await comments.list({ ...options, page: 2 })).toMatchObject({
    total: 2,
    rows: [{ id: sorted[0] }],
  });
  expect(await comments.list({ ...options, page: 3 })).toEqual({ total: 2, rows: [] });
  await comments.vote(first, a.id, 1);
  expect((await comments.list({ ...thread, order: "best" })).rows[0].id).toBe(a.id);
  await comments.vote(second, a.id, -1);
  expect((await comments.list({ ...thread, order: "best" })).rows[0].id).toBe(late.id);
  expect((await comments.list({ ...thread, order: "likes" })).rows[0].id).toBe(a.id);
  await comments.vote(second, a.id, -1, true);
  await comments.moderate("owner", b.id, { pinned: true });
  expect((await comments.list(thread)).rows.map((x) => x.id)).toEqual([b.id, late.id, a.id]);
  await comments.moderate("owner", b.id, { pinned: true });
  expect((await comments.list({ ...thread, order: "best" })).rows.map((x) => x.id)).toEqual([
    b.id,
    a.id,
    late.id,
  ]);
});

test("large UTF-8 content round trips and a rejected edit does not truncate or mark it edited", async () => {
  const html = "<p>" + "⛴".repeat(650000) + "</p>";
  const { id } = await comments.add(first, { ...root, html });
  await expect(comments.edit(first, id, "⛴".repeat(670000))).rejects.toThrow(/comment_size/);
  const saved = await createCommentRepository(db).get(id);
  expect(saved.edited_at).toBeNull();
  expect(saved.html).toBe(html);
  expect(await comments.edit(first, id, "Retried")).toMatchObject({
    html: "Retried",
    edited_at: expect.any(String),
  });
});

test("suspensions block member edits, replies and votes but preserve reads and reports", async () => {
  const { id } = await comments.add(first, root);
  const other = await comments.add(second, root);
  await comments.vote(first, other.id, 1);
  const reason = "Repeated spam";
  const saved = await setMemberCommenting(db, "owner", first, { reason });
  expect(saved).toMatchObject({
    can_comment: false,
    commenting: {
      disabled: true,
      disabled_reason: reason,
      disabled_until: null,
    },
  });
  const publicComment = await comments.get(id);
  expect(publicComment.html).toEqual(root.html);
  expect(JSON.stringify(publicComment)).not.toMatch(
    /Repeated spam|can_comment|disabled_reason|commenting/,
  );
  expect((await comments.get(id, undefined, "owner")).member).toMatchObject({
    can_comment: false,
    commenting: saved?.commenting,
  });
  const denied = { code: "suspended", reason };
  await expect(comments.add(first, root)).rejects.toMatchObject(denied);
  await expect(comments.add(first, { parentId: other.id, html: "reply" })).rejects.toMatchObject(
    denied,
  );
  await expect(comments.edit(first, id, "edit")).rejects.toMatchObject(denied);
  await expect(comments.remove(first, id)).rejects.toMatchObject(denied);
  await expect(comments.vote(first, other.id, -1)).rejects.toMatchObject(denied);
  await expect(comments.vote(first, other.id, 1, true)).rejects.toMatchObject(denied);
  await comments.report(first, other.id);
  expect(await comments.get(other.id, first, "owner")).toMatchObject({
    liked: true,
    count: { reports: 1, replies: 0, likes: 1 },
  });
  expect(await comments.counts()).toEqual({ harbor: 2 });
  const future = new Date(Date.now() + 86_400_000).toISOString();
  expect(
    await setMemberCommenting(db, "owner", first, { reason, expires_at: future }),
  ).toMatchObject({
    can_comment: false,
    commenting: { disabled: true, disabled_until: future },
  });
  await expect(comments.add(first, root)).rejects.toMatchObject(denied);
  const past = new Date(Date.now() - 86_400_000).toISOString();
  expect(await setMemberCommenting(db, "owner", first, { reason, expires_at: past })).toMatchObject(
    {
      can_comment: true,
      commenting: { disabled: true, disabled_reason: reason, disabled_until: past },
    },
  );
  await comments.vote(first, other.id, 1, true);
  expect(await comments.edit(first, id, "edit")).toMatchObject({ html: "edit" });
});

test("bulk hiding and the restriction roll back together and enable leaves hidden comments alone", async () => {
  const { id } = await comments.add(first, root);
  const keep = await comments.add(second, root);
  const reply = await comments.add(first, { parentId: keep.id, html: "Spam" });
  const deleted = await comments.add(first, root);
  await comments.remove(first, deleted.id);
  const disable = { reason: "Spam", hide_comments: true };
  expect(await setMemberCommenting(db, "writer", first, disable)).toBeNull();
  expect(await setMemberCommenting(db, "owner", "missing", disable)).toBeNull();
  const before = await getMember(db, first);
  await db
    .prepare(
      "create trigger fail_hide after update of status on comments begin select raise(abort,'test hide rollback'); end",
    )
    .run();
  await expect(setMemberCommenting(db, "owner", first, disable)).rejects.toThrow();
  expect(await getMember(db, first)).toEqual(before);
  expect(await comments.counts()).toEqual({ harbor: 3 });
  await db.prepare("drop trigger fail_hide").run();
  await setMemberCommenting(db, "owner", first, disable);
  expect(await comments.list(thread)).toMatchObject({
    total: 1,
    rows: [{ id: keep.id, replies: [] }],
  });
  expect(await comments.get(deleted.id)).toMatchObject({ status: "deleted" });
  for (const item of [id, reply.id])
    expect(await comments.get(item)).toMatchObject({ status: "hidden", html: null });
  for (let i = 0; i < 2; i++)
    expect(await setMemberCommenting(db, "owner", first, null)).toMatchObject({
      can_comment: true,
      commenting: { disabled: false, disabled_reason: null, disabled_until: null },
    });
  expect(await comments.counts()).toEqual({ harbor: 1 });
  await comments.add(first, root);
  expect(await comments.counts()).toEqual({ harbor: 2 });
});
