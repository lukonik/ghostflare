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
const missing = worker && mode !== "strict";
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
      if (!worker) await history.waitFor();
      await capture(page, "settings");
      const available = await history.isVisible();
      expect.soft(available, "Post history in settings").toBe(!missing);
      // The history row sits below the fold at this viewport.
      if (available) await history.scrollIntoViewIfNeeded();
      else await sidebar.evaluate((panel) => panel.scrollTo(0, panel.scrollHeight));
      await capture(page, "history");
      if (available) {
        await history.click();
        const modal = page.getByTestId("post-history-modal");
        await modal.waitFor();
        const rows = modal.getByTestId("post-history-revision-list").getByRole("listitem");
        expect(await rows.count()).toBe(2);
        const newest = rows.first().getByRole("button").first();
        expect(await newest.getAttribute("aria-current")).toBe("true");
        expect(await newest.innerText()).toContain("Latest");
        const older = rows.last().getByRole("button").first();
        expect(await older.innerText()).not.toContain("Latest");
        const heading = modal.getByTestId("post-history-preview-title");
        const preview = modal.getByTestId("post-history-preview-body");
        await preview.getByText(nextBody, { exact: true }).waitFor();
        expect(await heading.innerText()).toBe(latest.title);
        await older.click();
        await preview.getByText(fixture.body, { exact: true }).waitFor();
        expect(await older.getAttribute("aria-current")).toBe("true");
        expect(await heading.innerText()).toBe(first.title);
        const text = await preview.innerText();
        expect(mode === "changed-preview" ? nextBody : text, "Earlier preview body").toBe(
          fixture.body,
        );
        await capture(page, "preview");
        expect(await read()).toEqual(before);
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "hidden" });
      } else {
        const count = await sidebar.getByText("Post history", { exact: true }).count();
        expect(mode === "changed-preview" ? count + 1 : count, "History control absent").toBe(0);
      }
      await checkEditor();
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
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
