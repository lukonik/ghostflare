import type { Page } from "playwright";
import { expect } from "vitest";
import { json, membersComments, opener, reply } from "./comment-fixture";
import { fixture } from "./fixture";
import { admin } from "./member-helpers";

const html = (text: string) => "<p>" + text + "</p>";
export async function seedDiscussion(
  staff: Page,
  author: Page,
  reader: Page,
  width: number,
  question = html(opener),
  answer = html(reply),
) {
  const [post] = (
    await json(
      await staff.request.post(admin + "posts/", {
        data: {
          posts: [{ title: "Sunday crossing " + width, html: fixture.html, status: "published" }],
        },
        params: { source: "html" },
      }),
      201,
      "Publish article",
    )
  ).posts;
  expect(post.visibility).toBe("public");
  async function add(page: Page, body: string, parent_id?: string) {
    const [comment] = (
      await json(
        await page.request.post(membersComments, {
          data: { comments: [{ post_id: post.id, html: body, parent_id }] },
        }),
        201,
        "Seed discussion",
      )
    ).comments;
    return comment.id as string;
  }
  const id = await add(author, question);
  const child = await add(reader, answer, id);
  return { path: "/" + post.slug + "/", postId: post.id as string, id, child };
}

export function twoRoutes(middle: string, end: string) {
  const link = (href: string) =>
    '<a target="_blank" rel="ugc noopener noreferrer nofollow" href="' + href + '">the route</a>';
  return {
    text: "Check the route " + middle + " and the route " + end,
    body: html("Check " + link("/maps/") + " " + middle + " and " + link("/updates/") + " " + end),
  };
}

export const initialRoutes = twoRoutes("first", "again.");
