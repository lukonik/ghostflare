import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const mobiledoc = JSON.stringify({
  version: "0.3.1",
  ghostVersion: "4.0",
  markups: [["strong"]],
  atoms: [],
  cards: [],
  sections: [
    [
      1,
      "p",
      [
        [0, [], 0, "The morning "],
        [0, [0], 1, "ferry"],
        [0, [], 0, " leaves at seven."],
      ],
    ],
  ],
});
const addition = " Bring a lantern.";
const revised = fixture.body + addition;
const html = "<p>The morning <strong>ferry</strong> leaves at seven. Bring a lantern.</p>";

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

test("Koenig preserves a converted Mobiledoc mark across editing, reopening and publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2722);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
      await staff.setViewportSize({ width: 1280, height: 800 });
      staff.setDefaultNavigationTimeout(30000);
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
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mobiledoc draft", 201, () =>
        staff.request.post(admin + "posts/", { data: { posts: [{ title, mobiledoc }] } }),
      );
      const { id } = posts[0];
      expect(posts[0]).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const body = staff.getByTestId("editor-body").getByRole("textbox").first();
      const paragraph = body.locator(":scope > p").first();
      async function checkEditor(text: string) {
        await paragraph.locator("strong").waitFor();
        expect(await paragraph.textContent()).toBe(text);
        expect(await paragraph.locator("strong").allTextContents()).toEqual(["ferry"]);
      }
      await checkEditor(fixture.body);
      await staff.mouse.move(165, 25);
      await staff.getByTestId("editor-word-count").filter({ hasText: "6 words" }).waitFor();
      await staff.getByTestId("editor-title-input").press("Tab");
      await expect.poll(() => body.evaluate((node) => document.activeElement === node)).toBe(true);
      await staff.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
      await expectCaretAtEnd(paragraph, "Converted paragraph");
      await staff.keyboard.insertText(addition);
      await staff.keyboard.press("ControlOrMeta+s");
      const path = admin + "posts/" + id + "/";
      async function readDraft() {
        const saved = await checkedAdminJson<{ posts: AdminPost[] }>(
          "Read revised draft",
          200,
          () => staff.request.get(path, { params: { formats: "mobiledoc,lexical,html" } }),
        );
        return saved.posts[0];
      }
      await expect.poll(async () => (await readDraft()).html, { timeout: 15000 }).toBe(html);
      const saved = await readDraft();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null });
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        {
          type: "paragraph",
          children: [
            { text: "The morning ", format: 0 },
            { text: "ferry", format: 1 },
            { text: " leaves at seven." + addition, format: 0 },
          ],
        },
      ]);
      await staff.reload();
      await checkEditor(revised);
      await capture(staff, "reopened");
      await publish(staff, id);
      const reader = await openPage(browser, site.origin);
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const article = reader.locator(".gh-content > p").first();
      expect(await article.innerText()).toBe(revised);
      const rendered = await article.evaluate((element) => element.outerHTML);
      const observed = changed ? rendered.replace(/<\/?strong>/g, "") : rendered;
      expect(observed, "Published paragraph retains the converted emphasis").toBe(html);
      await capture(reader, "published");
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
