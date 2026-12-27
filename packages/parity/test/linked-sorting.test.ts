import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { loadLocalComments, membersComments, opener, reply, thread } from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { worker } from "../member-helpers";
import { seedDiscussion } from "../paged-discussion";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const orders = {
  Best: "count__net_score desc, created_at desc",
  Newest: "created_at desc",
  Oldest: "created_at asc",
};

test.each(["Newest", "Oldest"] as const)(
  "Sorting a linked discussion by %s starts on page one without jumping back to the linked text",
  { timeout: 180_000 },
  async (order) => {
    await withReplyReaders(2836, async (staff, author, reader, authorId, openViewer) => {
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
      const query = (label: keyof typeof orders, page: number) => ({
        order: orders[label],
        page: String(page),
        limit: "20",
      });

      async function compare(
        page: Page,
        viewer: "guest" | "questioner",
        link: "question" | "answer",
      ) {
        const address = article + "#ghost-comments-" + (link === "question" ? question : answer);
        const text = link === "question" ? opener : reply;
        const root = thread(page);
        const bodies = root.getByTestId("comment-content");
        const row = root.getByTestId("animated-comment").filter({ hasText: opener });
        const marks = root.locator("mark");
        const more = root.getByTestId("pagination-component");
        const sort = root.getByTestId("comments-sorting-form");
        const trigger = sort.getByRole("button");
        const width = page.viewportSize()!.width;
        const reads: Record<string, string>[] = [];
        const other: string[] = [];
        function record(request: Request) {
          const url = new URL(request.url());
          if (!url.pathname.startsWith(membersComments)) return;
          if (request.method() === "GET" && url.pathname.replace(/\/?$/, "/") === path)
            reads.push(Object.fromEntries(url.searchParams));
          else other.push(request.method());
        }
        async function capture(step: string) {
          if (changed) return;
          // Newly mounted rows can still be fading in after the list is opaque.
          await expect
            .poll(
              () =>
                root
                  .getByTestId("animated-comment")
                  .evaluateAll((rows) => rows.every((el) => getComputedStyle(el).opacity === "1")),
              { timeout: 5000, message: "The comment rows have finished fading in" },
            )
            .toBe(true);
          await page.screenshot({
            path: `test-results/linked-sorting/${target}-${viewer}-${link}-${order}-${step}-${width}.png`,
          });
        }
        async function checkList(label: keyof typeof orders) {
          const sorted = label === "Oldest" ? [...questions].reverse() : questions;
          const visible = sorted.slice(0, label === "Best" ? 40 : 20);
          expect(await bodies.allInnerTexts()).toEqual(
            visible.flatMap((body) => (body === opener ? [opener, reply] : [body])),
          );
          expect(await row.getByTestId("comment-content").allInnerTexts()).toEqual(
            visible.includes(opener) ? [opener, reply] : [],
          );
          expect(await root.getByTestId("count").innerText()).toBe("42 comments");
          expect(await root.getByTestId("main-form").count()).toBe(viewer === "guest" ? 0 : 1);
          expect(await trigger.innerText()).toBe(label);
          expect(await more.isVisible()).toBe(true);
          expect(await more.isEnabled()).toBe(true);
          expect(await more.innerText()).toBe(
            label === "Best" ? "Load more (1)" : "Load more (21)",
          );
          expect(await root.getByText("The linked comment is no longer available.").count()).toBe(
            0,
          );
          expect(page.url()).toBe(address);
        }
        async function landing(reload: boolean) {
          reads.length = 0;
          const response = reload
            ? await page.reload({ timeout: 30_000 })
            : await page.goto(address, { timeout: 30_000 });
          expect(response?.status()).toBe(200);
          await marks.first().waitFor({ timeout: 8000 });
          await checkLanding(page, bodies.filter({ hasText: text }));
          await checkList("Best");
          expect(await marks.allInnerTexts()).toEqual([text]);
          expect(reads).toEqual([query("Best", 1), query("Best", 2)]);
        }

        await page.goto("about:blank");
        page.on("request", record);
        await landing(false);
        await marks.first().waitFor({ state: "hidden", timeout: 5000 });
        // Bring the menu into view in the outer page, including Ghost's frame offset.
        const box = (await trigger.boundingBox())!;
        await page.evaluate((dy) => window.scrollBy(0, dy), box.y - 260);
        await trigger.click();
        const choice = sort.getByRole("menuitem", { name: order, exact: true });
        await choice.hover();
        const before = await page.evaluate(() => window.scrollY);
        expect(Math.abs((await trigger.boundingBox())!.y - 260)).toBeLessThan(1);
        reads.length = 0;
        other.length = 0;
        const [result] = await Promise.all([
          page.waitForResponse((res) => new URL(res.url()).pathname.replace(/\/?$/, "/") === path, {
            timeout: 30_000,
          }),
          choice.click(),
        ]);
        expect(result.status()).toBe(200);
        await expect.poll(() => more.innerText()).toBe("Load more (21)");
        await expect
          .poll(() =>
            root.getByTestId("comment-elements").evaluate((el) => getComputedStyle(el).opacity),
          )
          .toBe("1");
        // A new mark could fade while the rows settle for the screenshot.
        expect(await marks.count()).toBe(0);
        await capture("sorted");
        expect(
          changed ? [...reads, query(order, 2)] : reads,
          "Sorting requests only the first page",
        ).toEqual([query(order, 1)]);
        expect(other, "No second lookup, count request or write on sort").toEqual([]);
        await checkList(order);
        expect(await marks.count()).toBe(0);
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
        await landing(true);
        await capture("reload");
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
