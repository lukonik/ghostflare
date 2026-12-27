import type { Request } from "playwright";
import { assert, expect, test } from "vitest";
import { authorName, json, membersComments, opener, reply, thread } from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { worker } from "../member-helpers";
import { seedDiscussion } from "../paged-discussion";
import { withReplyReaders } from "../reply-comparison";
import { checkDiscussionReads, html, message, submitQuestion } from "../submit-question";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

test.each(["plain", "question", "answer"] as const)(
  "Load more after a new question shows each thread once (%s)",
  { timeout: 180_000 },
  async (visit) => {
    await withReplyReaders(2848, async (staff, page, reader, authorId) => {
      const { post, questions, ids, question, answer, read } = await seedDiscussion(
        staff,
        reader,
        authorId,
        41,
      );
      await read(page);
      const linked = visit !== "plain";
      const id = visit === "question" ? question : answer;
      const text = visit === "question" ? opener : reply;
      const address =
        new URL("/" + post.slug + "/", reader.url()).href + (linked ? "#ghost-comments-" + id : "");
      const width = page.viewportSize()!.width;
      const root = thread(page);
      const bodies = root.getByTestId("comment-content");
      const marks = root.locator("mark");
      const more = root.getByTestId("pagination-component");
      const scroll = () => page.evaluate(() => window.scrollY);
      const requests: Request[] = [];
      function record(req: Request) {
        if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
      }
      async function capture(step: string) {
        if (!changed)
          await page.screenshot({
            path: `test-results/submission-pagination/${target}-${visit}-${step}-${width}.png`,
          });
      }

      async function settledRows() {
        await expect
          .poll(
            () =>
              root
                .getByTestId("animated-comment")
                .evaluateAll((rows) => rows.every((row) => getComputedStyle(row).opacity === "1")),
            { timeout: 5000 },
          )
          .toBe(true);
      }
      async function checkList(
        originals: number,
        highlighted: string[],
        saved?: string,
        repeat?: string,
      ) {
        const visible = questions.slice(0, originals);
        const order = ids.slice(0, originals);
        if (saved) {
          visible.unshift(message);
          order.unshift(saved);
        }
        if (order.includes(question)) {
          order.splice(order.indexOf(question) + 1, 0, answer);
          visible.splice(visible.indexOf(opener) + 1, 0, reply);
        }
        await expect.poll(() => bodies.allInnerTexts(), { timeout: 5000 }).toEqual(visible);
        const links = root.locator('a[title][href^="#ghost-comments-"]');
        const observed = await links.evaluateAll((items) =>
          items.map((item) => item.getAttribute("href")),
        );
        // Duplicate the repeated timestamp link only in the disposable observation.
        if (changed && repeat) observed.push("#ghost-comments-" + repeat);
        expect(
          observed,
          "Each question and answer has exactly one timestamp link in order",
        ).toEqual(order.map((value) => "#ghost-comments-" + value));
        expect(
          await root
            .getByTestId("animated-comment")
            .filter({ hasText: opener })
            .getByTestId("comment-content")
            .allInnerTexts(),
        ).toEqual(order.includes(question) ? [opener, reply] : []);
        expect(await root.getByTestId("count").innerText()).toBe(
          saved ? "43 comments" : "42 comments",
        );
        expect(
          await root.getByTestId("comments-sorting-form").getByRole("button").innerText(),
        ).toBe("Best");
        expect(await more.isVisible()).toBe(originals < 41);
        if (originals < 41) {
          expect(await more.isEnabled()).toBe(true);
          expect(await more.innerText()).toBe("Load more (" + (41 - originals) + ")");
        }
        expect(page.url()).toBe(address);
        expect(await root.getByText("The linked comment is no longer available.").count()).toBe(0);
        expect(await marks.allInnerTexts()).toEqual(highlighted);
      }

      async function open(saved?: string) {
        const response = saved ? await page.reload() : await page.goto(address);
        expect(response?.status()).toBe(200);
        if (linked) {
          await marks.first().waitFor({ timeout: 8000 });
          await checkLanding(page, bodies.filter({ hasText: text }));
        } else if (!saved) {
          await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView());
        }
        await checkList((linked ? 40 : 20) - Number(!!saved), linked ? [text] : [], saved);
        await checkDiscussionReads(
          requests,
          post.id,
          linked ? { id, secondPage: true } : undefined,
        );
        if (saved) {
          await settledRows();
          if (!linked) {
            // A reload from the end of the list restores the start of the
            // discussion. Seeing just the new question can hide the composer.
            let previous: number | undefined;
            await expect
              .poll(
                async () => {
                  const first = (await bodies.first().boundingBox())!;
                  const settled = first.y === previous;
                  previous = first.y;
                  return (
                    settled && first.y >= 0 && first.y + first.height <= page.viewportSize()!.height
                  );
                },
                { message: "The saved question settles in view" },
              )
              .toBe(true);
            for (const item of [
              root.locator("h2"),
              root.getByTestId("count"),
              root.getByTestId("main-form"),
            ]) {
              const box = (await item.boundingBox())!;
              expect(
                box.y,
                "The discussion heading, count and composer remain visible on reload",
              ).toBeGreaterThanOrEqual(0);
              expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
            }
          }
          await capture("reload");
          expect(await marks.allInnerTexts()).toEqual(linked ? [text] : []);
          expect(requests).toHaveLength(0);
        }
      }

      await page.goto("about:blank");
      page.on("request", record);
      await open();
      const saved = await submitQuestion(page, post.id, { id: authorId, name: authorName });
      await checkList(linked ? 40 : 20, linked ? [] : [message], saved.id);
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      expect(requests).toHaveLength(1);
      assert(requests.shift() === saved.request);

      for (const number of linked ? [3] : [2, 3]) {
        await page.evaluate((dy) => window.scrollBy(0, dy), (await more.boundingBox())!.y - 400);
        expect(Math.abs((await more.boundingBox())!.y - 400)).toBeLessThan(1);
        const before = await scroll();
        const index = (await bodies.count()) - 1;
        const boundary = bodies.nth(index);
        const top = (await boundary.boundingBox())!.y;
        await capture("before-" + number);
        const path = membersComments + "post/" + post.id + "/";
        const [response] = await Promise.all([
          page.waitForResponse((res) => new URL(res.url()).pathname.replace(/\/?$/, "/") === path, {
            timeout: 8000,
          }),
          more.click(),
        ]);
        const data = await json(response, 200, "Load discussion page " + number);
        expect(response.request().method()).toBe("GET");
        const params = new URL(response.url()).searchParams;
        expect(params.size).toBe(3);
        expect(Object.fromEntries(params)).toEqual({
          page: String(number),
          limit: "20",
          order: "count__net_score desc, created_at desc",
        });
        expect(data.meta.pagination).toMatchObject({
          page: number,
          total: 42,
          pages: 3,
          next: number === 2 ? 3 : null,
        });
        const returned: string[] = data.comments.map((item: { id: string }) => item.id);
        expect(returned).toEqual(number === 2 ? ids.slice(19, 39) : ids.slice(39));
        // On the plain article Q20 repeats on page two. Page three repeats
        // Q40 only when a direct link loaded both earlier pages before saving.
        const repeat = number === 2 || linked ? returned[0] : undefined;
        await checkList(number === 2 ? 39 : 41, [], saved.id, repeat);
        await settledRows();
        expect(await scroll()).toBe(before);
        expect((await boundary.boundingBox())!.y).toBe(top);
        const added = (await bodies.nth(index + 1).boundingBox())!;
        expect(added.y).toBeGreaterThan(top);
        expect(added.y + added.height).toBeLessThan(page.viewportSize()!.height);
        expect(await marks.count()).toBe(0);
        await capture("after-" + number);
        expect(requests).toHaveLength(1);
        assert(requests.shift() === response.request());
      }
      await read(reader, reply, { id: saved.id, html });
      await open(saved.id);

      if (worker && !linked) {
        // The Worker corrects a reload clamped to the short loading page.
        // Scrolling there deliberately during a slow read must not trigger it.
        const firstPage = (url: URL) =>
          url.pathname.replace(/\/?$/, "/") === membersComments + "post/" + post.id + "/" &&
          url.searchParams.get("page") === "1";
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(
          firstPage,
          async (route) => {
            await gate;
            await route.continue();
          },
          { times: 1 },
        );
        let chosen: number;
        try {
          const [reload] = await Promise.all([
            page.reload(),
            page.waitForRequest((req) => firstPage(new URL(req.url()))),
          ]);
          expect(reload?.status()).toBe(200);
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              ),
          );
          const restored = await scroll();
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          chosen = await scroll();
          expect(chosen).toBeGreaterThan(restored);
          expect(await bodies.count()).toBe(0);
        } finally {
          release();
        }
        await checkList(19, [], saved.id);
        await settledRows();
        expect(await scroll(), "Respect a newer scroll during the first read").toBe(chosen);
        await checkDiscussionReads(requests, post.id);
      }
      page.off("request", record);
    });
  },
);
