import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type APIResponse, type Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const mode = import.meta.env.MODE;
const first = { title: fixture.title, lexical: content(fixture.body).lexical };
const nextBody = "The evening ferry leaves at nine.";
const latest = { title: "Evening crossings", lexical: content(nextBody).lexical };
const historyQuery = "?formats=lexical&include=post_revisions,post_revisions.author";

type Snapshot = {
  id: string;
  created_at_ts: number;
  title: string;
  lexical: string;
};

async function post(response: APIResponse, status: number) {
  expect(response.status()).toBe(status);
  const posts: (AdminPost & { post_revisions?: Snapshot[] })[] = (await response.json()).posts;
  expect(posts).toHaveLength(1);
  return posts[0];
}

async function capture(page: Page, scene: string) {
  if (mode !== "test") return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/draft-history-preview/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

test("An Owner previews the older draft without replacing the current save", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(28460);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await openPage(browser, site.origin);
      const staff = page.request;
      const { email, name, site: blogTitle } = fixture;
      const password = randomUUID();
      const setup = await staff.post(admin + "authentication/setup/", {
        data: { setup: [{ email, password, name, blogTitle }] },
      });
      expect(setup.status()).toBe(201);
      const owner = (await setup.json()).users[0].id;
      const login = await staff.post(admin + "session/", { data: { username: email, password } });
      expect(login.status()).toBe(201);
      const route = admin + "posts/";
      const draft = await post(
        await staff.post(route + "?formats=lexical", {
          data: { posts: [first] },
        }),
        201,
      );
      expect(draft).toMatchObject({ ...first, status: "draft" });
      const { id } = draft;
      expect(id).toMatch(/^[a-f0-9]{24}$/);
      const path = route + id + "/";
      const read = () => staff.get(path + historyQuery).then((response) => post(response, 200));

      // Age only the initial save, crossing the background snapshot interval.
      if ("db" in site) {
        await site.db
          .prepare(
            "UPDATE post_revisions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '-11 minutes') WHERE post_id = ?",
          )
          .bind(id)
          .run();
      } else {
        site.fixtureSql(
          `UPDATE post_revisions SET created_at_ts = created_at_ts - 660000 WHERE post_id = '${id}'`,
        );
      }
      await delay(1100);
      const saved = await post(
        await staff.put(path + "?formats=lexical", {
          data: { posts: [{ updated_at: draft.updated_at, ...latest }] },
        }),
        200,
      );
      expect(saved).toMatchObject({ id, ...latest, status: "draft" });
      expect(Date.parse(saved.updated_at)).toBeGreaterThan(Date.parse(draft.updated_at));

      // Independently verify both stored versions before and after the editor visit.
      async function checkStorage() {
        if ("db" in site) {
          const rows = await site.db
            .prepare(
              "SELECT title, lexical, post_status FROM post_revisions WHERE post_id = ? ORDER BY created_at",
            )
            .bind(id)
            .all();
          expect(rows.results).toEqual(
            [first, latest].map((doc) => ({ ...doc, post_status: "draft" })),
          );
        } else {
          // The disposable SQL helper returns no rows. Fail the CHECK on any mismatch.
          const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
          site.fixtureSql(`CREATE TEMP TABLE history_check (ok INTEGER NOT NULL CHECK(ok = 1));
            INSERT INTO history_check SELECT count(*) = 2 AND
              sum(n = 1 AND title = ${quote(first.title)} AND lexical = ${quote(first.lexical)} AND post_status = 'draft') = 1 AND
              sum(n = 2 AND title = ${quote(latest.title)} AND lexical = ${quote(latest.lexical)} AND post_status = 'draft') = 1
              FROM (SELECT *, row_number() OVER (ORDER BY created_at_ts) n FROM post_revisions WHERE post_id = '${id}');`);
        }
      }
      await checkStorage();
      const before = await read();
      const current = { id, ...latest, status: "draft", updated_at: saved.updated_at };
      expect(before).toMatchObject(current);
      expect.soft(Object.hasOwn(before, "post_revisions"), "Admin history relation").toBe(true);
      expect.soft(before.post_revisions?.length, "Admin history projection").toBe(2);
      if (before.post_revisions) {
        const versions = before.post_revisions.slice();
        if (mode === "changed-order") versions.reverse();
        expect(
          versions.map((row) => row.title === first.title),
          "Oldest draft first",
        ).toEqual([true, false]);
        expect(before.post_revisions).toMatchObject(
          [first, latest].map((doc) => ({
            ...doc,
            post_id: id,
            post_status: "draft",
            author: { id: owner },
          })),
        );
        expect(before.post_revisions[1].created_at_ts).toBeGreaterThan(
          before.post_revisions[0].created_at_ts,
        );
      }
      const writes: string[] = [];
      page.on("request", (request) => {
        if (
          new URL(request.url()).pathname.startsWith(route) &&
          !["HEAD", "OPTIONS", "GET"].includes(request.method())
        )
          writes.push(request.method());
      });
      const title = page.getByTestId("editor-title-input");
      const body = page.getByTestId("editor-body");
      async function checkEditor() {
        await body.getByText(nextBody, { exact: true }).waitFor();
        expect(await title.inputValue()).toBe(latest.title);
        expect(await body.innerText()).toBe(nextBody);
      }
      await page.goto("/ghost/#/editor/post/" + id + "/");
      await checkEditor();
      await capture(page, "current");
      await page.getByTestId("settings-menu-toggle").click();
      const sidebar = page.getByTestId("post-settings-sidebar");
      await sidebar.waitFor();
      const history = sidebar.getByRole("button", { name: "Post history", exact: true });
      await history.waitFor();
      await capture(page, "settings");
      await history.scrollIntoViewIfNeeded();
      await capture(page, "history");
      await history.focus();
      await page.keyboard.press("Enter");
      const modal = page.getByTestId("post-history-modal");
      await modal.waitFor();
      const rows = modal.getByTestId("post-history-revision-list").getByRole("listitem");
      await expect.poll(() => rows.count()).toBe(2);
      const newest = rows.first().getByRole("button").first();
      expect(await newest.getAttribute("aria-current")).toBe("true");
      expect(await newest.innerText()).toContain("Latest");
      const older = rows.last().getByRole("button").first();
      expect(await older.innerText()).not.toContain("Latest");
      const heading = modal.getByTestId("post-history-preview-title");
      const preview = modal.getByTestId("post-history-preview-body");
      await preview.getByText(nextBody, { exact: true }).waitFor();
      expect(await heading.innerText()).toBe(latest.title);
      expect(await older.getAttribute("aria-current")).toBe("false");
      await older.focus();
      await page.keyboard.press("Enter");
      await preview.getByText(fixture.body, { exact: true }).waitFor();
      expect(await older.getAttribute("aria-current")).toBe("true");
      expect(await newest.getAttribute("aria-current")).toBe("false");
      expect(await heading.innerText()).toBe(first.title);
      const text = await preview.innerText();
      expect(mode === "changed-preview" ? nextBody : text, "Earlier preview body").toBe(
        fixture.body,
      );
      await capture(page, "preview");
      if (worker) {
        expect(await modal.getByRole("button", { name: "Restore" }).count()).toBe(0);
        await page.keyboard.press("Control+s");
        await page.keyboard.press("Control+Shift+p");
        expect(await modal.isVisible()).toBe(true);
      }
      expect(await read()).toEqual(before);
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
      await expect
        .poll(() => history.evaluate((node) => node === document.activeElement))
        .toBe(true);
      await checkEditor();
      if (worker && mode === "guards") {
        const responsePath = (url: URL) =>
          url.origin === site.origin &&
          url.pathname === path &&
          !!url.searchParams.get("include")?.includes("post_revisions");
        const refusal = async (trigger = history) => {
          await trigger.click();
          await modal.getByRole("alert").waitFor();
          expect(await preview.count()).toBe(0);
          expect(await heading.count()).toBe(0);
          expect(await rows.count()).toBe(0);
          await modal.getByRole("button", { name: "Close", exact: true }).click();
          await modal.waitFor({ state: "hidden" });
          await checkEditor();
        };
        await page.route(
          responsePath,
          (route) => route.fulfill({ status: 403, json: { errors: [{ message: "Forbidden" }] } }),
          { times: 1 },
        );
        await refusal();
        await page.route(responsePath, (route) => route.abort(), { times: 1 });
        await refusal();
        const me = (url: URL) => url.origin === site.origin && url.pathname === admin + "users/me/";
        const switchWriter = () =>
          page.route(
            me,
            async (route) => {
              const response = await route.fetch({ maxRedirects: 0 });
              const { users } = await response.json();
              await route.fulfill({
                response,
                json: { users: [{ ...users[0], id: randomUUID() }] },
              });
            },
            { times: 1 },
          );
        await switchWriter();
        await refusal();
        // A writer change after entry must also prevent selection of a cached revision.
        await history.click();
        await preview.getByText(nextBody, { exact: true }).waitFor();
        await switchWriter();
        await refusal(older);
      }
      await page.reload();
      await checkEditor();
      await capture(page, "reloaded");
      expect(writes, "No draft mutations during preview").toEqual([]);
      const after = await read();
      const observed = mode === "changed-revision" ? draft.updated_at : after.updated_at;
      expect(observed, "Current draft revision after preview").toBe(saved.updated_at);
      expect(after).toEqual(before);
      await checkStorage();
      for (const [url, status] of [
        [path + historyQuery, 403],
        ["/" + saved.slug + "/", 404],
      ] as const) {
        const guest = await fetch(site.origin + url, { redirect: "manual" });
        expect(guest.status).toBe(status);
        const text = await guest.text();
        for (const secret of [first.title, latest.title, fixture.body, nextBody])
          expect(text.includes(secret)).toBe(false);
      }
      if (worker && mode === "guards") {
        // Leave the editor with an unsaved title. Opening history must not flush it.
        if (!(await history.isVisible())) await page.getByTestId("settings-menu-toggle").click();
        await history.waitFor();
        await title.fill("Unsaved title");
        expect(await history.isDisabled()).toBe(true);
        expect(await title.inputValue()).toBe("Unsaved title");
        expect(writes).toEqual([]);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
