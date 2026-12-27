import type { Page, Request } from "playwright";
import { assert, expect, test } from "vitest";
import {
  json,
  loadLocalComments,
  membersComments,
  opener,
  reply,
  thread,
} from "../comment-fixture";
import { worker } from "../member-helpers";
import { seedDiscussion } from "../paged-discussion";
import { withReplyReaders } from "../reply-comparison";
import { checkDiscussionReads } from "../submit-question";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const orders = { Best: "count__net_score desc, created_at desc", Oldest: "created_at asc" };
type Order = keyof typeof orders;

test.each(["settled", "page-first", "sort-first"] as const)(
  "Oldest after requesting the next Best page (%s)",
  { timeout: 180_000 },
  async (visit) => {
    await withReplyReaders(2856, async (staff, author, reader, authorId, openViewer) => {
      const { post, questions, ids, question, answer, read } = await seedDiscussion(
        staff,
        reader,
        authorId,
        41,
      );
      const guest = await openViewer();
      await loadLocalComments(guest, process.env.PARITY_COMMENTS_BUNDLE);
      await guest.setViewportSize(author.viewportSize()!);
      const article = new URL("/" + post.slug + "/", reader.url()).href;
      const path = membersComments + "post/" + post.id + "/";
      const best = ids.map((id, index) => ({ id, text: questions[index]! }));
      const threads = { Best: best, Oldest: [...best].reverse() };

      async function compare(page: Page, viewer: "guest" | "questioner") {
        const root = thread(page);
        const rows = root.getByTestId("animated-comment");
        const bodies = root.getByTestId("comment-content");
        const more = root.getByTestId("pagination-component");
        const sort = root.getByTestId("comments-sorting-form");
        const trigger = sort.getByRole("button");
        const scroll = () => page.evaluate(() => window.scrollY);
        // Ghost can replace sorted rows with a late Best page. Keep this open difference explicit.
        const stale = visit === "sort-first" && !worker;
        const requests: Request[] = [];
        function record(req: Request) {
          if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
        }
        async function capture(step: string) {
          if (!changed)
            await page.screenshot({
              animations: "disabled",
              path: `test-results/pending-sort/${target}-${viewer}-${visit}-${step}-${page.viewportSize()!.width}.png`,
            });
        }
        async function checkList(
          order: Order,
          size: 20 | 40 | 41,
          label: Order,
          loading = false,
          remaining = 41 - size,
        ) {
          const visible = threads[order].slice(0, size);
          const messages = visible.flatMap((item) =>
            item.id === question ? [item, { id: answer, text: reply }] : [item],
          );
          await expect
            .poll(() => bodies.allInnerTexts(), { timeout: 5000 })
            .toEqual(messages.map(({ text }) => text));
          await expect
            .poll(() =>
              root.getByTestId("comment-elements").evaluate((el) => getComputedStyle(el).opacity),
            )
            .toBe(loading ? "0.5" : "1");
          if (!loading) {
            await expect
              .poll(
                () =>
                  rows.evaluateAll((items) =>
                    items.every((el) => getComputedStyle(el).opacity === "1"),
                  ),
                { timeout: 5000 },
              )
              .toBe(true);
          }
          expect(
            await root
              .locator('a[title][href^="#ghost-comments-"]')
              .evaluateAll((items) => items.map((el) => el.getAttribute("href"))),
          ).toEqual(messages.map(({ id }) => "#ghost-comments-" + id));
          expect(
            await rows.filter({ hasText: opener }).getByTestId("comment-content").allInnerTexts(),
          ).toEqual(visible.some(({ id }) => id === question) ? [opener, reply] : []);
          expect(await trigger.innerText()).toBe(label);
          expect(await trigger.isEnabled()).toBe(true);
          expect(await sort.getByRole("menu").count()).toBe(0);
          expect(await root.getByTestId("main-form").count()).toBe(viewer === "guest" ? 0 : 1);
          expect(await root.getByTestId("count").innerText()).toBe("42 comments");
          expect(await root.locator("mark").count()).toBe(0);
          expect(await root.getByText("Loading comments…", { exact: true }).count()).toBe(0);
          expect(page.url()).toBe(article);
          expect(await more.isVisible()).toBe(remaining > 0);
          if (remaining) {
            expect(await more.innerText()).toBe("Load more (" + remaining + ")");
            expect(await more.isEnabled()).toBe(true);
          }
        }
        async function checkRead(req: Request, order: Order, number: number) {
          const url = new URL(req.url());
          expect(req.method()).toBe("GET");
          expect(url.pathname.replace(/\/?$/, "/")).toBe(path);
          expect(url.searchParams.size).toBe(3);
          expect(Object.fromEntries(url.searchParams)).toEqual({
            page: String(number),
            limit: "20",
            order: orders[order],
          });
          const response = await req.response();
          assert(response);
          const data = await json(response, 200, "Read " + order + " page " + number);
          expect(data.meta.pagination).toMatchObject({
            page: number,
            total: 41,
            pages: 3,
            next: number < 3 ? number + 1 : null,
          });
          expect(data.comments).toMatchObject(
            threads[order].slice((number - 1) * 20, number * 20).map(({ id, text }) => ({
              id,
              html: "<p>" + text + "</p>",
              parent_id: null,
              replies:
                id === question
                  ? [{ id: answer, parent_id: question, html: "<p>" + reply + "</p>" }]
                  : [],
            })),
          );
        }
        async function position(control: typeof more) {
          // Allow for the shorter footer and the disappearing button on the last page.
          const y = control === more ? 400 : 260;
          await page.evaluate((dy) => window.scrollBy(0, dy), (await control.boundingBox())!.y - y);
          expect(Math.abs((await control.boundingBox())!.y - y)).toBeLessThan(1);
          return scroll();
        }

        await page.goto("about:blank");
        page.on("request", record);
        expect((await page.goto(article))?.status()).toBe(200);
        await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView());
        await checkList("Best", 20, "Best");
        await checkDiscussionReads(requests, post.id);
        const atButton = await position(more);
        const browse = (url: URL) => url.pathname.replace(/\/?$/, "/") === path;
        const release: (() => void)[] = [];
        const deliveries: Promise<void>[] = [];
        // Keep interception installed until both responses have reached the page.
        let draining = false;
        await page.route(browse, (route) => {
          if (draining || release.length === 2) return route.continue();
          const gate = new Promise<void>((resolve) => {
            release.push(resolve);
          });
          const delivery = route.fetch().then(async (response) => {
            await gate;
            await route.fulfill({ response });
          });
          deliveries.push(delivery);
          return delivery;
        });
        async function deliver(index: 0 | 1) {
          release[index]!();
          await checkRead(requests[index]!, index ? "Oldest" : "Best", index ? 1 : 2);
        }
        try {
          await more.click();
          await expect.poll(() => release.length).toBe(1);
          await checkList("Best", 20, "Best");
          expect(await scroll()).toBe(atButton);
          if (visit === "settled") {
            await deliver(0);
            await checkList("Best", 40, "Best");
            expect(await scroll()).toBe(atButton);
          }
          const atMenu = await position(trigger);
          await trigger.click();
          await sort.getByRole("menuitem", { name: "Oldest", exact: true }).click();
          await expect
            .poll(() => release.length, {
              timeout: 5000,
              message: "Oldest starts before releasing a pending Best page",
            })
            .toBe(2);
          await checkList("Best", visit === "settled" ? 40 : 20, "Oldest", true);
          expect(await scroll()).toBe(atMenu);
          await capture("pending");
          const observed = requests.map((req) => new URL(req.url()).searchParams.get("page"));
          expect(
            changed ? [...observed, "1"] : observed,
            "One Best append and one Oldest sort",
          ).toEqual(["2", "1"]);
          if (visit === "page-first") {
            await deliver(0);
            await checkList("Best", 40, "Oldest", true);
            expect(await scroll()).toBe(atMenu);
            await capture("intermediate");
          }
          await deliver(1);
          await checkList("Oldest", 20, "Oldest");
          expect(await scroll()).toBe(atMenu);
          if (visit === "sort-first") {
            await capture("intermediate");
            await deliver(0);
            if (stale) await checkList("Best", 40, "Oldest");
            else await checkList("Oldest", 20, "Oldest");
            expect(await scroll()).toBe(atMenu);
          }
        } finally {
          draining = true;
          for (const finish of release) finish();
          await Promise.all(deliveries);
          await page.unroute(browse);
        }
        await capture("both");
        expect(requests).toHaveLength(2);
        const before = await position(more);
        await capture("more");
        await more.click();
        await expect.poll(() => requests.length).toBe(3);
        await checkRead(requests[2]!, "Oldest", stale ? 3 : 2);
        if (stale) {
          await more.waitFor({ state: "hidden", timeout: 5000 });
          await checkList("Best", 40, "Oldest", false, 0);
        } else {
          await checkList("Oldest", 40, "Oldest");
        }
        expect(await scroll()).toBe(before);
        await capture("next");
        expect(requests).toHaveLength(3);
        if (!stale) {
          const last = await position(more);
          await more.click();
          await expect.poll(() => requests.length).toBe(4);
          await checkRead(requests[3]!, "Oldest", 3);
          await checkList("Oldest", 41, "Oldest");
          expect(await scroll()).toBe(last);
          await capture("last");
          expect(requests).toHaveLength(4);
        }
        page.off("request", record);
        await read(page);
      }

      await compare(guest, "guest");
      await compare(author, "questioner");
    });
  },
);
