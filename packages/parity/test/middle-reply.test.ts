import type { Page } from "playwright";
import { expect, test } from "vitest";
import {
  authorName,
  json,
  membersComments,
  opener,
  readerName,
  reply,
  thread,
} from "../comment-fixture";
import { checkLanding, type CommentState, withCommentLinks } from "../comment-links";
import { worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const thanks = "Thank you.";

interface Discussion {
  postId: string;
  question: string;
  answer: string;
  response: string;
}

async function checkReads(page: Page, ids: Discussion, state: CommentState) {
  const { postId, question, answer, response } = ids;
  const status = state === "restored" ? "published" : state;
  const published = status === "published";
  const middle = {
    id: answer,
    parent_id: question,
    in_reply_to_id: null,
    in_reply_to_snippet: null,
    status,
    html: published ? "<p>" + reply + "</p>" : null,
    member: { name: readerName },
    count: { direct_replies: 1, likes: 0 },
  };
  const child = {
    id: response,
    parent_id: question,
    in_reply_to_id: answer,
    in_reply_to_snippet: published ? reply : "[removed]",
    status: "published",
    html: "<p>" + thanks + "</p>",
    member: { name: authorName },
    count: { direct_replies: 0, likes: 0 },
  };
  const root = {
    id: question,
    parent_id: null,
    status: "published",
    html: "<p>" + opener + "</p>",
    member: { name: authorName },
    count: { replies: published ? 2 : 1, direct_replies: published ? 1 : 0 },
    replies: [middle, child],
  };
  async function read(path: string) {
    const data = await json(
      await page.request.get(membersComments + path),
      200,
      "Read the discussion as a reader",
    );
    if (!published) expect(JSON.stringify(data)).not.toContain(reply);
    return data;
  }
  const listing = await read("post/" + postId + "/");
  expect(listing.comments).toMatchObject([root]);
  expect((await read(question + "/")).comments).toMatchObject([root]);
  for (const row of [middle, child]) {
    const [direct] = (await read(row.id + "/")).comments;
    if (row === child && !published) {
      expect(
        changed ? reply : direct.in_reply_to_snippet,
        "Redact the unavailable answer in the response snippet",
      ).toBe("[removed]");
    }
    expect(direct).toMatchObject({ ...row, count: { ...row.count, replies: 0 }, replies: [] });
  }
  // Both replies retain their places, but only published replies count on the question.
  const path = question + "/replies/";
  const list = await read(path);
  expect(list.meta.pagination.total).toBe(2);
  expect(list.comments).toMatchObject([middle, child]);
  const included = await read(path + "?include=count.replies,count.direct_replies");
  for (const [index, row] of [middle, child].entries()) {
    expect(included.comments[index]).toMatchObject({
      id: row.id,
      count: { replies: 0, direct_replies: row.count.direct_replies },
    });
    expect(list.comments[index].count, "Default reply list omits the thread total").toEqual(
      row.count,
    );
    expect(listing.comments[0].replies[index].count).toEqual(row.count);
  }
}

async function visit(
  page: Page,
  viewer: string,
  address: string,
  state: CommentState,
  link: "answer" | "response",
) {
  const { width } = page.viewportSize()!;
  const root = thread(page);
  const rows = root.getByTestId("animated-comment");
  const bodies = root.getByTestId("comment-content");
  const notice = root.getByText("The linked comment is no longer available.", { exact: true });
  const marks = bodies.locator("mark");
  const redacted = state === "hidden" || state === "deleted";
  const missing = redacted && link === "answer";
  await page.goto("about:blank");
  for (const action of ["open", "reload"]) {
    const result = action === "open" ? await page.goto(address) : await page.reload();
    expect(result?.status()).toBe(200);
    if (redacted) expect(await result!.text()).not.toContain(reply);
    await root.getByTestId(viewer === "guest" ? "cta-box" : "main-form").waitFor({ timeout: 8000 });
    await expect
      .poll(() => bodies.allInnerTexts())
      .toEqual(redacted ? [opener, thanks] : [opener, reply, thanks]);
    await expect
      .poll(() => root.getByTestId("count").innerText())
      .toBe(redacted ? "2 comments" : "3 comments");
    await expect
      .poll(() => rows.evaluateAll((items) => items.map((row) => getComputedStyle(row).opacity)))
      .toEqual(["1", "1", "1"]);
    await (missing ? notice : marks.first()).waitFor({ timeout: 5000 });
    await checkLanding(
      page,
      missing ? undefined : link === "answer" ? bodies.nth(1) : bodies.last(),
    );
    expect(page.url()).toBe(address);
    expect(await notice.count()).toBe(missing ? 1 : 0);
    expect(await marks.allInnerTexts()).toEqual(
      missing ? [] : [link === "answer" ? reply : thanks],
    );

    // A nested response owns its own buttons, even inside a placeholder's subtree.
    const actions = await rows.evaluateAll((items) =>
      items.map((row) =>
        Array.from(row.querySelectorAll("button"))
          .filter((button) => button.closest('[data-testid="animated-comment"]') === row)
          .map(
            (button) =>
              button.dataset.testid ?? button.closest("[data-testid]")?.getAttribute("data-testid"),
          ),
      ),
    );
    const controls = [
      "like-button",
      "dislike-button",
      "reply-button",
      ...(viewer === "guest" ? [] : ["more-button"]),
    ];
    expect(actions).toEqual([controls, redacted ? [] : controls, controls]);
    const blank = root.getByTestId("blank-avatar");
    const label = root.getByText(/^This comment has been (hidden|removed)\.$/);
    expect(await blank.count()).toBe(redacted ? 1 : 0);
    expect(await label.allInnerTexts()).toEqual(
      redacted
        ? [state === "hidden" ? "This comment has been hidden." : "This comment has been removed."]
        : [],
    );
    // Ghost pads the content wrapper by four pixels. Compare the text itself.
    const paragraphs = bodies.locator("p");
    const question = (await paragraphs.first().boundingBox())!;
    const response = (await paragraphs.last().boundingBox())!;
    const indent = width === 390 ? 32 : 36;
    expect(response.x - question.x).toBe(2 * indent);
    if (redacted) {
      expect(await rows.first().innerHTML()).not.toContain(reply);
      expect((await label.boundingBox())!.x - question.x).toBe(indent);
      expect(response.y - (await blank.boundingBox())!.y).toBe(width === 390 ? 92.875 : 98.25);
    } else {
      expect((await paragraphs.nth(1).boundingBox())!.x - question.x).toBe(indent);
    }
    if (!changed)
      await page.screenshot({
        path: `test-results/middle-reply/${target}-${viewer}-${state}-${link}-${action}-${width}.png`,
      });
    if (
      action === "reload" &&
      ((state === "hidden" && link === "response") || (state === "restored" && link === "answer"))
    ) {
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      expect(await marks.count()).toBe(0);
    }
  }
}

test(
  "A response keeps its link when the answer between it and the question is unavailable",
  { timeout: 180_000 },
  async () => {
    await withCommentLinks(2824, async ({ postId, link, question, readers, write, moderate }) => {
      const answer = await write(reply, question);
      const response = await write(thanks, question, answer);
      for (const state of ["published", "hidden", "restored", "deleted"] as const) {
        if (state !== "published") await moderate(answer, state);
        await Promise.all(
          readers.map(async ([viewer, page]) => {
            await checkReads(page, { postId, question, answer, response }, state);
            await visit(page, viewer, link + answer, state, "answer");
            await visit(page, viewer, link + response, state, "response");
          }),
        );
      }
    });
  },
);
