import type { Page } from "playwright";
import { expect } from "vitest";
import {
  adminComments,
  authorName,
  json,
  membersComments,
  opener,
  readerName,
  reply,
} from "./comment-fixture";
import { fixture } from "./fixture";
import { admin } from "./member-helpers";

const order = "count__net_score desc, created_at desc";

export async function seedDiscussion(staff: Page, page: Page, authorId: string, total: number) {
  const questions = Array.from({ length: total }, (_, i) =>
    i === 21 ? opener : "Ferry stop " + (i + 1),
  );

  const [post] = (
    await json(
      await staff.request.post(admin + "posts/", {
        data: {
          posts: [
            {
              title: "Sunday service " + page.viewportSize()!.width,
              html: fixture.html.repeat(32),
              status: "published",
            },
          ],
        },
        params: { source: "html" },
      }),
      201,
      "Publish a tall article",
    )
  ).posts;
  expect(post.visibility).toBe("public");
  // Give every thread a distinct second, with neighbors on both sides of the target.
  const ids: string[] = [];
  for (const [index, text] of questions.entries()) {
    const created_at = new Date(Date.UTC(2024, 0, 1, 12, 0, 59 - index)).toISOString();
    const entry = {
      post_id: post.id,
      member_id: authorId,
      html: "<p>" + text + "</p>",
      created_at,
    };
    const [saved] = (
      await json(
        await staff.request.post(adminComments, {
          data: { comments: [entry] },
        }),
        201,
        "Seed a dated question",
      )
    ).comments;
    expect(saved).toMatchObject({ created_at, html: entry.html, status: "published" });
    ids.push(saved.id);
  }
  const question = ids[questions.indexOf(opener)]!;
  const [answer] = (
    await json(
      await page.request.post(membersComments, {
        data: {
          comments: [{ post_id: post.id, parent_id: question, html: "<p>" + reply + "</p>" }],
        },
      }),
      201,
      "Answer the question as a second subscriber",
    )
  ).comments;
  expect(answer).toMatchObject({
    parent_id: question,
    status: "published",
    member: { name: readerName },
  });
  const path = membersComments + "post/" + post.id + "/";
  const originals = ids.map((id, index) => ({ id, html: "<p>" + questions[index] + "</p>" }));
  async function read(viewer: Page, text = reply, added?: { id: string; html: string }) {
    const expected = added ? [added, ...originals] : originals;
    const pages = Math.ceil(expected.length / 20);
    for (let number = 1; number <= pages; number++) {
      const data = await json(
        await viewer.request.get(path, { params: { order, page: number, limit: 20 } }),
        200,
        "Read discussion page " + number,
      );
      expect(data.meta.pagination).toMatchObject({
        page: number,
        total: expected.length,
        pages,
        next: number < pages ? number + 1 : null,
      });
      expect(data.comments).toMatchObject(
        expected.slice((number - 1) * 20, number * 20).map(({ id, html }) => ({
          id,
          html,
          parent_id: null,
          member: { name: authorName },
          status: "published",
          replies:
            id === question
              ? [
                  {
                    id: answer.id,
                    parent_id: question,
                    status: "published",
                    html: "<p>" + text + "</p>",
                    member: { name: readerName },
                    edited_at: text === reply ? null : expect.any(String),
                  },
                ]
              : [],
        })),
      );
    }
  }
  return { post, questions, ids, question, answer: answer.id as string, read };
}
