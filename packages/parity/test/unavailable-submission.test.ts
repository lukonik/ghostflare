import { setTimeout as delay } from "node:timers/promises";
import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { json, membersComments, opener, readerName, revision, thread } from "../comment-fixture";
import { checkLanding, withCommentLinks } from "../comment-links";
import { worker } from "../member-helpers";
import { checkDiscussionReads, html, message, submitQuestion } from "../submit-question";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const leaf = "Use the temporary landing at Pier Nine.";

async function reviseQuestion(page: Page, question: string, readerId: string) {
  const root = thread(page);
  await root.locator("mark").first().waitFor({ state: "hidden", timeout: 5000 });
  const row = root.getByTestId("animated-comment").last();
  await row.getByTestId("more-button").getByRole("button").first().click();
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  const field = row.getByTestId("form").getByTestId("editor");
  await expect
    .poll(() =>
      field.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent)),
    )
    .toBe(opener);
  await field.fill(revision);
  const save = row.getByRole("button", { name: "Save", exact: true });
  const scroll = () => page.evaluate(() => window.scrollY);
  const before = await scroll();
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "PUT" &&
        new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments + question + "/",
    ),
    save.click(),
  ]);
  const request = response.request();
  const edited = { id: question, html: "<p>" + revision + "</p>" };
  expect(new URL(request.url()).search).toBe("");
  expect(request.postDataJSON()).toEqual({ comments: [edited] });
  const result = await json(response, 200, "Save the visible question");
  expect(JSON.stringify(result)).not.toContain(leaf);
  expect(result.comments).toMatchObject([
    {
      ...edited,
      parent_id: null,
      status: "published",
      edited_at: expect.any(String),
      member: { id: readerId },
    },
  ]);
  await root.getByTestId("comment-content").getByText(revision, { exact: true }).waitFor();
  await root.getByText("Loading comments…", { exact: true }).waitFor({ state: "hidden" });
  return { request, before };
}

const states = ["missing", "hidden", "deleted", "published"] as const;
test.each(
  states.flatMap((state) => [
    { state, action: "posts" },
    { state, action: "edits then posts" },
  ]),
)(
  "A subscriber $action from a direct question link ($state)",
  { timeout: 180_000 },
  async ({ state, action }) => {
    const edit = action === "edits then posts";
    const suite = edit ? "edit-submission" : "unavailable-submission";
    await withCommentLinks(
      edit ? 2850 : 2846,
      async ({ postId, readerId, link, question, readers, write, moderate }) => {
        const [[, guest], [, page]] = readers;
        // Best breaks ties by creation time. Ghost records whole seconds.
        if (state === "published") await delay(1100);
        const id = state === "missing" ? "dead00000000000000000000" : await write(leaf);
        if (state === "hidden" || state === "deleted") await moderate(id, state);
        const published = state === "published";
        const address = link + id;
        const width = page.viewportSize()!.width;
        const root = thread(page);
        const notice = root.getByText("The linked comment is no longer available.", {
          exact: true,
        });
        const bodies = root.getByTestId("comment-content");
        const marks = root.locator("mark");
        const requests: Request[] = [];
        function record(req: Request) {
          if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
        }

        async function checkList(step: "arrival" | "edited" | "saved" | "reload") {
          const added = step === "saved" || step === "reload";
          const revised = edit && step !== "arrival";
          const visible = [
            ...(added ? [message] : []),
            ...(published ? [leaf] : []),
            revised ? revision : opener,
          ];
          await expect.poll(() => bodies.allInnerTexts()).toEqual(visible);
          expect(await root.getByText("(edited)", { exact: true }).count()).toBe(Number(revised));
          if (revised) {
            const original = root.getByTestId("animated-comment").last();
            expect(
              await original.locator('a[href="#ghost-comments-' + question + '"]').count(),
            ).toBe(1);
            expect(await original.getByText("(edited)", { exact: true }).isVisible()).toBe(true);
          }
          const count = visible.length;
          expect(await root.getByTestId("count").innerText()).toBe(
            count === 1 ? "1 comment" : count + " comments",
          );
          expect(await notice.isVisible()).toBe(!published);
          expect(page.url()).toBe(address);
          await expect
            .poll(() =>
              root
                .getByTestId("animated-comment")
                .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).opacity)),
            )
            .toEqual(visible.map(() => "1"));
          expect(await notice.count()).toBe(Number(!published));
          if (!published) {
            expect(await page.locator(".gh-comments").innerHTML()).not.toContain(leaf);
            expect(await root.getByText(leaf, { exact: true }).count()).toBe(0);
            const banner = (await notice.boundingBox())!;
            expect(banner.y).toBeGreaterThan(0);
            expect(banner.y + banner.height).toBeLessThan(page.viewportSize()!.height);
          }
          const followLink = published && (step === "arrival" || step === "reload");
          const markSaved = !published && step === "saved";
          const expectedMark = followLink ? [leaf] : markSaved ? [message] : [];
          const actual = await marks.allInnerTexts();
          expect(
            changed && step === "saved" ? [...actual, opener] : actual,
            "Only a missing destination lets the saved question take the highlight",
          ).toEqual(expectedMark);
          if (!changed) {
            await page.screenshot({
              path: `test-results/${suite}/${target}-${state}-${step}-${width}.png`,
            });
            expect(await marks.allInnerTexts()).toEqual(expectedMark);
          }
        }

        async function open(reload: boolean) {
          const response = reload ? await page.reload() : await page.goto(address);
          expect(response?.status()).toBe(200);
          if (!published) expect(await response!.text()).not.toContain(leaf);
          await (published ? marks.first() : notice).waitFor({ timeout: 8000 });
          if (reload && !published && width === 1280) {
            // The desktop article has only the footer below the discussion when Chrome
            // restores the reserved frame. Allow the resize fallback and scroll to finish.
            await page.waitForTimeout(1100);
            const top = (await page.locator(".gh-comments").boundingBox())!.y;
            expect(
              Math.abs(top - 11.484375),
              "Restore the discussion near the top on desktop",
            ).toBeLessThan(2);
          } else {
            await checkLanding(page, published ? bodies.filter({ hasText: leaf }) : undefined);
          }
          await checkList(reload ? "reload" : "arrival");
          if (state === "hidden" || state === "deleted") {
            for (const req of requests) {
              const read = await req.response();
              expect(await read!.text()).not.toContain(leaf);
            }
          }
          await checkDiscussionReads(requests, postId, { id, missing: state === "missing" });
        }

        await page.goto("about:blank");
        page.on("request", record);
        await open(false);
        if (edit) {
          const { request, before } = await reviseQuestion(page, question, readerId);
          await checkList("edited");
          expect(await page.evaluate(() => window.scrollY), "Stay at the edited question").toBe(
            before,
          );
          expect(
            requests.map((req) => req.method()),
            "Save only updates the visible question",
          ).toEqual(["PUT"]);
          expect(requests.shift()).toBe(request);
        }
        const saved = await submitQuestion(page, postId, { id: readerId, name: readerName });
        await checkList("saved");
        expect(requests).toHaveLength(1);
        expect(requests[0]).toBe(saved.request);
        await marks.first().waitFor({ state: "hidden", timeout: 5000 });
        expect(await marks.count()).toBe(0);
        expect(await notice.isVisible()).toBe(!published);
        expect(requests).toHaveLength(1);
        requests.length = 0;
        await open(true);
        page.off("request", record);

        const listing = await json(
          await guest.request.get(membersComments + "post/" + postId + "/", {
            params: { order: "count__net_score desc, created_at desc", page: 1, limit: 20 },
          }),
          200,
          "Read the saved discussion as a guest",
        );
        const direct = await json(
          await guest.request.get(membersComments + id + "/"),
          state === "missing" ? 404 : 200,
          "Read the original destination as a guest",
        );
        if (!published) {
          expect(JSON.stringify(listing)).not.toContain(leaf);
          expect(JSON.stringify(direct)).not.toContain(leaf);
        }
        if (state !== "missing")
          expect(direct.comments).toMatchObject([
            { id, status: state, html: published ? "<p>" + leaf + "</p>" : null },
          ]);
        const row = { parent_id: null, in_reply_to_id: null, status: "published", replies: [] };
        expect(listing.comments).toMatchObject([
          { ...row, id: saved.id, html, member: { id: readerId, name: readerName } },
          ...(published ? [{ ...row, id, html: "<p>" + leaf + "</p>" }] : []),
          {
            ...row,
            id: question,
            html: "<p>" + (edit ? revision : opener) + "</p>",
            ...(edit
              ? { edited_at: expect.any(String), member: { id: readerId, name: readerName } }
              : {}),
          },
        ]);
      },
      edit ? "reader" : "author",
    );
  },
);
