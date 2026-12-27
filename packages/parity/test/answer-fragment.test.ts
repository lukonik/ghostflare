import type { Page } from "playwright";
import { expect, test } from "vitest";
import { opener, reply, thread } from "../comment-fixture";
import { checkLanding, rowActions, withCommentLinks } from "../comment-links";
import { worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

async function followAnswer(
  page: Page,
  viewer: "guest" | "subscriber",
  state: "hidden" | "deleted",
  question: string,
  answer: string,
) {
  const { width } = page.viewportSize()!;
  const root = thread(page);
  const rows = root.getByTestId("animated-comment");
  const body = root.getByTestId("comment-content");
  const marks = root.locator("mark");
  const notice = root.getByText("The linked comment is no longer available.", { exact: true });
  const placeholder =
    state === "hidden" ? "This comment has been hidden." : "This comment has been removed.";
  const controls = [
    "like-button",
    "dislike-button",
    "reply-button",
    ...(viewer === "guest" ? [] : ["more-button"]),
  ];
  await page.goto("about:blank");
  for (const step of ["open", "switch", "reload"]) {
    const initial = step === "open";
    const address = initial ? question : answer;
    const response = step === "reload" ? await page.reload() : await page.goto(address);
    if (step === "switch") {
      // A new document here would initialize the notice from the answer instead.
      expect(response).toBeNull();
    } else {
      expect(response?.status()).toBe(200);
      expect(await response!.text()).not.toContain(opener);
    }
    await root.getByTestId(viewer === "guest" ? "cta-box" : "main-form").waitFor({ timeout: 8000 });
    await (initial ? notice : marks.first()).waitFor({ timeout: 5000 });
    await expect
      .poll(() => rows.evaluateAll((items) => items.map((row) => getComputedStyle(row).opacity)))
      .toEqual(["1", "1"]);
    await checkLanding(page, initial ? undefined : body);
    expect(page.url()).toBe(address);
    const visible = await notice.isVisible();
    expect(
      changed && step === "switch" ? !visible : visible,
      "Keep the initial notice until the answer reloads",
    ).toBe(step !== "reload");
    expect(await notice.count()).toBe(step === "reload" ? 0 : 1);
    expect(await marks.allInnerTexts()).toEqual(initial ? [] : [reply]);
    expect(
      await rows
        .last()
        .evaluate((row) => [row === document.activeElement, getComputedStyle(row).outlineStyle]),
      "Highlight the answer text without focusing or outlining its entire row",
    ).toEqual([false, "none"]);
    expect(await root.getByTestId("count").innerText()).toBe("1 comment");
    expect(await root.getByText(placeholder, { exact: true }).isVisible()).toBe(true);
    expect(await rows.first().innerHTML()).not.toContain(opener);
    expect(await body.allInnerTexts()).toEqual([reply]);
    expect(await rowActions(rows)).toEqual([[], controls]);
    expect(await rows.last().locator("button:visible").count()).toBe(controls.length);
    if (!changed)
      await page.screenshot({
        path: `test-results/answer-fragment/${target}-${viewer}-${state}-${step}-${width}.png`,
      });
    if (!initial) {
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      expect(await marks.count()).toBe(0);
      expect(await notice.isVisible()).toBe(step === "switch");
      await checkLanding(page, body);
      expect(page.url()).toBe(answer);
    }
  }
}

test(
  "A linked question's notice survives switching to its answer until reload",
  { timeout: 120_000 },
  async () => {
    await withCommentLinks(2826, async ({ link, question, readers, write, moderate }) => {
      const answer = await write(reply, question);
      for (const state of ["hidden", "deleted"] as const) {
        if (state === "deleted") await moderate(question, "restored");
        await moderate(question, state);
        await Promise.all(
          readers.map(([viewer, page]) =>
            followAnswer(page, viewer, state, link + question, link + answer),
          ),
        );
      }
    });
  },
);

// The Worker also uses the row as a keyboard destination after deletion.
// Check that removing focus from ordinary fragment navigation preserves that path.
test.runIf(worker && !changed)("Deletion still focuses the surviving placeholder", async () => {
  await withCommentLinks(2826, async ({ link, question, readers, write }) => {
    const answer = await write(reply, question);
    await write("Thank you.", question, answer);
    const [, page] = readers[1];
    await page.goto(link + answer);
    const row = page.locator("#ghost-comments-" + answer);
    await row.locator("mark").waitFor();
    await row.getByRole("button", { name: "More actions" }).first().press("Enter");
    await row.getByRole("button", { name: "Delete", exact: true }).press("Enter");
    await page.getByRole("dialog").getByRole("button", { name: "Delete comment" }).press("Enter");
    await row.getByText("This comment has been removed.", { exact: true }).waitFor();
    expect(await row.evaluate((element) => element === document.activeElement)).toBe(true);
    expect(await row.getByTestId("comment-content").allInnerTexts()).toEqual(["Thank you."]);
  });
});
