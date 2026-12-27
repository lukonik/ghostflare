import type { Page } from "playwright";
import { expect, test } from "vitest";
import { json, membersComments, opener, readerName, reply, thread } from "../comment-fixture";
import { checkLanding, withCommentLinks } from "../comment-links";
import { worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

async function editAnswer(
  page: Page,
  link: string,
  question: string,
  answer: string,
  state: "hidden" | "deleted",
  before: string,
  after: string,
) {
  const { width } = page.viewportSize()!;
  const root = thread(page);
  const notice = root.getByText("The linked comment is no longer available.", { exact: true });
  const marks = root.locator("mark");
  const rows = root.getByTestId("animated-comment");
  const body = root.getByTestId("comment-content");
  const placeholder =
    state === "hidden" ? "This comment has been hidden." : "This comment has been removed.";
  const address = link + answer;
  const scroll = () => page.evaluate(() => window.scrollY);

  async function observe(step: string, text: string, marked: boolean) {
    expect(page.url()).toBe(step === "open" ? link + question : address);
    expect(await notice.count()).toBe(step === "reload" ? 0 : 1);
    expect(await notice.isVisible()).toBe(step !== "reload");
    expect(await marks.allInnerTexts()).toEqual(marked ? [text] : []);
    expect(await root.getByTestId("count").innerText()).toBe("1 comment");
    expect(await root.getByText(placeholder, { exact: true }).isVisible()).toBe(true);
    expect(await rows.first().innerHTML()).not.toContain(opener);
    expect(await body.allInnerTexts()).toEqual([text]);
    expect(await root.getByText("(edited)", { exact: true }).count()).toBe(text === reply ? 0 : 1);
    if (!changed)
      await page.screenshot({
        path: `test-results/edit-answer/${target}-${state}-${step}-${width}.png`,
      });
  }

  await page.goto("about:blank");
  const article = await page.goto(link + question);
  expect(article?.status()).toBe(200);
  expect(await article!.text()).not.toContain(opener);
  await notice.waitFor();
  await body.waitFor();
  await checkLanding(page);
  await observe("open", before, false);
  expect(await page.goto(address)).toBeNull();
  await marks.first().waitFor();
  await checkLanding(page, body);
  await observe("switch", before, true);
  await marks.first().waitFor({ state: "hidden", timeout: 5000 });
  await checkLanding(page, body);
  await observe("faded", before, false);
  const position = await scroll();

  const row = rows.last();
  await row.getByTestId("more-button").getByRole("button").first().click();
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  const field = row.getByTestId("form").getByTestId("editor");
  await expect
    .poll(() =>
      field.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent)),
    )
    .toBe(before);
  await field.fill(after);
  expect(await notice.isVisible()).toBe(true);
  expect(await marks.count()).toBe(0);
  expect(page.url()).toBe(address);
  expect(await scroll()).toBe(position);
  if (!changed)
    await page.screenshot({
      path: `test-results/edit-answer/${target}-${state}-editing-${width}.png`,
    });

  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "PUT" &&
        new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments + answer + "/",
    ),
    row.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  const saved = await json(response, 200, "Save the linked answer");
  expect(JSON.stringify(saved)).not.toContain(opener);
  expect(saved.comments).toMatchObject([
    {
      id: answer,
      parent_id: question,
      html: "<p>" + after + "</p>",
      edited_at: expect.any(String),
    },
  ]);
  await body.getByText(after, { exact: true }).waitFor();
  // The revised text can appear before the count refresh and link handling finish.
  await root.getByText("Loading comments…", { exact: true }).waitFor({ state: "hidden" });
  const visible = await notice.isVisible();
  expect(
    [changed ? !visible : visible, await marks.count()],
    "Saving keeps the notice without highlighting the answer again",
  ).toEqual([true, 0]);
  await checkLanding(page, body);
  expect(await scroll()).toBe(position);
  await observe("saved", after, false);

  const reload = await page.reload();
  expect(reload?.status()).toBe(200);
  expect(await reload!.text()).not.toContain(opener);
  await marks.first().waitFor();
  await checkLanding(page, body);
  await observe("reload", after, true);
  await marks.first().waitFor({ state: "hidden", timeout: 5000 });
  await checkLanding(page, body);
  expect(await marks.count()).toBe(0);
  expect(await notice.count()).toBe(0);
  expect(page.url()).toBe(address);
}

test(
  "Editing a linked answer preserves the initial notice and reading position until reload",
  { timeout: 120_000 },
  async () => {
    await withCommentLinks(2830, async ({ postId, link, question, readers, write, moderate }) => {
      const answer = await write(reply, question);
      const [, page] = readers[1];
      let before = reply;
      for (const state of ["hidden", "deleted"] as const) {
        if (state === "deleted") await moderate(question, "restored");
        await moderate(question, state);
        const after =
          state === "hidden"
            ? "The Sunday crossing leaves at seven."
            : "The Sunday crossing leaves at three.";
        await editAnswer(page, link, question, answer, state, before, after);
        for (const [, reader] of readers) {
          const list = await json(
            await reader.request.get(membersComments + "post/" + postId + "/"),
            200,
            "Reread the edited answer and unavailable question",
          );
          expect(JSON.stringify(list)).not.toContain(opener);
          expect(list.comments).toMatchObject([
            {
              id: question,
              status: state,
              html: null,
              replies: [
                {
                  id: answer,
                  parent_id: question,
                  status: "published",
                  member: { name: readerName },
                  html: "<p>" + after + "</p>",
                  edited_at: expect.any(String),
                },
              ],
            },
          ]);
        }
        before = after;
      }
    });
  },
);
