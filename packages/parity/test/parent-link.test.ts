import type { Page } from "playwright";
import { expect, test } from "vitest";
import { json, membersComments, opener, readerName, reply, thread } from "../comment-fixture";
import { checkLanding, type CommentState, withCommentLinks } from "../comment-links";
import { worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const placeholders = {
  hidden: "This comment has been hidden.",
  deleted: "This comment has been removed.",
};

async function checkReads(
  page: Page,
  postId: string,
  question: string,
  answer: string,
  state: CommentState,
) {
  const status = state === "restored" ? "published" : state;
  const parent = {
    id: question,
    status,
    html: status === "published" ? "<p>" + opener + "</p>" : null,
  };
  const child = {
    id: answer,
    status: "published",
    parent_id: question,
    html: "<p>" + reply + "</p>",
    member: { name: readerName },
  };
  async function read(path: string) {
    const data = await json(
      await page.request.get(membersComments + path + "/"),
      200,
      "Read the discussion as a reader",
    );
    if (!parent.html) expect(JSON.stringify(data)).not.toContain(opener);
    return data.comments;
  }
  expect(await read("post/" + postId)).toMatchObject([{ ...parent, replies: [child] }]);
  expect(await read(question)).toMatchObject([parent]);
  expect(await read(answer)).toMatchObject([child]);
}

async function visit(
  page: Page,
  viewer: string,
  address: string,
  state: CommentState,
  link: "question" | "answer",
) {
  const { width, height } = page.viewportSize()!;
  const root = thread(page);
  const bodies = root.getByTestId("comment-content");
  const marks = bodies.locator("mark");
  const notice = root.getByText("The linked comment is no longer available.", { exact: true });
  const redacted = state === "hidden" || state === "deleted";
  const missing = redacted && link === "question";
  await page.goto("about:blank");
  for (const action of ["open", "reload"]) {
    const response = action === "open" ? await page.goto(address) : await page.reload();
    expect(response?.status()).toBe(200);
    if (redacted) expect(await response!.text()).not.toContain(opener);
    await root.getByTestId(viewer === "guest" ? "cta-box" : "main-form").waitFor({ timeout: 8000 });
    await expect.poll(() => bodies.allInnerTexts()).toEqual(redacted ? [reply] : [opener, reply]);
    await expect
      .poll(() => root.getByTestId("count").innerText())
      .toBe(redacted ? "1 comment" : "2 comments");
    await expect
      .poll(() =>
        root
          .getByTestId("animated-comment")
          .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).opacity)),
      )
      .toEqual(["1", "1"]);
    // Initial navigation can wait for page load even after the rows are visible.
    await (missing ? notice : marks.first()).waitFor({ timeout: 5000 });
    const visible = await notice.isVisible();
    expect(
      changed && missing ? !visible : visible,
      "Only a link to an unavailable question shows the notice",
    ).toBe(missing);
    expect(await notice.count()).toBe(missing ? 1 : 0);
    const linkedBody = link === "answer" ? bodies.last() : bodies.first();
    await checkLanding(page, missing ? undefined : linkedBody);
    expect(page.url()).toBe(address);
    expect(await marks.allInnerTexts()).toEqual(
      missing ? [] : [link === "answer" ? reply : opener],
    );

    const placeholder = root.getByText(/^This comment has been (hidden|removed)\.$/);
    const portrait = root.getByTestId("blank-avatar");
    expect(await placeholder.allInnerTexts()).toEqual(redacted ? [placeholders[state]] : []);
    expect(await portrait.count()).toBe(redacted ? 1 : 0);
    if (redacted) {
      expect(await root.getByText(opener, { exact: true }).count()).toBe(0);
      expect(await page.locator(".gh-comments").innerHTML()).not.toContain(opener);
      const label = (await placeholder.boundingBox())!;
      const avatar = (await portrait.boundingBox())!;
      const answer = (await bodies.last().boundingBox())!;
      expect([avatar.width, avatar.height]).toEqual([32, 32]);
      expect(label.x - avatar.x).toBe(width === 390 ? 40 : 44);
      expect(label.y - avatar.y).toBe(width === 390 ? 3.75 : 2.625);
      expect(answer.y - avatar.y).toBe(width === 390 ? 92.875 : 98.25);
      expect(
        await placeholder.evaluate((el) => {
          const style = getComputedStyle(el);
          return [style.color, style.fontSize, style.lineHeight];
        }),
      ).toEqual([
        "rgba(23, 23, 23, 0.4)",
        ...(width === 390 ? ["15px", "22.5px"] : ["16.5px", "24.75px"]),
      ]);
      // The guest invitation pushes the answer below the fold on desktop.
      // On an answer link it is always centered, even with an unavailable parent.
      expect(answer.y + answer.height <= height).toBe(
        !(missing && viewer === "guest" && width === 1280),
      );
    }
    if (!changed)
      await page.screenshot({
        path: `test-results/parent-link/${target}-${viewer}-${state}-${link}-${action}-${width}.png`,
      });
    // Check that each kind of highlight clears without delaying the other visits.
    if (!missing && action === "reload" && (state === "hidden" || state === "restored")) {
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      expect(await marks.count()).toBe(0);
    }
  }
}

async function followPlaceholder(page: Page, address: string) {
  // Changing just the fragment on the loaded answer uses Ghost's hash handler,
  // not the initial lookup. The existing placeholder is a scroll destination.
  const root = thread(page);
  const label = root.getByText(/^This comment has been (hidden|removed)\.$/);
  expect(await page.goto(address)).toBeNull();
  await checkLanding(page, label);
  expect(page.url()).toBe(address);
  expect(await root.getByText("The linked comment is no longer available.").count()).toBe(0);
  expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual([reply]);
  expect(await root.locator("mark").count()).toBe(0);
}

test(
  "A visible answer keeps its own link when the question is hidden or deleted",
  { timeout: 180_000 },
  async () => {
    await withCommentLinks(2822, async ({ postId, link, question, readers, write, moderate }) => {
      const answer = await write(reply, question);
      for (const state of ["published", "hidden", "restored", "deleted"] as const) {
        if (state !== "published") await moderate(question, state);
        await Promise.all(
          readers.map(async ([viewer, page]) => {
            await checkReads(page, postId, question, answer, state);
            await visit(page, viewer, link + question, state, "question");
            await visit(page, viewer, link + answer, state, "answer");
            if (state === "hidden" || state === "deleted")
              await followPlaceholder(page, link + question);
          }),
        );
      }
    });
  },
);
