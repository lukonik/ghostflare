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

test.each(["single", "repeated", "reversed"] as const)(
  "Load more while page two is pending (%s)",
  { timeout: 180_000 },
  async (visit) => {
    await withReplyReaders(2854, async (staff, author, reader, authorId, openViewer) => {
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
      const clicks = visit === "single" ? 1 : 2;

      async function compare(page: Page, viewer: "guest" | "questioner") {
        const root = thread(page);
        const rows = root.getByTestId("animated-comment");
        const bodies = root.getByTestId("comment-content");
        const more = root.getByTestId("pagination-component");
        const scroll = () => page.evaluate(() => window.scrollY);
        const requests: Request[] = [];
        function record(req: Request) {
          if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
        }
        async function capture(step: string) {
          if (!changed)
            await page.screenshot({
              path: `test-results/repeated-pagination/${target}-${viewer}-${visit}-${step}-${page.viewportSize()!.width}.png`,
            });
        }
        async function checkList(size: 20 | 40 | 41) {
          const expected = questions.slice(0, size);
          const order = ids.slice(0, size);
          if (size > 20) {
            expected.splice(expected.indexOf(opener) + 1, 0, reply);
            order.splice(order.indexOf(question) + 1, 0, answer);
          }
          await expect.poll(() => bodies.allInnerTexts(), { timeout: 5000 }).toEqual(expected);
          await expect
            .poll(
              () =>
                rows.evaluateAll((items) =>
                  items.every((el) => getComputedStyle(el).opacity === "1"),
                ),
              { timeout: 5000 },
            )
            .toBe(true);
          const links = root.locator('a[title][href^="#ghost-comments-"]');
          expect(
            await links.evaluateAll((items) => items.map((el) => el.getAttribute("href"))),
          ).toEqual(order.map((id) => "#ghost-comments-" + id));
          expect(
            await rows.filter({ hasText: opener }).getByTestId("comment-content").allInnerTexts(),
          ).toEqual(size === 20 ? [] : [opener, reply]);
          expect(
            await root.getByTestId("comments-sorting-form").getByRole("button").innerText(),
          ).toBe("Best");
          expect(await root.getByTestId("main-form").count()).toBe(viewer === "guest" ? 0 : 1);
          expect(await root.getByTestId("count").innerText()).toBe("42 comments");
          expect(await root.locator("mark").count()).toBe(0);
          expect(await root.getByText("Loading comments…", { exact: true }).count()).toBe(0);
          expect(page.url()).toBe(article);
          expect(await more.isVisible()).toBe(size < 41);
          if (size < 41) {
            expect(await more.innerText()).toBe("Load more (" + (41 - size) + ")");
            expect(await more.isEnabled()).toBe(true);
          }
        }
        async function checkRead(req: Request, number: 2 | 3) {
          const url = new URL(req.url());
          expect(req.method()).toBe("GET");
          expect(url.pathname.replace(/\/?$/, "/")).toBe(path);
          expect(url.searchParams.size).toBe(3);
          expect(Object.fromEntries(url.searchParams)).toEqual({
            page: String(number),
            limit: "20",
            order: "count__net_score desc, created_at desc",
          });
          const response = await req.response();
          assert(response);
          const data = await json(response, 200, "Read page " + number);
          expect(data.meta.pagination).toMatchObject({
            page: number,
            total: 41,
            pages: 3,
            next: number === 2 ? 3 : null,
          });
          const offset = (number - 1) * 20;
          expect(data.comments).toMatchObject(
            ids.slice(offset, offset + 20).map((id, index) => ({
              id,
              html: "<p>" + questions[offset + index] + "</p>",
              parent_id: null,
              replies:
                id === question
                  ? [{ id: answer, parent_id: question, html: "<p>" + reply + "</p>" }]
                  : [],
            })),
          );
        }
        async function placeButton() {
          await page.evaluate((dy) => window.scrollBy(0, dy), (await more.boundingBox())!.y - 300);
          expect(Math.abs((await more.boundingBox())!.y - 300)).toBeLessThan(1);
          const before = await scroll();
          const index = (await bodies.count()) - 1;
          const top = (await bodies.nth(index).boundingBox())!.y;
          return async () => {
            expect(await scroll()).toBe(before);
            expect((await bodies.nth(index).boundingBox())!.y).toBe(top);
            const added = (await bodies.nth(index + 1).boundingBox())!;
            expect(added.y).toBeGreaterThan(top);
            expect(added.y + added.height).toBeLessThan(page.viewportSize()!.height);
          };
        }

        await page.goto("about:blank");
        page.on("request", record);
        expect((await page.goto(article))?.status()).toBe(200);
        await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView());
        await checkList(20);
        await checkDiscussionReads(requests, post.id);
        const checkSecond = await placeButton();
        const pendingScroll = await scroll();

        // Hold each real response separately so either click can finish first.
        const second = (url: URL) =>
          url.pathname.replace(/\/?$/, "/") === path && url.searchParams.get("page") === "2";
        const release: (() => void)[] = [];
        const deliveries: Promise<void>[] = [];
        await page.route(second, (route) => {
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
        try {
          for (let i = 1; i <= clicks; i++) {
            await more.click();
            await expect
              .poll(() => release.length, {
                timeout: 5000,
                message: "Each click starts a page-two read before the previous one finishes",
              })
              .toBe(i);
            await checkList(20);
            expect(await scroll()).toBe(pendingScroll);
            expect(Math.abs((await more.boundingBox())!.y - 300)).toBeLessThan(1);
            expect(requests).toHaveLength(i);
          }
          await capture("pending");
          const observed = requests.map((req) => new URL(req.url()).searchParams.get("page"));
          expect(
            changed ? [...observed, "2"] : observed,
            "One pending page-two read per click",
          ).toEqual(Array<string>(clicks).fill("2"));
          const indices = visit === "reversed" ? [1, 0] : release.map((_, i) => i);
          for (const i of indices) {
            release[i]!();
            await checkRead(requests[i]!, 2);
            await checkList(40);
            await checkSecond();
          }
        } finally {
          for (const finish of release) finish();
          await Promise.all(deliveries);
          await page.unroute(second);
        }
        await capture("loaded");
        expect(requests).toHaveLength(clicks);
        const checkLast = await placeButton();
        await capture("more");
        await more.click();
        await checkList(41);
        await checkLast();
        await capture("last");
        expect(requests).toHaveLength(clicks + 1);
        await checkRead(requests[clicks]!, 3);
        page.off("request", record);
        await read(page);
      }

      await compare(guest, "guest");
      await compare(author, "questioner");
    });
  },
);
