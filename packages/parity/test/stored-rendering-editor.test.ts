import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const historical = "<p><strong>" + fixture.body + "</strong></p>";
const revised = fixture.title + " revisited";

async function focusParagraphEnd(staff: Page, text: string) {
  const body = staff.getByTestId("editor-body").getByRole("textbox").first();
  const paragraph = body.getByText(text, { exact: true });
  await paragraph.waitFor();
  // The text can appear before Koenig finishes attaching the editor.
  await staff.mouse.move(165, 25);
  await staff.getByTestId("editor-word-count").filter({ hasText: "6 words" }).waitFor();
  await staff.getByTestId("editor-title-input").press("Tab");
  await expect.poll(() => body.evaluate((node) => document.activeElement === node)).toBe(true);
  await staff.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  await expectCaretAtEnd(paragraph, "Saved paragraph");
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/stored-rendering-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

test("A title edit and publication keep earlier markup until the author edits the paragraph", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2712);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
      const reader = await openPage(browser, site.origin);
      const desktop = { width: 1280, height: 800 };
      await staff.setViewportSize(desktop);
      await reader.setViewportSize(desktop);
      staff.setDefaultTimeout(30000);
      const { email, name, site: blogTitle, title } = fixture;
      const password = randomUUID();
      await checkedAdminJson("Owner setup", 201, () =>
        staff.request.post(admin + "authentication/setup/", {
          data: { setup: [{ blogTitle, name, email, password }] },
        }),
      );
      const login = await staff.request.post(admin + "session/", {
        data: { username: email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff.request, site.origin);
      // Let Koenig serialize a real change before simulating an earlier renderer.
      const opening = fixture.body.slice(0, -1);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Draft", 201, () =>
        staff.request.post(admin + "posts/", {
          data: { posts: [{ title, lexical: content(opening).lexical }] },
        }),
      );
      const { id } = posts[0];
      expect(id).toMatch(/^[a-f0-9]{24}$/);
      const editorPath = `/ghost/#/editor/post/${id}/`;
      await staff.goto(editorPath);
      await focusParagraphEnd(staff, opening);
      await staff.keyboard.insertText(fixture.body.slice(-1));
      await staff.keyboard.press("ControlOrMeta+s");
      const path = "/ghost/api/admin/posts/" + id + "/";
      const read = async () => {
        const response = await staff.request.get(path, { params: { formats: "lexical,html" } });
        expect(response.status()).toBe(200);
        return (await response.json()).posts[0];
      };
      await expect.poll(async () => (await read()).html, { timeout: 30000 }).toBe(fixture.html);
      await staff.goto("/ghost/#/posts/");
      const original = await read();
      // Simulate an earlier renderer that made the opening paragraph bold.
      // Keep Koenig's own document and all timestamps intact.
      if ("fixtureSql" in site) {
        site.fixtureSql(`UPDATE posts SET html='${historical}' WHERE id='${id}'`);
      } else {
        await site.db.prepare("UPDATE posts SET html=? WHERE id=?").bind(historical, id).run();
      }
      expect((await read()).html).toBe(historical);
      await staff.goto(editorPath);
      const input = staff.getByTestId("editor-title-input");
      const paragraph = staff.getByTestId("editor-body").getByText(fixture.body, { exact: true });
      await paragraph.waitFor();
      await input.fill(revised);
      await input.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).title, { timeout: 10000 }).toBe(revised);
      const saved = await read();
      expect(saved.lexical).toBe(original.lexical);
      expect(saved.html, "Title-only save keeps the earlier paragraph").toBe(historical);
      await staff.reload();
      await paragraph.waitFor();
      expect(await input.inputValue()).toBe(revised);
      expect(await staff.getByTestId("editor-body").locator("p strong").count()).toBe(0);
      await capture(staff, "draft");
      await publish(staff, id);
      const published = await read();
      expect(published.lexical).toBe(original.lexical);
      expect(published.html, "Publication keeps the earlier paragraph").toBe(historical);
      const article = await reader.goto("/" + published.slug + "/");
      expect(article?.status()).toBe(200);
      const first = reader.locator(".gh-content > p").first();
      const observed = await first.evaluate((node) => node.outerHTML);
      const markup = changed ? observed.replace(/<\/?strong>/g, "") : observed;
      expect(markup, "Source preserves the earlier emphasis").toBe(historical);
      await capture(reader, "published");

      await staff.goto(editorPath);
      await focusParagraphEnd(staff, fixture.body);
      const addition = " Bring a lantern.";
      await staff.keyboard.type(addition);
      await staff.mouse.move(890, 35, { steps: 8 });
      const [update] = await Promise.all([
        staff.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === path &&
            response.request().method() === "PUT" &&
            response.request().postDataJSON()?.posts?.[0]?.lexical?.includes(addition),
        ),
        staff.getByRole("button", { name: "Update", exact: true }).click(),
      ]);
      expect(update.status()).toBe(200);
      const replacement = "<p>" + fixture.body + addition + "</p>";
      const edited = await read();
      expect(edited.html).toBe(replacement);
      expect(JSON.parse(edited.lexical).root.children[0].children[0].text).toBe(
        fixture.body + addition,
      );
      await reader.reload();
      expect(await first.evaluate((node) => node.outerHTML)).toBe(replacement);
      await capture(reader, "updated");
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
