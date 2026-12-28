import type { Page, Request } from "playwright";
import { expect } from "vitest";
import {
  adminComments,
  authorName,
  json,
  membersComments,
  opener,
  readerName,
  reply,
  thread,
} from "./comment-fixture";
import { fixture } from "./fixture";
import { admin, worker } from "./member-helpers";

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

export async function reportQueue(staff: Page) {
  const response = await staff.request.get(adminComments, {
    params: { filter: "count.reports:>0" },
  });
  return (await json(response, 200, "Read the staff report queue")).comments;
}

export async function checkReport(request: Request) {
  expect(request.method()).toBe("POST");
  expect(request.postData()).toBeNull();
  expect(request.headers()["content-type"]).toBe("application/json");
  const sent = await request.response();
  expect(sent?.status()).toBe(204);
  expect((await sent!.body()).length).toBe(0);
}

export async function reportedAnswer(
  staff: Page,
  author: Page,
  reader: Page,
  authorId: string,
  guest: Page,
) {
  const question = "<p>Which pier?</p>";
  const viewport = author.viewportSize()!;
  const { width } = viewport;
  await staff.setViewportSize(viewport);
  const { path, postId, id, child } = await seedDiscussion(
    staff,
    author,
    reader,
    width,
    question,
    initialRoutes.body,
  );
  const nested = { parent_id: id, in_reply_to_id: child, html: "<p>Thank you.</p>" };
  const last = (
    await json(
      await author.request.post(membersComments, {
        data: { comments: [{ post_id: postId, ...nested }] },
      }),
      201,
      "Reply to the answer",
    )
  ).comments[0].id;
  const publicPath = membersComments + "post/" + postId + "/";
  const before = (await json(await guest.request.get(publicPath), 200, "Read the thread")).comments;
  const readerId = before[0].replies[0].member.id;
  async function visit(page: Page, suspended: boolean) {
    await page.goto(path);
    const root = thread(page);
    await expect
      .poll(() => root.getByTestId("comment-content").allInnerTexts())
      .toEqual(["Which pier?", initialRoutes.text, "Thank you."]);
    expect(await root.getByTestId("commenting-disabled-box").count()).toBe(Number(suspended));
    expect(await root.getByTestId("main-form").count()).toBe(suspended ? 0 : 1);
    for (const action of ["like-button", "dislike-button", "reply-button"]) {
      expect(await root.getByTestId(action).count(), action).toBe(suspended ? 0 : 3);
    }
    expect(await root.getByTestId("more-button").count()).toBe(suspended ? 2 : 3);
    await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  }
  await visit(reader, false);
  await author.bringToFront();
  await visit(author, false);
  const root = thread(author);
  await root.getByTestId("more-button").nth(1).getByRole("button").first().click();
  await root
    .getByTestId("comment-context-menu-inner")
    .getByRole("button", { name: /^Report/ })
    .click();
  const popup = worker
    ? author.getByRole("dialog")
    : author.frameLocator('iframe[title="reportPopup"]');
  const report = popup.getByRole("button", { name: "Report", exact: true });
  const reportURL = membersComments + child + "/report/";
  const [request] = await Promise.all([
    author.waitForRequest((req) => new URL(req.url()).pathname === reportURL),
    report.click(),
  ]);
  await checkReport(request);
  await popup
    .getByRole("heading", { name: "Report this comment?" })
    .waitFor({ state: "hidden", timeout: 4000 });
  const queue = await reportQueue(staff);
  expect(readerId).not.toBe(authorId);
  expect(queue).toHaveLength(width === 390 ? 2 : 1);
  expect(queue).toContainEqual(expect.objectContaining({ id: child, parent_id: id }));
  const published = { status: "published", edited_at: null };
  const byAuthor = { ...published, member: { id: authorId, name: authorName } };
  expect(before).toMatchObject([
    {
      ...byAuthor,
      id,
      html: question,
      parent_id: null,
      replies: [
        {
          ...published,
          id: child,
          parent_id: id,
          in_reply_to_id: null,
          html: initialRoutes.body,
          member: { name: readerName },
        },
        { ...byAuthor, ...nested, id: last },
      ],
    },
  ]);

  await staff.bringToFront();
  await staff.goto("about:blank");
  await staff.goto("/ghost/#/comments", { waitUntil: "domcontentloaded" });
  const rows = staff
    .getByTestId("comment-list-row")
    .filter({ hasText: "Sunday crossing " + width });
  const row = rows.filter({ hasText: readerName });
  await row.waitFor();
  expect(await row.innerText()).toContain(initialRoutes.text);
  return { id, child, postId, path, width, before, visit, queue, readerId, publicPath, rows, row };
}
