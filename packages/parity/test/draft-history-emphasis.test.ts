import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type APIResponse, type Locator, type Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const mode = import.meta.env.MODE;
const runs = [
  { text: "The ", format: 0 },
  { text: "morning ferry", format: 1 },
  { text: " leaves at ", format: 0 },
  { text: "seven", format: 2 },
  { text: " sharp.", format: 0 },
];
const firstBody = runs.map((run) => run.text).join("");
const block = { direction: "ltr", format: "", indent: 0, version: 1 };
const paragraph = {
  ...block,
  type: "paragraph",
  children: runs.map((run) => ({
    type: "extended-text",
    version: 1,
    detail: 0,
    mode: "normal",
    style: "",
    ...run,
  })),
};
const first = {
  title: "Morning crossings",
  lexical: JSON.stringify({ root: { ...block, type: "root", children: [paragraph] } }),
};
const nextBody = "The evening ferry leaves at nine.";
const latest = { title: "Evening crossings", lexical: content(nextBody).lexical };
const historyQuery = "?formats=lexical&include=post_revisions,post_revisions.author";

type Snapshot = {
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
    path: `test-results/draft-history-emphasis/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

// Koenig adds whitespace outside the paragraph. Inspect only the saved words.
async function emphasis(preview: Locator) {
  return preview.locator("p").evaluate((element) => {
    const result: { text: string; bold: boolean; italic: boolean }[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement || !node.textContent) continue;
      const { fontWeight, fontStyle } = getComputedStyle(node.parentElement);
      const bold = Number(fontWeight) >= 600;
      const italic = fontStyle === "italic";
      const last = result.at(-1);
      if (last && last.bold === bold && last.italic === italic) last.text += node.textContent;
      else result.push({ text: node.textContent, bold, italic });
    }
    return result;
  });
}

test("An older draft shows emphasis only on the saved words and leaves the latest draft intact", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(28660);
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
      expect(before.post_revisions).toMatchObject(
        [first, latest].map((doc) => ({
          ...doc,
          post_id: id,
          post_status: "draft",
          author: { id: owner },
        })),
      );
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
      await history.scrollIntoViewIfNeeded();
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
      expect(await preview.innerText()).toBe(nextBody);
      expect(await older.getAttribute("aria-current")).toBe("false");
      expect(await emphasis(preview)).toEqual([{ text: nextBody, bold: false, italic: false }]);
      await capture(page, "latest");
      await older.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => preview.innerText()).toBe(firstBody);
      expect(await older.getAttribute("aria-current")).toBe("true");
      expect(await newest.getAttribute("aria-current")).toBe("false");
      expect(await heading.innerText()).toBe(first.title);
      const observedRuns = await emphasis(preview);
      const copy = structuredClone(observedRuns);
      if (mode === "changed-style") copy[1].bold = false;
      expect
        .soft(copy, "Earlier draft emphasis")
        .toEqual(
          runs.map(({ text, format }) => ({ text, bold: format === 1, italic: format === 2 })),
        );
      await capture(page, "preview");
      expect(await read()).toEqual(before);
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
      await expect
        .poll(() => history.evaluate((node) => node === document.activeElement))
        .toBe(true);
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
        for (const secret of [first.title, latest.title, firstBody, "morning ferry", nextBody])
          expect(text.includes(secret)).toBe(false);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
