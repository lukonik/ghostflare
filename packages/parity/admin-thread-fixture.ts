import type { Page, Request } from "playwright";
import { expect } from "vitest";
import { adminComments, authorName, json, readerEmail, readerName } from "./comment-fixture";
import { initialRoutes, reportedAnswer, reportQueue } from "./discussion-fixture";
import { fixture } from "./fixture";
import { admin } from "./member-helpers";

export function watchComments(staff: Page) {
  const requests: Request[] = [];
  function observe(request: Request) {
    const { pathname } = new URL(request.url());
    if (
      pathname.startsWith(adminComments) ||
      (pathname.startsWith(admin + "members/") && request.method() !== "GET")
    )
      requests.push(request);
  }
  staff.on("request", observe);

  return { requests, stop: () => staff.off("request", observe) };
}

export async function adminThreads(
  staff: Page,
  author: Page,
  reader: Page,
  authorId: string,
  guest: Page,
) {
  const { id, child, postId, width, before, visit, queue, readerId, publicPath, rows, row } =
    await reportedAnswer(staff, author, reader, authorId, guest);
  const [question] = before;
  const [answer, response] = question.replies;
  const title = "Sunday crossing " + width;
  const listURL = new URL("/ghost/#/comments", staff.url()).href;
  const href = (key: string) => "#/comments?thread=is%3A" + key;
  function threadPaths(key: string) {
    const metrics =
      "member,post,count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to";
    const selectedPath =
      adminComments +
      key +
      "/?" +
      new URLSearchParams({
        include: metrics.replace("count.direct_replies", "count.replies,count.direct_replies"),
      });
    const repliesPath =
      adminComments +
      "?" +
      new URLSearchParams({
        limit: "100",
        order: "created_at asc",
        include: metrics,
        filter: "(parent_id:" + key + "+in_reply_to_id:null),in_reply_to_id:" + key,
      });

    return [selectedPath, repliesPath];
  }
  const read = async (path: string) =>
    json(await staff.request.get(path), 200, "Staff thread read");
  const reports = () => read(adminComments + child + "/reports/");
  const prior = await reports();
  expect(prior.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
  const post = {
    id: postId,
    uuid: queue.find((entry: { id: string }) => entry.id === child).post.uuid,
    title,
    url: new URL("/sunday-crossing-" + width + "/", staff.url()).href,
    excerpt: fixture.body,
    feature_image: null,
  };
  const member = (memberId: string, uuid: string, name: string, email: string) => ({
    id: memberId,
    uuid,
    name,
    email,
    expertise: null,
    avatar_image: null,
    can_comment: true,
    commenting: { disabled: false, disabled_reason: null, disabled_until: null },
  });
  const published = { status: "published", edited_at: null, pinned: false };
  const parent = {
    ...published,
    id,
    parent_id: null,
    in_reply_to_id: null,
    in_reply_to_snippet: null,
    html: question.html,
    created_at: question.created_at,
    member: null,
  };
  const shared = { ...published, parent_id: id, parent, post };
  const counts = { replies: 0, likes: 0, dislikes: 0 };
  // Ghost filters count.reports out of an explicit single-read include, even on a reported answer.
  const selectedAnswer = {
    ...shared,
    id: child,
    in_reply_to_id: null,
    in_reply_to_snippet: "Which pier?",
    html: initialRoutes.body,
    created_at: answer.created_at,
    member: member(readerId, answer.member.uuid, readerName, readerEmail),
    count: { ...counts, direct_replies: 1 },
  };
  const questioner = member(authorId, question.member.uuid, authorName, fixture.email);
  const selectedQuestion = {
    ...parent,
    member: questioner,
    post,
    count: { ...counts, replies: 2, direct_replies: 1 },
  };
  const listedAnswer = { ...selectedAnswer, count: { ...selectedAnswer.count, reports: 1 } };
  const last = {
    ...shared,
    id: response.id,
    in_reply_to_id: child,
    in_reply_to_snippet: initialRoutes.text,
    html: "<p>Thank you.</p>",
    created_at: response.created_at,
    member: questioner,
    count: { ...counts, direct_replies: 0, reports: 0 },
  };
  const meta = { pagination: { page: 1, limit: 100, pages: 1, total: 1, next: null, prev: null } };
  const questionThread = {
    paths: threadPaths(id),
    selected: { comments: [selectedQuestion] },
    replies: { comments: [listedAnswer], meta },
  };
  const answerThread = {
    paths: threadPaths(child),
    selected: { comments: [selectedAnswer] },
    replies: { comments: [last], meta },
  };
  const listing = [
    last,
    listedAnswer,
    { ...selectedQuestion, count: { ...selectedQuestion.count, reports: 0 } },
  ];
  async function verifyAccess({
    paths,
    selected,
    replies,
  }: typeof questionThread | typeof answerThread) {
    const [selectedPath, repliesPath] = paths;
    expect(await read(selectedPath)).toEqual(selected);
    expect(await read(repliesPath)).toEqual(replies);
    for (const page of [guest, author, reader]) {
      for (const path of paths) {
        const denial = await json(await page.request.get(path), 403, "Staff access required");
        expect(denial.errors).toMatchObject([
          { type: "NoPermissionError", message: "Authorization failed" },
        ]);
      }
    }
  }
  const panel = staff.getByRole("dialog", { name: "Thread", exact: true });
  const close = panel.getByRole("button", { name: "Close", exact: true });
  type Selection = "question" | "answer";
  async function verifyPanel(name: Selection, page = staff, link = href) {
    const dialog = page.getByRole("dialog", { name: "Thread", exact: true });
    const question = name === "question";
    const key = question ? id : child;
    const next = question ? child : response.id;
    const text = question ? "Which pier?" : initialRoutes.text;
    const selected = dialog.getByTestId("comment-thread-row-" + key);
    const reply = dialog.getByTestId("comment-thread-row-" + next);

    await expect
      .poll(() =>
        dialog
          .locator('[data-testid^="comment-thread-row-"]')
          .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-testid"))),
      )
      .toEqual([key, next].map((k) => "comment-thread-row-" + k));
    await expect
      .poll(() => dialog.boundingBox())
      .toEqual(
        width === 390
          ? { x: 97.5, y: 0, width: 292.5, height: 844 }
          : { x: 860, y: 0, width: 420, height: 800 },
      );
    expect(page.url()).toBe(new URL(link(key), listURL).href);
    expect(await dialog.getByRole("heading").allInnerTexts()).toEqual(["Thread", title]);
    expect(await dialog.getByText(fixture.body, { exact: true }).isVisible()).toBe(true);
    for (const [message, by, body] of [
      [selected, question ? authorName : readerName, text],
      [reply, question ? readerName : authorName, question ? initialRoutes.text : "Thank you."],
    ] as const) {
      expect(await message.getByText(by, { exact: true }).isVisible()).toBe(true);
      expect(await message.getByText(body, { exact: true }).isVisible()).toBe(true);
    }
    expect(await dialog.getByTestId("replies-metric").allInnerTexts()).toEqual([
      "1",
      question ? "1" : "0",
    ]);
    const context = dialog.getByTestId("replied-to-link");
    expect(await context.count()).toBe(question ? 0 : 1);
    if (!question) {
      expect(await context.innerText()).toBe("Which pier?");
      expect(await context.getAttribute("href")).toBe(link(id));
    }
    expect(await dialog.getByRole("button", { name: "1", exact: true }).count()).toBe(
      question ? 1 : 0,
    );
    expect(
      await dialog
        .getByRole("link", { name: "the route", exact: true })
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href"))),
    ).toEqual(["/maps/", "/updates/"]);
    expect(await dialog.innerText()).not.toContain("@example");
  }
  async function verifyReads(
    name: Selection,
    requests: Request[],
    thread = name === "question" ? questionThread : answerThread,
  ) {
    const paths = thread.paths;
    let selectedId: string | undefined;
    for (const [i, path] of paths.entries()) {
      const req = requests.find((r) => r.url() === new URL(path, listURL).href);
      expect(req?.method()).toBe("GET");
      expect(req?.postData()).toBeNull();
      const result = await json((await req!.response())!, 200, "Open the " + name);
      expect(result).toEqual(i === 0 ? thread.selected : thread.replies);

      if (i === 0) selectedId = result.comments[0].id;
    }
    return selectedId;
  }
  async function verifyUnchanged() {
    expect(await reports()).toEqual(prior);
    expect(await reportQueue(staff)).toEqual(queue);
    for (const page of [guest, author, reader]) {
      const discussion = await page.request.get(publicPath);
      const body = await json(discussion, 200, "Revisit the discussion");
      for (const value of [prior.comment_reports[0].id, fixture.email, readerEmail, '"reports"'])
        expect(await discussion.text()).not.toContain(value);
      if (page === guest) expect(body.comments).toEqual(before);
      else await visit(page, false);
    }
  }
  return {
    id,
    child,
    response,
    width,
    rows,
    row,
    title,
    listURL,
    href,
    read,
    questionThread,
    answerThread,
    listing,
    verifyAccess,
    panel,
    close,
    verifyPanel,
    verifyReads,
    verifyUnchanged,
  };
}
