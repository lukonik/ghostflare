import type { Request } from "playwright";
import { assert, expect, test } from "vitest";
import { authorName, json, membersComments, opener, reply, thread } from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { worker } from "../member-helpers";
import { seedDiscussion } from "../paged-discussion";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const message = "Can I bring my bicycle?";
const html = "<p>" + message + "</p>";

test.each(["question", "answer", "plain"] as const)(
  "Adding a top-level question keeps the loaded discussion and the original address (%s)",
  { timeout: 180_000 },
  async (visit) => {
    await withReplyReaders(2840, async (staff, page, reader, authorId) => {
      const { post, questions, question, answer, read } = await seedDiscussion(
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
      const size = linked ? 40 : 20;
      const root = thread(page);
      const bodies = root.getByTestId("comment-content");
      const marks = root.locator("mark");
      const more = root.getByTestId("pagination-component");
      const form = root.getByTestId("main-form");
      const editor = form.getByTestId("editor");
      const submit = form.getByTestId("submit-form-button");
      const requests: Request[] = [];
      function record(req: Request) {
        if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
      }

      async function checkReads() {
        const reads = [];
        for (const req of requests.splice(0)) {
          const url = new URL(req.url());
          expect(req.method()).toBe("GET");
          expect((await req.response())?.status()).toBe(200);
          const params = Object.fromEntries(url.searchParams);
          expect(url.searchParams.size).toBe(Object.keys(params).length);
          reads.push({ path: url.pathname.replace(/\/?$/, "/"), params });
        }
        const browse = (number: number) => ({
          path: membersComments + "post/" + post.id + "/",
          params: {
            order: "count__net_score desc, created_at desc",
            page: String(number),
            limit: "20",
          },
        });
        const count = { path: membersComments + "counts/", params: { ids: post.id } };
        expect(reads.slice(0, 2)).toContainEqual(count);
        reads.splice(
          reads.findIndex((item) => item.path === count.path),
          1,
        );
        expect(reads).toEqual([
          browse(1),
          ...(linked ? [{ path: membersComments + id + "/", params: {} }, browse(2)] : []),
        ]);
      }

      async function checkList(step: "arrival" | "saved" | "reload") {
        const added = step !== "arrival";
        const visible = added ? [message, ...questions] : questions;
        const count = size + Number(step === "saved");
        const remaining = visible.length - count;
        await expect
          .poll(() => root.getByTestId("count").innerText(), { timeout: 5000 })
          .toBe(added ? "43 comments" : "42 comments");
        expect(
          await root.getByTestId("comments-sorting-form").getByRole("button").innerText(),
        ).toBe("Best");
        expect(await bodies.allInnerTexts()).toEqual(
          visible.slice(0, count).flatMap((body) => (body === opener ? [body, reply] : [body])),
        );
        expect(
          await root
            .getByTestId("animated-comment")
            .filter({ hasText: opener })
            .getByTestId("comment-content")
            .allInnerTexts(),
        ).toEqual(linked ? [opener, reply] : []);
        expect(await more.isVisible()).toBe(true);
        expect(await more.isEnabled()).toBe(true);
        expect(await more.innerText()).toBe("Load more (" + remaining + ")");
        expect(await root.getByText("The linked comment is no longer available.").count()).toBe(0);
        expect(page.url()).toBe(address);
        const marked = step === "saved" ? (linked ? [] : [message]) : linked ? [text] : [];
        expect(await marks.allInnerTexts()).toEqual(marked);
        if (!changed) {
          // A newly mounted row can still be fading in after the list is visible.
          await expect
            .poll(
              () =>
                root
                  .getByTestId("animated-comment")
                  .evaluateAll((rows) =>
                    rows.every((row) => getComputedStyle(row).opacity === "1"),
                  ),
              { timeout: 5000 },
            )
            .toBe(true);
          await page.screenshot({
            path: `test-results/linked-submission/${target}-${visit}-${step}-${width}.png`,
          });
          expect(await marks.allInnerTexts()).toEqual(marked);
        }
      }

      async function open(reload: boolean) {
        const response = reload ? await page.reload() : await page.goto(address);
        expect(response?.status()).toBe(200);
        if (linked) {
          await marks.first().waitFor({ timeout: 8000 });
          await checkLanding(page, bodies.filter({ hasText: text }));
        } else {
          if (!reload) await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView());
          await bodies.first().waitFor({ timeout: 8000 });
          if (!reload) {
            // The first scroll can stop at the bottom of Ghost's loading frame.
            // Align the plain control only after the discussion has filled it.
            await expect
              .poll(async () => (await page.locator(".gh-comments").boundingBox())!.height)
              .toBeGreaterThan(page.viewportSize()!.height);
            const count = root.getByTestId("count");
            const top = (await count.boundingBox())!.y;
            await page.evaluate((dy) => window.scrollBy(0, dy), top - 100);
            expect(Math.abs((await count.boundingBox())!.y - 100)).toBeLessThan(1);
          } else {
            // Chrome restores the plain article without a hash destination.
            let previous: number | undefined;
            await expect
              .poll(
                async () => {
                  const row = await bodies.filter({ hasText: message }).boundingBox();
                  const settled = row && row.y === previous;
                  previous = row?.y;
                  return settled && row.y >= 0 && row.y + row.height <= page.viewportSize()!.height;
                },
                { message: "The saved question stays visible on a plain reload" },
              )
              .toBe(true);
          }
        }
        await checkList(reload ? "reload" : "arrival");
        await checkReads();
      }

      await page.goto("about:blank");
      page.on("request", record);
      await open(false);
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      const header = width === 390 ? 48 : 40;
      const formHeight = async () => (await form.boundingBox())!.height;
      const closedHeight = await formHeight();
      await editor.fill(message);
      await expect
        .poll(() => form.getByTestId("form-header").evaluate((el) => getComputedStyle(el).opacity))
        .toBe("1");
      await expect.poll(formHeight).toBe(closedHeight + header);
      const box = (await submit.boundingBox())!;
      await page.evaluate((dy) => window.scrollBy(0, dy), box.y - 340);
      expect(Math.abs((await submit.boundingBox())!.y - 340)).toBeLessThan(1);
      const before = await page.evaluate(() => window.scrollY);
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.request().method() === "POST" &&
            new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments,
        ),
        submit.click(),
      ]);
      const request = response.request();
      expect(new URL(request.url()).search).toBe("");
      const [saved] = (await json(response, 201, "Post the new question")).comments;
      expect(request.postDataJSON().comments).toEqual([
        { post_id: post.id, html, status: "published" },
      ]);
      expect(saved).toMatchObject({
        id: expect.any(String),
        member: { id: authorId, name: authorName },
        parent_id: null,
        in_reply_to_id: null,
        status: "published",
        html,
      });
      const newBody = bodies.filter({ hasText: message });
      await newBody.waitFor({ timeout: 5000 });
      // Ghost centers the new row while the expanded composer is still open.
      // Observe the final viewport after the header has closed, without scrolling.
      await expect.poll(formHeight).toBe(closedHeight);
      let previousY: number | undefined;
      await expect
        .poll(
          async () => {
            const box = await newBody.boundingBox();
            const settled = box && box.y === previousY;
            previousY = box?.y;
            return settled
              ? Math.abs(box.y + box.height / 2 - (page.viewportSize()!.height / 2 - header))
              : Infinity;
          },
          { timeout: 4000, message: "The saved question settles one editor header above center" },
        )
        .toBeLessThan(6);
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
      await checkList("saved");
      expect(await submit.isDisabled()).toBe(true);
      assert(requests[0] === request);
      expect(
        changed ? requests.length + 1 : requests.length,
        "Saving makes only one discussion request",
      ).toBe(1);
      await read(reader, reply, { id: saved.id, html });
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      expect(requests).toHaveLength(1);
      requests.length = 0;
      await open(true);
      page.off("request", record);
    });
  },
);
