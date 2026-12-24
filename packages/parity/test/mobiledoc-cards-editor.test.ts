import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const sample = {
  code: "const departure = 7;",
  language: "javascript",
  caption: "Morning departure",
};
const mobiledoc = JSON.stringify({
  version: "0.3.1",
  ghostVersion: "4.0",
  markups: [],
  atoms: [],
  cards: [
    ["code", sample],
    ["hr", {}],
  ],
  sections: [
    [1, "p", [[0, [], 0, fixture.body]]],
    [10, 0],
    [10, 1],
    [1, "p", [[0, [], 0, "Board at the east dock."]]],
  ],
});
const revision = "const boarding = departure < 8 && ready;";
const html =
  fixture.html +
  '<figure class="kg-card kg-code-card"><pre><code class="language-javascript">' +
  "const boarding = departure &lt; 8 &amp;&amp; ready;</code></pre>" +
  '<figcaption><p><span style="white-space: pre-wrap;">Morning departure</span></p></figcaption></figure><hr><p>Board at the east dock.</p>';

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-cards-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig preserves Mobiledoc code and divider cards across editing, reopening and publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2732);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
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
      const editor = staff.getByTestId("editor-body");
      const card = editor.locator('[data-kg-card="codeblock"]');
      const code = card.locator("pre > code.language-javascript");
      const caption = card.getByTestId("codeblock-caption").locator("[contenteditable]");
      const divider = editor.locator('[data-kg-card="horizontalrule"] hr');
      async function checkEditor(expectedCode: string) {
        await code.waitFor();
        expect(await code.textContent()).toBe(expectedCode);
        expect((await caption.innerText()).trim()).toBe(sample.caption);
        expect(await divider.isVisible()).toBe(true);
      }
      await checkEditor(sample.code);
      await card.locator("pre").click();
      await card.getByTestId("edit-code-card").click();
      const input = card.locator('.cm-content[contenteditable="true"]');
      await input.press("ControlOrMeta+a");
      await staff.keyboard.insertText(revision);
      await input.press("Escape");
      await staff.getByTestId("editor-title-input").click();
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
        { type: "paragraph", children: [{ text: fixture.body }] },
        { type: "codeblock", version: 1, language: sample.language, code: revision },
        { type: "horizontalrule", version: 1 },
        { type: "paragraph", children: [{ text: "Board at the east dock." }] },
      ]);
      await staff.reload();
      await checkEditor(revision);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      const reader = await openPage(browser, site.origin);
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const article = reader.locator(".gh-content");
      expect(await article.locator("figure > pre > code.language-javascript").textContent()).toBe(
        revision,
      );
      expect(await article.locator("figure > figcaption").innerText()).toBe(sample.caption);
      expect(await article.locator(":scope > hr").isVisible()).toBe(true);
      const rendered = await article
        .locator(":scope > *")
        .evaluateAll((nodes) => nodes.map((node) => node.outerHTML).join(""));
      const observed = changed ? rendered.replace("<hr>", "") : rendered;
      expect(observed, "Published article retains the converted divider after the code card").toBe(
        html,
      );
      await capture(reader, "published");
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
