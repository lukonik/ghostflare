import type { Page } from "playwright";
import { expect, test } from "vitest";
import { loadLocalComments, membersComments, opener, reply, thread } from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { worker } from "../member-helpers";
import { seedDiscussion } from "../paged-discussion";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

test(
  "A question link loads through its page and leaves the final page available",
  { timeout: 150_000 },
  async () => {
    await withReplyReaders(2834, async (staff, author, reader, authorId, openViewer) => {
      const { post, questions, question, answer, read } = await seedDiscussion(
        staff,
        reader,
        authorId,
        41,
      );
      const guest = await openViewer();
      await loadLocalComments(guest, process.env.PARITY_COMMENTS_BUNDLE);
      await guest.setViewportSize(author.viewportSize()!);
      const expected = [...questions];
      expected.splice(questions.indexOf(opener) + 1, 0, reply);
      const article = new URL("/" + post.slug + "/", reader.url()).href;

      async function follow(
        page: Page,
        viewer: "guest" | "questioner",
        link: "question" | "answer",
      ) {
        const address = article + "#ghost-comments-" + (link === "question" ? question : answer);
        const text = link === "question" ? opener : reply;
        const root = thread(page);
        const bodies = root.getByTestId("comment-content");
        const destination = bodies.filter({ hasText: text });
        const row = root.getByTestId("animated-comment").filter({ hasText: opener });
        const marks = root.locator("mark");
        const more = root.getByTestId("pagination-component");
        const width = page.viewportSize()!.width;
        async function capture(step: string) {
          expect(page.url()).toBe(address);
          if (!changed)
            await page.screenshot({
              path: `test-results/paged-question/${target}-${viewer}-${link}-${step}-${width}.png`,
            });
        }
        // Start a fresh article visit for each link, not a same-document hash change.
        await page.goto("about:blank");
        for (const step of ["entry", "reload"]) {
          const result = step === "entry" ? await page.goto(address) : await page.reload();
          expect(result?.status()).toBe(200);
          await marks.first().waitFor({ timeout: 8000 });
          const observed = await bodies.allInnerTexts();
          if (changed) observed.unshift(observed.splice(questions.indexOf(opener), 1)[0]!);
          expect(observed, "Keep the linked question in Best order").toEqual(expected.slice(0, -1));
          expect(await row.getByTestId("comment-content").allInnerTexts()).toEqual([opener, reply]);
          expect(await root.getByTestId("count").innerText()).toBe("42 comments");
          expect(await root.getByText("The linked comment is no longer available.").count()).toBe(
            0,
          );
          expect(await marks.allInnerTexts()).toEqual([text]);
          expect(await root.getByTestId("main-form").count()).toBe(viewer === "guest" ? 0 : 1);
          expect(await more.isVisible()).toBe(true);
          expect(await more.isEnabled()).toBe(true);
          expect(await more.innerText()).toBe("Load more (1)");
          await checkLanding(page, destination);
          await capture(step);
        }
        await marks.first().waitFor({ state: "hidden", timeout: 5000 });
        await checkLanding(page, destination);
        await more.scrollIntoViewIfNeeded();
        await capture("more");
        const [last] = await Promise.all([
          page.waitForResponse((res) => {
            const url = new URL(res.url());
            return (
              url.pathname.replace(/\/?$/, "/") === membersComments + "post/" + post.id + "/" &&
              url.searchParams.get("page") === "3"
            );
          }),
          more.click(),
        ]);
        expect(last.status()).toBe(200);
        await more.waitFor({ state: "hidden" });
        expect(await bodies.allInnerTexts()).toEqual(expected);
        expect(await row.getByTestId("comment-content").allInnerTexts()).toEqual([opener, reply]);
        expect(await root.getByTestId("count").innerText()).toBe("42 comments");
        const finalRow = root.getByTestId("animated-comment").last();
        await expect.poll(() => finalRow.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
        expect(await marks.count()).toBe(0);
        const lastBox = await bodies.last().boundingBox();
        expect(lastBox!.y).toBeGreaterThan(0);
        expect(lastBox!.y + lastBox!.height).toBeLessThan(page.viewportSize()!.height);
        await capture("last");
      }

      for (const [viewer, page] of [
        ["guest", guest],
        ["questioner", author],
      ] as const) {
        await read(page);
        await follow(page, viewer, "question");
        await follow(page, viewer, "answer");
      }
    });
  },
);
