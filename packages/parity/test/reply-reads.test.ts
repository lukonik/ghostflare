import { setTimeout as delay } from "node:timers/promises";
import type { Page, Request } from "playwright";
import { assert, expect, test } from "vitest";
import {
  authorName,
  json,
  loadLocalComments,
  membersComments,
  opener,
  readerName,
  reply,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";
import { checkDiscussionReads } from "../submit-question";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const other = "Where do we board?";
const revision = "Where do we board on Sunday?";
const html = (text: string) => "<p>" + text + "</p>";

async function seed(staff: Page, author: Page, title: string) {
  const response = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(response, 201, "Publish a ferry timetable")).posts;
  expect(post.visibility).toBe("public");
  async function ask(text: string) {
    const added = await author.request.post(membersComments, {
      data: { comments: [{ post_id: post.id, html: html(text) }] },
    });
    const [question] = (await json(added, 201, "Ask a question")).comments;
    return { id: question.id as string, time: Date.parse(question.created_at) };
  }
  const older = await ask(opener);
  await delay(1100); // Ghost records comment dates to the second.
  const newer = await ask(other);
  expect(newer.time).toBeGreaterThan(older.time);
  return { post, older: older.id, newer: newer.id };
}

test.each(["unchanged", "edited"])(
  "A reply refreshes only its own thread with the other question %s",
  async (mode) => {
    await withReplyReaders(2858, async (staff, author, reader, _authorId, openViewer) => {
      const width = reader.viewportSize()!.width;
      const { post, older, newer } = await seed(staff, author, "Ferry " + mode + " " + width);
      const article = new URL("/" + post.slug + "/", reader.url()).href;
      const edited = mode === "edited";
      const latest = edited ? revision : other;
      const requests: Request[] = [];
      function record(req: Request) {
        if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
      }

      async function check(page: Page, stage: "open" | "saved" | "reload" | "guest", id?: string) {
        const root = thread(page);
        const rows = root.getByTestId("animated-comment");
        const bodies = root.getByTestId("comment-content");
        const marks = bodies.locator("mark");
        const fresh = stage === "guest" || stage === "reload";
        await expect
          .poll(() => root.getByTestId("count").innerText())
          .toBe(id ? "3 comments" : "2 comments");
        expect(page.url()).toBe(article);
        expect(await root.getByTestId("main-form").isVisible()).toBe(stage !== "guest");
        expect(
          await root.getByTestId("comments-sorting-form").getByRole("button").innerText(),
        ).toBe("Best");
        expect(await root.getByTestId("reply-form").count()).toBe(0);
        expect(await bodies.allInnerTexts()).toEqual([
          fresh ? latest : other,
          opener,
          ...(id ? [reply] : []),
        ]);
        expect(await rows.first().getByText("(edited)", { exact: true }).count()).toBe(
          fresh && edited ? 1 : 0,
        );
        expect(await rows.first().getByTestId("animated-comment").count()).toBe(0);
        const parent = rows.nth(1);
        expect(await parent.locator('a[href="#ghost-comments-' + older + '"]').isVisible()).toBe(
          true,
        );
        if (id) {
          const answer = parent.getByTestId("animated-comment");
          expect(await answer.locator('a[href="#ghost-comments-' + id + '"]').isVisible()).toBe(
            true,
          );
          expect(await answer.getByText(readerName, { exact: true }).isVisible()).toBe(true);
        }
        expect(await parent.evaluate(() => document.activeElement === document.body)).toBe(true);
        if (stage === "saved") await marks.first().waitFor({ timeout: 5000 });
        expect(await marks.allInnerTexts()).toEqual(stage === "saved" ? [reply] : []);
        if (!changed) {
          await page
            .locator(".gh-comments")
            .evaluate((node) => node.scrollIntoView({ block: "center" }));
          await page.screenshot({
            animations: "disabled",
            path: "test-results/reply-reads/" + [target, mode, stage, width].join("-") + ".png",
          });
        }
        if (stage === "saved") await marks.first().waitFor({ state: "hidden", timeout: 5000 });
        else await checkDiscussionReads(requests, post.id);
      }

      await reader.goto("about:blank");
      reader.on("request", record);
      await reader.goto(article);
      await check(reader, "open");
      if (edited) {
        const update = { id: newer, html: html(revision) };
        const response = await author.request.put(membersComments + newer + "/", {
          data: { comments: [update] },
        });
        expect((await json(response, 200, "Revise the other question")).comments).toMatchObject([
          { ...update, edited_at: expect.any(String), member: { name: authorName } },
        ]);
      }

      const root = thread(reader);
      await root.getByTestId("reply-button").nth(1).click();
      const form = root.getByTestId("reply-form");
      const editor = form.getByTestId("editor");
      await expect.poll(() => editor.evaluate((el) => el === document.activeElement)).toBe(true);
      await editor.fill(reply);
      expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual([other, opener]);
      const [response] = await Promise.all([
        reader.waitForResponse(
          (res) =>
            res.request().method() === "POST" &&
            new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments,
        ),
        form.getByTestId("submit-form-button").click(),
      ]);
      const data = { parent_id: older, html: html(reply), status: "published" };
      expect(response.request().postDataJSON()).toEqual({
        comments: [{ post_id: post.id, ...data }],
      });
      const [saved] = (await json(response, 201, "Answer the older question")).comments;
      const answer = { ...data, id: saved.id, in_reply_to_id: null, member: { name: readerName } };
      expect(saved.id).toEqual(expect.any(String));
      expect(saved).not.toHaveProperty("post_id");
      expect(saved).toMatchObject(answer);
      await root.getByTestId("comment-content").getByText(reply, { exact: true }).waitFor();
      const sequence = requests.map((req) => {
        const url = new URL(req.url());
        return [req.method(), url.pathname.replace(/\/?$/, "/"), [...url.searchParams].sort()];
      });
      const postRequest = ["POST", membersComments, []];
      expect
        .soft(
          changed ? [...sequence, postRequest] : sequence,
          "Only the parent’s replies follow the POST",
        )
        .toEqual([
          postRequest,
          [
            "GET",
            membersComments + older + "/replies/",
            [
              ["limit", "100"],
              ["page", "1"],
            ],
          ],
        ]);
      await check(reader, "saved", saved.id);
      expect(requests).toHaveLength(2);
      const read = await requests[1]!.response();
      assert(read);
      const refreshed = await json(read, 200, "Refresh the replies");
      expect(refreshed.comments).toMatchObject([answer]);
      expect(refreshed.meta.pagination).toMatchObject({ page: 1, total: 1, next: null });
      // Refreshing the answers must leave the same question's Reply control usable.
      await root.getByTestId("reply-button").nth(1).click();
      await editor.waitFor({ state: "visible", timeout: 5000 });
      await expect.poll(() => editor.evaluate((el) => el === document.activeElement)).toBe(true);
      expect(await form.getByTestId("submit-form-button").isDisabled()).toBe(true);
      await form.getByRole("button", { name: "Cancel", exact: true }).click();
      await form.waitFor({ state: "hidden" });
      expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual([
        other,
        opener,
        reply,
      ]);
      expect(requests).toHaveLength(2);
      requests.length = 0;
      await reader.reload();
      await check(reader, "reload", saved.id);
      reader.off("request", record);

      const guest = await openViewer();
      await guest.setViewportSize(reader.viewportSize()!);
      await loadLocalComments(guest, bundle);
      guest.on("request", record);
      await guest.goto(article);
      await check(guest, "guest", saved.id);
      guest.off("request", record);
      const listing = await guest.request.get(membersComments + "post/" + post.id + "/", {
        params: { order: "count__net_score desc, created_at desc", page: 1, limit: 20 },
      });
      expect(
        (await json(listing, 200, "Read the saved threads as a guest")).comments,
      ).toMatchObject([
        {
          id: newer,
          html: html(latest),
          edited_at: edited ? expect.any(String) : null,
          replies: [],
        },
        { id: older, html: html(opener), edited_at: null, replies: [answer] },
      ]);
    });
  },
);
