import type { Page } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  json,
  membersComments,
  opener,
  readerEmail,
  readerName,
  reply,
  setMode,
  setupDiscussion,
  signInReader,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication } from "../member-helpers";

const thanks = "Thank you.";

const changed = import.meta.env.MODE === "changed";

interface Discussion {
  question: string;
  answer: string;
  response: string;
  authorId: string;
  readerId: string;
}

async function checkReplies(
  page: Page,
  viewer: "staff" | "guest" | "subscriber",
  { question, answer, response, authorId, readerId }: Discussion,
  status: "published" | "hidden" | "deleted",
) {
  const staff = viewer === "staff";
  const visible = status === "published" || (staff && status === "hidden");
  const prefix = staff ? adminComments : membersComments;
  const label = viewer + " / " + status;
  async function read(path: string) {
    const result = await json(await page.request.get(prefix + path), 200, label);
    const raw = JSON.stringify(result);
    if (!visible) expect(raw, label).not.toContain(reply);
    if (!staff) {
      expect(raw).not.toContain(readerEmail);
      expect(raw).not.toContain(fixture.email);
      expect(raw).not.toContain('"commenting"');
      expect(raw).not.toContain('"can_comment"');
    }
    return result;
  }

  function member(id: string, name: string, email: string) {
    return {
      id,
      name,
      uuid: expect.any(String),
      ...(staff && { email, can_comment: true, commenting: { disabled: false } }),
    };
  }
  const rows = [
    {
      id: answer,
      parent_id: question,
      in_reply_to_id: null,
      in_reply_to_snippet: null,
      status,
      html: visible ? "<p>" + reply + "</p>" : null,
      member: member(readerId, readerName, readerEmail),
      liked: false,
      disliked: false,
      count: { direct_replies: 1, likes: 1, ...(staff && { dislikes: 0, reports: 0 }) },
    },
    {
      id: response,
      parent_id: question,
      in_reply_to_id: answer,
      in_reply_to_snippet: visible ? reply : "[removed]",
      status: "published",
      html: "<p>" + thanks + "</p>",
      member: member(authorId, authorName, fixture.email),
      liked: false,
      disliked: viewer === "subscriber",
      count: { direct_replies: 0, likes: 0, ...(staff && { dislikes: 1, reports: 1 }) },
    },
  ];

  const path = question + "/replies/";
  const defaults = await read(path);
  const included = await read(path + "?include=count.replies,count.direct_replies");
  for (const list of [defaults, included]) {
    expect(list.meta.pagination, label).toEqual({
      page: 1,
      limit: 15,
      pages: 1,
      total: 2,
      next: null,
      prev: null,
    });
    expect(list.comments).toHaveLength(2);
  }
  expect(defaults.comments, label).toMatchObject(rows);
  for (const [index, row] of rows.entries()) {
    const current = defaults.comments[index];
    const counts = changed && staff ? { ...current.count, replies: 0 } : current.count;
    expect(counts, label + " default reply counts").toEqual(row.count);
    expect(current).not.toHaveProperty("replies");

    // Asking only for counts drops the member and snippet relations.
    const selected = included.comments[index];
    expect(selected).toMatchObject({
      id: row.id,
      parent_id: question,
      in_reply_to_id: row.in_reply_to_id,
      in_reply_to_snippet: null,
      status: row.status,
      html: row.html,
      member: null,
    });
    expect(selected.count, label).toEqual({ replies: 0, direct_replies: row.count.direct_replies });
    for (const key of ["replies", "liked", "disliked"]) expect(selected).not.toHaveProperty(key);

    const detail = await read(row.id + "/");
    expect(detail.comments, label).toMatchObject([{ ...row, replies: [] }]);
    expect(detail.comments[0].count).toEqual({ ...row.count, replies: 0 });
  }

  // The question counts visible replies even when the page keeps both rows.
  const root = await read(question + "/");
  expect(root.comments, label).toMatchObject([{ id: question, replies: rows }]);
  expect(root.comments[0].count).toEqual({
    replies: visible ? 2 : 1,
    direct_replies: visible ? 1 : 0,
    likes: 0,
    ...(staff && { dislikes: 0, reports: 0 }),
  });
}

test("Staff and readers see different reply details through moderation", async () => {
  await withMemberPublication(
    async ({ page: staff, origin, password, openViewer, mailUrl }) => {
      const postId = await setupDiscussion(staff, origin, password);
      await setMode(staff, "all");
      const author = await openViewer();
      const reader = await openViewer();
      const guest = await openViewer();
      const authorId = await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      const readerId = await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);

      async function add(page: Page, text: string, parent?: string, target?: string) {
        const html = "<p>" + text + "</p>";
        const result = await page.request.post(membersComments, {
          data: {
            comments: [{ post_id: postId, html, parent_id: parent, in_reply_to_id: target }],
          },
        });
        const [saved] = (await json(result, 201, "Publish a comment")).comments;
        expect(saved).toMatchObject({ id: expect.any(String), status: "published", html });
        return saved.id as string;
      }
      const question = await add(author, opener);
      const answer = await add(reader, reply, question);
      const response = await add(author, thanks, question, answer);
      // Give the two replies distinct counts. Only staff can see dislikes and reports.
      expect((await author.request.post(membersComments + answer + "/like/")).status()).toBe(204);
      for (const action of ["dislike", "report"]) {
        expect(
          (await reader.request.post(membersComments + response + "/" + action + "/")).status(),
        ).toBe(204);
      }

      const ids = { question, answer, response, authorId, readerId };
      for (const state of ["published", "hidden", "restored", "deleted"] as const) {
        const status = state === "restored" ? "published" : state;
        if (state !== "published") {
          const [actor, prefix] =
            state === "deleted" ? [reader, membersComments] : [staff, adminComments];
          const result = await actor.request.put(prefix + answer + "/", {
            data: { comments: [{ status }] },
          });
          expect((await json(result, 200, state)).comments[0]).toMatchObject({
            id: answer,
            status,
          });
        }
        await checkReplies(staff, "staff", ids, status);
        await checkReplies(guest, "guest", ids, status);
        await checkReplies(reader, "subscriber", ids, status);
      }
    },
    { port: 2828 },
  );
});
