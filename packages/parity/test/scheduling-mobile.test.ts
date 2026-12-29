import type { APIResponse, Page, Request } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const posts = admin + "posts/";
const title = "Harbor crossing";
const pending = "Morning sailing";
const body = "The ferry runs daily.";
const minute = 60_000;
const changed = import.meta.env.MODE === "changed";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const input = (page: Page) => page.getByTestId("editor-title-input");
const status = (page: Page) => page.getByTestId("editor-status");

async function capture(page: Page, stage: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/scheduling-mobile/${worker ? "worker" : "ghost"}-${stage}-390.png`,
    animations: "disabled",
  });
}

async function post(response: APIResponse, expected = 200) {
  expect(response.status()).toBe(expected);
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  return posts[0];
}

test.each([false, true])(
  "Confirm a late web publication on mobile (pending title: %s)",
  async (dirty) => {
    await withMemberPublication(
      async ({ page, origin, password, read, mailUrl, tick, publishedRevisions, editionIds }) => {
        assert(tick);
        const api = page.request;
        expect(
          (
            await api.post(admin + "session/", { data: { username: fixture.email, password } })
          ).status(),
        ).toBe(201);
        await singlePostFixture(api, origin);
        const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
        assert(key, "Expected a publication key");
        const mailCount = async () => (await (await fetch(mailUrl)).json()).length;
        const initialMail = await mailCount();
        const due = Math.ceil(Date.now() / minute) * minute + 20 * minute;
        const published_at = new Date(due).toISOString();
        const scheduled = await post(
          await api.post(posts, {
            data: {
              posts: [{ title, lexical: content(body).lexical, status: "scheduled", published_at }],
            },
          }),
          201,
        );
        const { id, slug } = scheduled;
        const path = posts + id + "/";
        const current = async () =>
          post(await api.get(path + "?include=email,newsletter&formats=html,lexical"));

        async function readers(expectedTitle?: string) {
          const visible = !!expectedTitle;
          const page = await read("/" + slug + "/");
          const html = await page.text();
          const article = await read("/ghost/api/content/posts/slug/" + slug + "/?key=" + key);
          const raw = await article.text();
          const listing = await read("/ghost/api/content/posts/?key=" + key);
          expect([page.status, article.status, listing.status]).toEqual(
            visible ? [200, 200, 200] : [404, 404, 200],
          );

          const browse = JSON.parse(await listing.text());
          for (const value of [title, pending, body]) {
            const exposed = value === body ? visible : expectedTitle === value;
            expect(html.includes(value), "Anonymous permalink: " + value).toBe(exposed);
            expect(raw.includes(value), "Keyed post: " + value).toBe(exposed);
          }
          expect(browse.meta.pagination.total).toBe(visible ? 1 : 0);
          expect(browse.posts.map((item: { id: string }) => item.id)).toEqual(visible ? [id] : []);
          if (!visible) return;
          const result = JSON.parse(raw);
          expect(result.posts).toHaveLength(1);
          for (const item of [result.posts[0], browse.posts[0]]) {
            expect(item.id).toBe(id);
            expect(item.title).toBe(expectedTitle);
            expect(item.html).toBe(content(body).html);
            expect(item.url).toBe(origin + "/" + slug + "/");
            expect(Date.parse(item.published_at)).toBe(due);
          }
        }

        async function saved(live: boolean, expectedTitle = title) {
          const item = await current();
          expect(item.id).toBe(id);
          expect(item.title).toBe(expectedTitle);
          expect(item.slug).toBe(slug);
          expect(item.status).toBe(live ? "published" : "scheduled");
          expect(item.published_at).toBe(published_at);
          expect(item.html).toBe(content(body).html);
          expect([item.email, item.newsletter]).toEqual([null, null]);
          if (!live) expect(item.updated_at).toBe(scheduled.updated_at);
          else expect(item.updated_at).not.toBe(scheduled.updated_at);
          await readers(live ? expectedTitle : undefined);
          expect(await mailCount()).toBe(initialMail);
          return item.updated_at;
        }

        await tick(due - 15_000, due, 0);
        const requests = new Set<Request>();
        const browser = page.context().browser()!;
        async function open() {
          const editor = await browser.newPage({
            baseURL: origin,
            storageState: await page.context().storageState(),
            serviceWorkers: "block",
            timezoneId: "UTC",
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
          });
          editor.setDefaultTimeout(10_000);
          await editor.route("**/*", (route) =>
            new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
          );
          await editor.route("https://fonts.bunny.net/css?**", (route) =>
            route.fulfill({ contentType: "text/css", body: "" }),
          );
          editor.on("request", (request) => {
            if (new URL(request.url()).pathname === admin + "presence/") requests.add(request);
          });
          editor.on("requestfinished", (request) => requests.delete(request));
          editor.on("requestfailed", (request) => requests.delete(request));
          await editor.clock.install({ time: due - 30_000 });
          await editor.goto("/ghost/#/editor/post/" + id + "/");
          await status(editor).filter({ hasText: "Scheduled" }).waitFor();
          await editor.getByTestId("editor-body").getByText(body, { exact: true }).waitFor();
          await expect
            .poll(() => button(editor, "Unschedule").isEnabled(), { timeout: 5000 })
            .toBe(true);
          await editor.clock.pauseAt(due - 15_000);
          return editor;
        }

        // Isolate the clean control from Ghost's editing lease. A second writer
        // looking at the same document can temporarily disable these controls.
        const tab = await open();
        if (dirty) await input(tab).fill(pending);

        async function checkEditor(stage: string, label: string, action: string) {
          await status(tab).filter({ hasText: label }).waitFor();
          await button(tab, action).waitFor();
          await expect.poll(() => button(tab, action).isEnabled(), { timeout: 5000 }).toBe(true);
          expect(
            await button(tab, action === "Unpublish" ? "Unschedule" : "Unpublish").isVisible(),
          ).toBe(false);
          expect(await button(tab, "Update").isVisible()).toBe(true);
          expect(await button(tab, "Update").isEnabled()).toBe(dirty);
          expect(await input(tab).inputValue()).toBe(dirty ? pending : title);
          await capture(tab, stage + "-" + (dirty ? "pending" : "clean"));
        }
        await saved(false);
        await checkEditor("before", "Scheduled", "Unschedule");

        // Ghost aborts presence requests after five seconds. Let real I/O
        // settle between short browser timer steps so we keep the lease.
        async function advance() {
          for (let i = 0; i < 5; i++) {
            if (requests.size) await expect.poll(() => requests.size).toBe(0);
            await tab.clock.runFor(3000);
          }
        }
        // Finish each Worker confirmation before advancing another 15 seconds.
        for (const seconds of [0, 15, 30, 45, 60, 75, 90, 105]) {
          const inspect = [0, 90, 105].includes(seconds);
          if (inspect) await tick(due + seconds * 1000, due, 0);
          const poll =
            worker && seconds <= 90
              ? tab.waitForResponse(
                  (r) => new URL(r.url()).pathname === path && r.request().method() === "GET",
                )
              : undefined;
          await advance();
          if (poll) {
            const response = await poll;
            expect(response.status()).toBe(200);
            expect((await response.json()).posts[0].updated_at).toBe(scheduled.updated_at);
          }
          if (inspect) {
            await saved(false);
            // Ghost derives the label from elapsed time even while the saved
            // post is private. Keep this G07b decision visible.
            await checkEditor(String(seconds), worker ? "Scheduled" : "Published", "Unschedule");
          }
        }
        const delivery = await tick(due + 105_000, due, 1);
        if (!worker) expect(delivery).toEqual([1]);
        const revision = await saved(true);
        // Delivery changes the server, not the frozen tab. Compare both
        // before the next confirmation and once its response has arrived.
        await checkEditor("delivered", worker ? "Scheduled" : "Published", "Unschedule");
        if (worker) {
          assert(publishedRevisions);
          assert(editionIds);
          expect(await publishedRevisions(id)).toEqual([revision]);
          expect(await editionIds(id)).toEqual([]);
        }
        // Allow through the next one-minute Cron interval after +90.
        for (let i = 0; i < 3; i++) await advance();
        await checkEditor("live", "Published", worker ? "Unpublish" : "Unschedule");
        expect(await saved(true)).toBe(revision);
        await tab.clock.resume();
        if (!dirty) {
          await tab.reload();
          await tab.getByTestId("editor-body").getByText(body, { exact: true }).waitFor();
          await checkEditor("reopened", "Published", "Unpublish");
          expect(await saved(true)).toBe(revision);
          return;
        }

        const observed = await input(tab).inputValue();
        expect(changed ? title : observed, "Pending mobile title after the late publication").toBe(
          pending,
        );
        const [save] = await Promise.all([
          tab.waitForResponse(
            (r) => new URL(r.url()).pathname === path && r.request().method() === "PUT",
          ),
          button(tab, "Update").tap(),
        ]);
        const sent = save.request().postDataJSON().posts[0];
        expect(sent.title).toBe(pending);
        // Ghost's stale scheduled save is refused. The Worker only adopts
        // a confirmed status-only transition, as in the on-time case.
        expect(sent.updated_at).toBe(worker ? revision : scheduled.updated_at);
        expect(sent.status).toBe(worker ? "published" : "scheduled");
        expect(save.status()).toBe(worker ? 200 : 422);
        if (worker) {
          const response = (await save.json()).posts[0];
          expect(response.updated_at).not.toBe(revision);
          expect(await saved(true, pending)).toBe(response.updated_at);
          assert(publishedRevisions);
          assert(editionIds);
          // D1 records every edit of a published post with reason "published".
          // Only the Cron transition and this explicit edit should appear.
          expect((await publishedRevisions(id)).sort()).toEqual(
            [revision, response.updated_at].sort(),
          );
          expect(await editionIds(id)).toEqual([]);
          await status(tab).filter({ hasText: "Published" }).waitFor();
          expect(await tab.getByTestId("editor-save-error").isVisible()).toBe(false);
          expect(await button(tab, "Update").isEnabled()).toBe(false);
          expect(await button(tab, "Unpublish").isEnabled()).toBe(true);
        } else {
          const error = (await save.json()).errors[0];
          expect(error).toMatchObject({
            type: "ValidationError",
            message: "Validation error, cannot edit post.",
            context: "Your post is already published, please reload your page.",
          });
          await button(tab, "Copy content").waitFor();
          await button(tab, "Reload").waitFor();
          expect(await saved(true)).toBe(revision);
        }
        expect(await input(tab).inputValue()).toBe(pending);
        await capture(tab, "update");
      },
      // Ghost returns the number of publications. The Worker fixture
      // exposes its revision count when local bulk mail capture is enabled.
      { controlClock: true, port: 28520, secondReader: true, acceptBulk: worker },
    );
  },
);
