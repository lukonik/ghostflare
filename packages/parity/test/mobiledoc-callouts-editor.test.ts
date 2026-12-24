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
const closing = "Board at the east dock.";
const addition = " Check the tide.";
const mobiledoc = JSON.stringify({
  version: "0.3.1",
  ghostVersion: "4.0",
  markups: [],
  atoms: [],
  cards: [
    [
      "callout",
      {
        version: 1,
        backgroundColor: "rgba(0, 0, 0, 0.05)",
        calloutText: "<strong>Bring</strong> a lantern.",
      },
    ],
  ],
  sections: [
    [1, "p", [[0, [], 0, fixture.body]]],
    [10, 0],
    [1, "p", [[0, [], 0, closing]]],
  ],
});

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-callouts-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig reopens and publishes an edited white callout converted from Mobiledoc", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2766);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
      await staff.setViewportSize({ width: 1280, height: 720 });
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
      const path = admin + "posts/" + id + "/";
      async function read() {
        const draft = await checkedAdminJson<{ posts: AdminPost[] }>("Read callout", 200, () =>
          staff.request.get(path, { params: { formats: "mobiledoc,lexical,html" } }),
        );
        return draft.posts[0];
      }
      const initial = await read();
      expect(initial).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      expect(JSON.parse(initial.lexical ?? "").root.children[1]).toEqual({
        type: "callout",
        version: 1,
        backgroundColor: "white",
        calloutText: "<strong>Bring</strong> a lantern.",
      });
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = staff.getByTestId("editor-body").locator('[data-kg-card="callout"]');
      async function checkEditor(suffix = "") {
        const view = card.getByTestId("callout-bg-white");
        await view.waitFor();
        expect(await view.getByTestId("emoji-picker-button").innerText()).toBe("💡");
        expect((await view.locator("[contenteditable]").innerText()).trim()).toBe(
          "Bring a lantern." + suffix,
        );
        expect(await view.locator("strong").innerText()).toBe("Bring");
      }
      await checkEditor();
      await card.click();
      await card.getByTestId("edit-callout-card").click();
      const line = card.locator('[contenteditable="true"]');
      await line.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
      await expectCaretAtEnd(line, "Converted callout");
      await staff.keyboard.insertText(addition);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).html, { timeout: 15000 }).toContain(addition);
      const saved = await read();
      const bold = '<b><strong style="white-space: pre-wrap;">Bring</strong></b>';
      const revised =
        "<p>" +
        bold +
        '<span style="white-space: pre-wrap;"> a lantern.' +
        addition +
        "</span></p>";
      const html =
        fixture.html +
        '<div class="kg-card kg-callout-card kg-callout-card-white"><div class="kg-callout-emoji">💡</div>' +
        '<div class="kg-callout-text">' +
        bold +
        " a lantern." +
        addition +
        "</div></div><p>" +
        closing +
        "</p>";
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null, html });
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        {
          type: "callout",
          version: 1,
          backgroundColor: "white",
          calloutEmoji: "💡",
          calloutText: revised,
        },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      await staff.reload();
      await checkEditor(addition);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      expect(await read()).toMatchObject({ status: "published", lexical: saved.lexical, html });
      const reader = await openPage(browser, site.origin);
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const article = reader.locator(".gh-content");
      const metrics = await article.locator(".kg-callout-card").evaluate((node) => {
        const style = getComputedStyle(node);
        return [style.backgroundColor, style.boxShadow, style.padding, style.borderRadius];
      });
      expect
        .soft(metrics, "Source white callout")
        .toEqual([
          "rgba(0, 0, 0, 0)",
          "rgba(124, 139, 154, 0.2) 0px 0px 0px 1px inset",
          "20.4px 27.2px",
          "4.25px",
        ]);
      const rendered = await article
        .locator(":scope > *")
        .evaluateAll((nodes) => nodes.map((node) => node.outerHTML).join(""));
      const observed = changed ? rendered.replace(addition, "") : rendered;
      expect(observed, "Published callout retains the edited text and bold formatting").toBe(html);
      await capture(reader, "published");
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
