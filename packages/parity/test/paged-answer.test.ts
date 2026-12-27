import type { Page } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  json,
  membersComments,
  opener,
  readerName,
  reply,
  thread,
} from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const revision = "The Sunday crossing leaves at seven.";
const order = "count__net_score desc, created_at desc";
const questions = Array.from({ length: 24 }, (_, i) =>
  i === 21 ? opener : "Ferry stop " + (i + 1),
);

async function seed(staff: Page, page: Page, authorId: string) {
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
  return { post, ids, question, answer: answer.id as string };
}

test(
  "An answer link loads the surrounding page and keeps it through an edit and reload",
  { timeout: 120_000 },
  async () => {
    await withReplyReaders(2832, async (staff, author, page, authorId) => {
      const { post, ids, question, answer } = await seed(staff, page, authorId);
      const address = new URL("/" + post.slug + "/#ghost-comments-" + answer, page.url()).href;
      const path = membersComments + "post/" + post.id + "/";
      const root = thread(page);
      const bodies = root.getByTestId("comment-content");
      const rows = root.getByTestId("animated-comment");
      const parent = rows.filter({ hasText: opener });
      const row = parent.getByTestId("animated-comment");
      const body = row.getByTestId("comment-content");
      const marks = root.locator("mark");
      const scroll = () => page.evaluate(() => window.scrollY);
      async function read(viewer: Page, text: string) {
        for (const number of [1, 2]) {
          const data = await json(
            await viewer.request.get(path, { params: { order, page: number, limit: 20 } }),
            200,
            "Read discussion page " + number,
          );
          expect(data.meta.pagination).toMatchObject({
            page: number,
            total: 24,
            pages: 2,
            next: number === 1 ? 2 : null,
          });
          expect(data.comments).toMatchObject(
            ids.slice((number - 1) * 20, number * 20).map((id) => ({
              id,
              parent_id: null,
              status: "published",
              replies:
                id === question
                  ? [
                      {
                        id: answer,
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
      async function capture(step: string) {
        expect(page.url()).toBe(address);
        if (!changed)
          await page.screenshot({
            path: `test-results/paged-answer/${target}-${step}-${page.viewportSize()!.width}.png`,
          });
      }
      async function observe(step: string, text: string, marked: boolean) {
        const expected = [...questions];
        expected.splice(questions.indexOf(opener) + 1, 0, text);
        const visible = await bodies.allInnerTexts();
        if (changed && step === "open")
          visible.unshift(visible.splice(questions.indexOf(opener), 1)[0]!);
        expect(visible, "Keep the linked thread in Best order across pages").toEqual(expected);
        expect(await parent.getByTestId("comment-content").allInnerTexts()).toEqual([opener, text]);
        expect(await root.getByTestId("count").innerText()).toBe("25 comments");
        expect(await root.getByTestId("pagination-component").isVisible()).toBe(false);
        expect(await root.getByText("The linked comment is no longer available.").count()).toBe(0);
        expect(await root.getByText("(edited)", { exact: true }).count()).toBe(
          text === reply ? 0 : 1,
        );
        expect(await marks.allInnerTexts()).toEqual(marked ? [text] : []);
        await checkLanding(page, body);
        await capture(step);
      }
      await read(page, reply);
      await page.goto("about:blank");
      expect((await page.goto(address))?.status()).toBe(200);
      await marks.first().waitFor({ timeout: 8000 });
      await observe("open", reply, true);
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      await observe("faded", reply, false);
      const position = await scroll();
      await row.getByTestId("more-button").getByRole("button").first().click();
      await row.getByRole("button", { name: "Edit", exact: true }).click();
      const field = row.getByTestId("form").getByTestId("editor");
      await expect
        .poll(() =>
          field.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent)),
        )
        .toBe(reply);
      await field.fill(revision);
      expect(await scroll()).toBe(position);
      await capture("editing");
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.request().method() === "PUT" &&
            new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments + answer + "/",
        ),
        row.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      expect((await json(response, 200, "Save the answer")).comments).toMatchObject([
        {
          id: answer,
          parent_id: question,
          html: "<p>" + revision + "</p>",
          edited_at: expect.any(String),
        },
      ]);
      await body.getByText(revision, { exact: true }).waitFor();
      await root.getByText("Loading comments…", { exact: true }).waitFor({ state: "hidden" });
      await observe("saved", revision, false);
      expect(await scroll()).toBe(position);
      expect((await page.reload())?.status()).toBe(200);
      await marks.first().waitFor({ timeout: 8000 });
      await observe("reload", revision, true);
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      await observe("reloaded-faded", revision, false);
      for (const viewer of [author, page]) await read(viewer, revision);
    });
  },
);

// The Worker renders page one before it requests the linked thread. A second
// navigation can reach the same answer while that page request is still pending.
test.runIf(worker && !changed)(
  "Following the link again shares the pending page read",
  async () => {
    await withReplyReaders(2832, async (staff, _author, page, authorId) => {
      const { post, answer } = await seed(staff, page, authorId);
      const article = new URL("/" + post.slug + "/", page.url()).href;
      const address = article + "#ghost-comments-" + answer;
      const secondPage = (url: URL) =>
        url.pathname === membersComments + "post/" + post.id + "/" &&
        url.searchParams.get("page") === "2";
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      let reads = 0;
      await page.route(secondPage, async (route) => {
        reads++;
        await pending;
        await route.continue();
      });
      try {
        const requested = page.waitForRequest((req) => secondPage(new URL(req.url())));
        await page.goto(address);
        await requested;
        await page.goto(article + "#ghost-comments");
        const lookup = page.waitForResponse(
          (res) => new URL(res.url()).pathname === membersComments + answer + "/",
        );
        expect(await page.goto(address)).toBeNull();
        await (await lookup).finished();
      } finally {
        release();
      }
      const root = thread(page);
      await root.getByTestId("comment-content").getByText(reply, { exact: true }).waitFor();
      await expect.poll(() => root.locator("mark").allInnerTexts()).toEqual([reply]);
      await checkLanding(page, root.getByTestId("comment-content").filter({ hasText: reply }));
      expect(page.url()).toBe(address);
      expect(reads).toBe(1);
      await page.unroute(secondPage);
    });
  },
);
