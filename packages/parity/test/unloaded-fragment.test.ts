import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { loadLocalComments, membersComments, opener, reply, thread } from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { worker } from "../member-helpers";
import { seedDiscussion } from "../paged-discussion";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const orders = { Best: "count__net_score desc, created_at desc", Newest: "created_at desc" };

test.each(["fragment", "pending", "sorted"] as const)(
  "Loading the next discussion page follows only a new destination (%s)",
  { timeout: 180_000 },
  async (visit) => {
    await withReplyReaders(2838, async (staff, author, reader, authorId, openViewer) => {
      const { post, questions, question, answer, read } = await seedDiscussion(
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
      const order = visit === "sorted" ? "Newest" : "Best";
      const browse = (label: keyof typeof orders, page: number) => ({
        path,
        params: { order: orders[label], page: String(page), limit: "20" },
      });

      async function compare(
        page: Page,
        viewer: "guest" | "questioner",
        link: "question" | "answer",
      ) {
        const id = link === "question" ? question : answer;
        const address = article + "#ghost-comments-" + id;
        const text = link === "question" ? opener : reply;
        const root = thread(page);
        const rows = root.getByTestId("animated-comment");
        const bodies = root.getByTestId("comment-content");
        const marks = root.locator("mark");
        const more = root.getByTestId("pagination-component");
        const sort = root.getByTestId("comments-sorting-form");
        const trigger = sort.getByRole("button");
        const scroll = () => page.evaluate(() => window.scrollY);
        const requests: Request[] = [];
        function record(req: Request) {
          if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
        }
        async function checkReads(expected: ReturnType<typeof browse>[], initial = false) {
          const reads = [];
          for (const req of requests.splice(0)) {
            const url = new URL(req.url());
            expect(req.method()).toBe("GET");
            expect((await req.response())?.status()).toBe(200);
            const params = Object.fromEntries(url.searchParams);
            expect(url.searchParams.size, "No repeated discussion parameters").toBe(
              Object.keys(params).length,
            );
            reads.push({
              path: url.pathname.replace(/\/?$/, "/"),
              params,
            });
          }
          // The count and first page can start in either order.
          if (initial) {
            const count = { path: membersComments + "counts/", params: { ids: post.id } };
            expect(reads.slice(0, 2)).toContainEqual(count);
            reads.splice(
              reads.findIndex((item) => item.path === count.path),
              1,
            );
            if (expected.length === 2) {
              expect(reads[1]).toEqual({
                path: membersComments + id + "/",
                params: {},
              });
              reads.splice(1, 1);
            }
          }
          expect(reads).toEqual(expected);
        }
        async function checkList(label: keyof typeof orders, size: 20 | 40, url: string) {
          await expect
            .poll(() => more.innerText(), { timeout: 5000 })
            .toBe("Load more (" + (41 - size) + ")");
          expect(await more.isEnabled()).toBe(true);
          expect(await more.isVisible()).toBe(true);
          expect(await trigger.innerText()).toBe(label);
          expect(await root.getByTestId("count").innerText()).toBe("42 comments");
          expect(await root.getByTestId("main-form").count()).toBe(viewer === "guest" ? 0 : 1);
          expect(await root.getByText("The linked comment is no longer available.").count()).toBe(
            0,
          );
          expect(await bodies.allInnerTexts()).toEqual(
            questions
              .slice(0, size)
              .flatMap((body) => (body === opener ? [opener, reply] : [body])),
          );
          expect(
            await rows.filter({ hasText: opener }).getByTestId("comment-content").allInnerTexts(),
          ).toEqual(size === 40 ? [opener, reply] : []);
          expect(page.url()).toBe(url);
        }
        async function capture(step: string, marked: boolean) {
          const expected = marked ? [text] : [];
          expect(await marks.allInnerTexts()).toEqual(expected);
          await expect
            .poll(
              () =>
                rows.evaluateAll((items) =>
                  items.every((el) => getComputedStyle(el).opacity === "1"),
                ),
              { timeout: 5000 },
            )
            .toBe(true);
          if (!changed)
            await page.screenshot({
              path: `test-results/unloaded-fragment/${target}-${viewer}-${link}-${step}-${page.viewportSize()!.width}.png`,
            });
          expect(await marks.allInnerTexts()).toEqual(expected);
        }
        async function land() {
          await marks.first().waitFor({ timeout: 8000 });
          await checkLanding(page, bodies.filter({ hasText: text }));
          await checkList("Best", 40, address);
        }

        await page.goto("about:blank");
        page.on("request", record);
        if (visit !== "sorted") {
          expect((await page.goto(article, { timeout: 30000 }))?.status()).toBe(200);
          // Ghost waits until the reader reaches the discussion before fetching it.
          await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView());
          await checkList("Best", 20, article);
          await checkReads([browse("Best", 1)], true);
        } else {
          expect((await page.goto(address, { timeout: 30000 }))?.status()).toBe(200);
          await land();
          await checkReads([browse("Best", 1), browse("Best", 2)], true);
          await marks.first().waitFor({ state: "hidden", timeout: 5000 });
          await trigger.click();
          await sort.getByRole("menuitem", { name: "Newest", exact: true }).click();
          await checkList("Newest", 20, address);
          await checkReads([browse("Newest", 1)]);
        }

        // Place the button in view so the click itself cannot move the page.
        await page.evaluate((dy) => window.scrollBy(0, dy), (await more.boundingBox())!.y - 300);
        const before = await scroll();
        expect(Math.abs((await more.boundingBox())!.y - 300)).toBeLessThan(1);
        async function changeFragment() {
          await page.evaluate(
            (fragment) =>
              new Promise<void>((resolve) => {
                window.addEventListener(
                  "hashchange",
                  () => requestAnimationFrame(() => resolve()),
                  { once: true },
                );
                location.hash = fragment;
              }),
            new URL(address).hash,
          );
        }
        if (visit === "pending") {
          // Hold the actual second page until the browser has handled the new fragment.
          const second = (url: URL) =>
            url.pathname.replace(/\/?$/, "/") === path && url.searchParams.get("page") === "2";
          let release!: () => void;
          const gate = new Promise<void>((resolve) => {
            release = resolve;
          });
          await page.route(
            second,
            async (route) => {
              const response = await route.fetch();
              await gate;
              await route.fulfill({ response });
            },
            { times: 1 },
          );
          try {
            await Promise.all([
              page.waitForRequest((req) => second(new URL(req.url()))),
              more.click(),
            ]);
            await changeFragment();
            await capture("pending", false);
            const paths = requests.map((req) => new URL(req.url()).pathname.replace(/\/?$/, "/"));
            expect(
              {
                paths: changed ? [...paths, membersComments + id + "/"] : paths,
                loading: await root.getByText("Loading comments…", { exact: true }).count(),
                enabled: await more.isEnabled(),
                movement: (await scroll()) - before,
              },
              "Changing the fragment during Load more needs only the pending page",
            ).toEqual({ paths: [path], loading: 0, enabled: true, movement: 0 });
            await checkList("Best", 20, address);
            expect(Math.abs((await more.boundingBox())!.y - 300)).toBeLessThan(1);
            expect(
              await more.evaluate((button) => ({
                hovered: button.matches(":hover"),
                decoration: getComputedStyle(button).textDecorationLine,
              })),
              "The hovered Load more label stays plain while waiting",
            ).toEqual({ hovered: true, decoration: "none" });
          } finally {
            release();
          }
        } else if (visit === "fragment") {
          await changeFragment();
          await capture("fragment", false);
          expect(requests.length, "A fragment change waits for Load more").toBe(0);
          await checkList("Best", 20, address);
          expect(await scroll()).toBe(before);
        }
        if (visit !== "pending") await more.click();
        if (visit !== "sorted") await land();
        else await checkList("Newest", 40, address);
        await capture(visit + "-loaded", visit !== "sorted");
        await checkReads([browse(order, 2)]);
        const marked = await marks.allInnerTexts();
        expect(
          changed ? (marked.length ? [] : [text]) : marked,
          "Only a new link highlights on Load more",
        ).toEqual(visit !== "sorted" ? [text] : []);
        if (visit === "sorted") expect(await scroll()).toBe(before);
        else {
          expect((await page.reload({ timeout: 30000 }))?.status()).toBe(200);
          await land();
          await capture(visit === "pending" ? "pending-reload" : "reload", true);
          await checkReads([browse("Best", 1), browse("Best", 2)], true);
        }
        page.off("request", record);
      }

      for (const [viewer, page] of [
        ["guest", guest],
        ["questioner", author],
      ] as const) {
        await read(page);
        for (const link of ["question", "answer"] as const) await compare(page, viewer, link);
      }
    });
  },
);
