import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { json, membersComments, opener, reply, thread } from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { seedDiscussion } from "../paged-discussion";
import { worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";
import { checkDiscussionReads } from "../submit-question";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const revision = "The Sunday crossing leaves at seven.";

test(
  "An answer link loads the surrounding page and keeps it through an edit and reload",
  { timeout: 120_000 },
  async () => {
    await withReplyReaders(2832, async (staff, author, page, authorId) => {
      const { post, questions, question, answer, read } = await seedDiscussion(
        staff,
        page,
        authorId,
        24,
      );
      const address = new URL("/" + post.slug + "/#ghost-comments-" + answer, page.url()).href;
      const root = thread(page);
      const bodies = root.getByTestId("comment-content");
      const rows = root.getByTestId("animated-comment");
      const parent = rows.filter({ hasText: opener });
      const row = parent.getByTestId("animated-comment");
      const body = row.getByTestId("comment-content");
      const marks = root.locator("mark");
      const scroll = () => page.evaluate(() => window.scrollY);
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

// The Worker reads page one before it requests the linked thread. A second
// navigation can reach the same answer while that page request is still pending.
test.runIf(worker && !changed)(
  "Following the link again shares the pending page read",
  async () => {
    await withReplyReaders(2832, async (staff, _author, page, authorId) => {
      const { post, answer } = await seedDiscussion(staff, page, authorId, 24);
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

async function checkLoading(page: Page, address: string) {
  const section = page.locator(".gh-comments");
  const root = thread(page);
  const loading = root.getByTestId("loading");
  const width = page.viewportSize()!.width;
  // The comments frame initially reserves 400px, then fits the spinner and bottom inset.
  await expect.poll(async () => (await section.boundingBox())?.height).toBe(152);
  const bounds = (await section.boundingBox())!;
  const row = (await loading.boundingBox())!;
  const icon = (await loading.locator("svg").boundingBox())!;
  expect([row.width, row.height, row.y - bounds.y]).toEqual([width === 390 ? 341 : 720, 128, 0]);
  expect([icon.width, icon.height, icon.y - row.y]).toEqual([48, 48, 28]);
  expect(icon.x + icon.width / 2).toBeCloseTo(row.x + row.width / 2);
  expect(Math.abs(icon.x + icon.width / 2 - width / 2)).toBeLessThan(1);
  const controls = root.locator(
    "button:visible, a:visible, textarea:visible, [contenteditable=true]:visible",
  );
  expect(await controls.count()).toBe(0);
  for (const name of ["count", "main-form", "comments-sorting-form", "pagination-component"]) {
    expect(await root.getByTestId(name).isVisible()).toBe(false);
  }
  expect(await root.getByRole("heading").count()).toBe(0);
  expect(await root.getByText("Loading comments…", { exact: true }).isVisible()).toBe(false);
  // Capture the discussion below the fold without scrolling the reader to it.
  expect(await page.evaluate(() => scrollY)).toBe(0);
  if (!changed)
    await page.screenshot({
      path: `test-results/pending-answer/${target}-loading-${width}.png`,
      fullPage: true,
      clip: { x: 0, y: Math.round(bounds.y) - 100, width, height: 352 },
    });
  expect(page.url()).toBe(address);
  expect(await page.evaluate(() => scrollY)).toBe(0);
}

test.each([
  { title: "A linked answer waits for page two before showing the discussion", visits: ["direct"] },
  {
    title: "The initial answer survives a discussion fragment while its page loads",
    visits: ["quick", "moving", "stay"],
  },
])("$title", { timeout: 120_000 }, async ({ visits }) => {
  await withReplyReaders(2832, async (staff, author, page, authorId) => {
    const { post, questions, answer, read } = await seedDiscussion(staff, page, authorId, 24);
    const article = new URL("/" + post.slug + "/", page.url()).href;
    const discussion = article + "#ghost-comments";
    const address = discussion + "-" + answer;
    const secondPage = (url: URL) =>
      url.pathname.replace(/\/?$/, "/") === membersComments + "post/" + post.id + "/" &&
      url.searchParams.get("page") === "2";
    const root = thread(page);
    const bodies = root.getByTestId("comment-content");
    const body = bodies.filter({ hasText: reply });
    const marks = root.locator("mark");
    const loading = root.getByTestId("loading");
    const { width, height } = page.viewportSize()!;
    const expected = [...questions];
    expected.splice(questions.indexOf(opener) + 1, 0, reply);

    for (const visit of visits) {
      await page.goto("about:blank");
      const requests: Request[] = [];
      function record(req: Request) {
        if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
      }
      if (visit === "direct") page.on("request", record);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let reads = 0;
      await page.route(secondPage, async (route) => {
        reads++;
        await gate;
        await route.continue();
      });
      try {
        const requested = page.waitForRequest((req) => secondPage(new URL(req.url())));
        expect((await page.goto(address))?.status()).toBe(200);
        await requested;
        const visible = bodies.filter({ visible: true });
        const count = await visible.count();
        expect
          .soft(
            changed && visit === "direct" ? count + 20 : count,
            `Hide page one while the answer loads (${width}px)`,
          )
          .toBe(0);
        await loading.waitFor({ timeout: 5000 });
        expect(await marks.count()).toBe(0);
        if (visit === "direct") await checkLoading(page, address);
        else expect(await page.goto(discussion)).toBeNull();
        if (visit === "moving") {
          // Ghost hasn't mounted its fragment listener yet. Start the same
          // movement on each site and return between two actual scroll frames.
          await page
            .locator(".gh-comments")
            .evaluate((section) => section.scrollIntoView({ behavior: "smooth", block: "start" }));
          await page.waitForFunction(() => scrollY > 50, null, { timeout: 3000 });
        }
        if (visit === "quick" || visit === "moving") {
          const lookup =
            worker &&
            page.waitForResponse(
              (res) => new URL(res.url()).pathname === membersComments + answer + "/",
            );
          expect(await page.goto(address)).toBeNull();
          if (lookup) await (await lookup).finished();
        }
        if (visit === "stay" || visit === "moving") {
          const motion = await page.locator(".gh-comments").evaluate(async (section) => {
            const before = scrollY;
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            return { before, after: scrollY, top: section.getBoundingClientRect().top };
          });
          if (visit === "moving") {
            expect(motion.after).toBeGreaterThan(motion.before);
            expect(motion.top).toBeGreaterThan(0);
          } else {
            expect.soft(motion.after, "Wait for the linked page before scrolling").toBe(0);
          }
        }
        expect(await loading.isVisible()).toBe(true);
        expect(await visible.count()).toBe(0);
        expect(await body.count()).toBe(0);
      } finally {
        release();
      }
      await body.waitFor({ timeout: 8000 });
      await marks.first().waitFor({ timeout: 5000 });
      expect(await loading.isVisible()).toBe(false);
      expect(await bodies.allInnerTexts()).toEqual(expected);
      expect(await bodies.filter({ visible: true }).count()).toBe(25);
      expect(await root.getByTestId("count").innerText()).toBe("25 comments");
      expect(await root.getByTestId("main-form").isVisible()).toBe(true);
      expect(await root.getByTestId("comments-sorting-form").getByRole("button").innerText()).toBe(
        "Best",
      );
      expect(await root.getByTestId("pagination-component").isVisible()).toBe(false);
      expect(await marks.allInnerTexts()).toEqual([reply]);
      await checkLanding(page, body);
      const url = visit === "stay" ? discussion : address;
      expect(page.url()).toBe(url);
      if (!changed)
        await page.screenshot({
          path: `test-results/pending-answer/${target}-${visit}-${width}.png`,
        });
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      await checkLanding(page, body);
      const box = (await body.boundingBox())!;
      const offset = box.y + box.height / 2 - height / 2;
      expect
        .soft(
          Math.abs(changed && visit !== "direct" ? offset + 12 : offset),
          `Keep the answer centered after the mark fades (${visit}, ${width}px)`,
        )
        .toBeLessThan(6);
      expect(page.url()).toBe(url);
      expect(reads).toBe(1);
      await page.unroute(secondPage);
      if (visit === "direct") {
        page.off("request", record);
        await checkDiscussionReads(requests, post.id, { id: answer, secondPage: true });
      }
    }
    await read(author);
  });
});
