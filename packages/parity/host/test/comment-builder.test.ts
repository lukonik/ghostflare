import { expect, it } from "vitest";
import { commentBuilder } from "../comment-fixture";

// Ghost packages/testing/test-data/test/builders.test.ts:236-310.
const timestamp = "2026-01-02T03:04:05.000Z";

function author(id: string) {
  return {
    id,
    transient_id: "00000000-0000-4000-8000-000000000001",
    uuid: "00000000-0000-4000-8000-000000000001",
    name: "Sam Example",
    email: "sam@example.com",
    status: "free",
    note: null,
    subscribed: false,
    labels: [] as unknown[],
    tiers: [],
    newsletters: [],
    subscriptions: [],
    email_count: 0,
    email_opened_count: 0,
    email_open_rate: null,
    geolocation: null,
    last_seen_at: null,
    last_commented_at: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

function builders(constant = false) {
  let index = 0;
  const nextId = () => "695735a5" + String(constant ? 1 : ++index).padStart(16, "0");
  return commentBuilder(() => ({
    now: new Date(timestamp),
    member: author(nextId()),
    postTitle: "News &  Updates!",
    suffix: "AbC123",
    postId: nextId(),
    id: nextId(),
    sentence: "Sample.",
  }));
}

it("links the member and post embed and keeps all standalone defaults", () => {
  const { comment } = builders();
  const built = comment({ html: "<p>Hello</p>" });
  expect(built.html).toBe("<p>Hello</p>");
  expect(built.member_id).toBe(built.member.id);
  expect(built.post_id).toBe(built.post.id);
  expect(built.status).toBe("published");
  expect(built.parent_id).toBeNull();
  expect(built.count.direct_replies).toBe(0);

  expect(builders().comment()).toStrictEqual({
    id: "695735a50000000000000003",
    html: "<p>Sample.</p>",
    status: "published",
    pinned: false,
    created_at: timestamp,
    updated_at: timestamp,
    post_id: "695735a50000000000000002",
    member_id: "695735a50000000000000001",
    parent_id: null,
    in_reply_to_id: null,
    in_reply_to_snippet: null,
    member: {
      id: "695735a50000000000000001",
      transient_id: "00000000-0000-4000-8000-000000000001",
      uuid: "00000000-0000-4000-8000-000000000001",
      name: "Sam Example",
      email: "sam@example.com",
      status: "free",
      note: null,
      subscribed: false,
      labels: [],
      tiers: [],
      newsletters: [],
      subscriptions: [],
      email_count: 0,
      email_opened_count: 0,
      email_open_rate: null,
      geolocation: null,
      last_seen_at: null,
      last_commented_at: null,
      created_at: timestamp,
      updated_at: timestamp,
    },
    post: {
      id: "695735a50000000000000002",
      title: "News &  Updates!",
      slug: "news-updates-abc123",
      url: "https://example.com/news-updates-abc123/",
    },
    count: { replies: 0, direct_replies: 0, likes: 0, dislikes: 0, reports: 0 },
  });
});

it("flattens replies depth first and distinguishes root parents from immediate targets", () => {
  const { commentThread, reply } = builders();
  const thread = commentThread("Root comment", [reply("First reply", ["Nested reply"]), reply()]);
  expect(thread).toHaveLength(4);
  const [root, first, nested, second] = thread;
  expect(thread.root).toBe(root);
  expect(thread.all).toBe(thread);
  expect(thread.map((row) => row.html)).toEqual([
    "<p>Root comment</p>",
    "<p>First reply</p>",
    "<p>Nested reply</p>",
    "<p>Sample.</p>",
  ]);
  expect(new Set(thread.map((row) => row.id)).size).toBe(4);
  for (const row of thread) {
    expect(row.member_id).toBe(row.member.id);
    expect(row.post_id).toBe(root.post_id);
    expect(row.post).toBe(root.post);
  }
  for (const row of [first, nested, second]) {
    expect(row.parent_id).toBe(root.id);
  }
  expect(first.in_reply_to_id).toBe(root.id);
  expect(first.in_reply_to_snippet).toBe("Root comment");
  expect(nested.in_reply_to_snippet).toBe("First reply");
  expect(second.in_reply_to_id).toBe(root.id);
  expect(second.in_reply_to_snippet).toBe("Root comment");
  expect(thread.map((row) => [row.count.replies, row.count.direct_replies])).toEqual([
    [3, 2],
    [1, 1],
    [0, 0],
    [0, 0],
  ]);

  const copy = structuredClone(thread);
  if (import.meta.env.MODE === "changed-comment") {
    copy[2].in_reply_to_id = copy.root.id;
  }
  expect(nested.in_reply_to_id).toBe(first.id);
  expect(copy[2].in_reply_to_id).toBe(copy[1].id);
});

it("expands numbered replies in order", () => {
  const { commentThread } = builders();
  const [root, ...replies] = commentThread("Root comment", 3);
  expect(replies.map((row) => row.html)).toEqual([
    "<p>Reply 1</p>",
    "<p>Reply 2</p>",
    "<p>Reply 3</p>",
  ]);
  expect(replies.map((row) => row.in_reply_to_snippet)).toEqual([
    "Root comment",
    "Root comment",
    "Root comment",
  ]);
  expect(root.count).toMatchObject({ replies: 3, direct_replies: 3 });
});

it("derives snippets from HTML and accepts a replacement count by reference", () => {
  const { commentThread, reply } = builders();
  const count = { replies: 9, direct_replies: 9, likes: 1, dislikes: 0, reports: 0 };
  const [, first, second] = commentThread({ html: "<p>Hello <strong>world</strong>!</p>" }, [
    reply(),
    reply({ parent_id: "custom-parent", in_reply_to_snippet: "Custom snippet", count }),
  ]);
  expect(first.in_reply_to_snippet).toBe("Hello world!");
  expect(second.parent_id).toBe("custom-parent");
  expect(second.in_reply_to_snippet).toBe("Custom snippet");
  expect(second.count).toBe(count);
  expect(second.count).toEqual({
    replies: 9,
    direct_replies: 9,
    likes: 1,
    dislikes: 0,
    reports: 0,
  });
});

it("uses child text and ID for nested replies while retaining the root post", () => {
  const { commentThread, reply } = builders();
  const member = author("new-member");
  const post = { id: "new-post", title: "Local", slug: "local", url: "/local/" };
  const overrides = {
    id: "child",
    html: "  A<b>B</b> &amp;\n  C ",
    member,
    post,
    post_id: "override",
    in_reply_to_id: "explicit",
  };
  const specs = [reply(overrides, 2)];
  for (const thread of [commentThread("root", specs), commentThread("root", specs)]) {
    const [root, child, ...nested] = thread;
    expect(child.post).toBe(post);
    expect(child.member).toBe(member);
    expect(child.member_id).not.toBe(member.id);
    expect(child.post_id).toBe("override");
    expect(child.in_reply_to_id).toBe("explicit");
    expect(child.count).toMatchObject({ replies: 2, direct_replies: 2 });
    expect(nested.map((row) => row.html)).toEqual(["<p>Reply 1</p>", "<p>Reply 2</p>"]);
    for (const row of nested) {
      expect(row.post).toBe(root.post);
      expect(row.post_id).toBe(root.post_id);
      expect(row.parent_id).toBe(root.id);
      expect(row.in_reply_to_id).toBe("child");
      expect(row.in_reply_to_snippet).toBe("AB &amp; C");
    }
  }
});

it("isolates generated counts, member arrays and posts when values and specs repeat", () => {
  const { commentThread, reply } = builders(true);
  const specs = [reply("First", ["Nested"])];
  const first = commentThread("root", specs);
  const second = commentThread("root", specs);
  first.root.count.likes++;
  first.root.member.labels.push({ name: "Example" });
  first.root.post.title = "Changed";
  expect(first[1].post.title).toBe("Changed");
  expect(first[1].member.labels).toEqual([]);
  expect(first[1].count.likes).toBe(0);
  for (const row of second) {
    expect(row.count.likes).toBe(0);
    expect(row.member.labels).toEqual([]);
    expect(row.post.title).toBe("News &  Updates!");
  }
});
