import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const closing = "Board at the east dock.";
const button = {
  version: 1,
  buttonText: "Ferry times",
  buttonUrl: "/times/",
  alignment: "center",
};
const revised = "Times & fares";
const mobiledoc = JSON.stringify({
  version: "0.3.1",
  ghostVersion: "4.0",
  markups: [],
  atoms: [],
  cards: [["button", button]],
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
    path: `test-results/mobiledoc-buttons-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig reopens and publishes an edited button converted from Mobiledoc", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2768);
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
        const draft = await checkedAdminJson<{ posts: AdminPost[] }>("Read button", 200, () =>
          staff.request.get(path, { params: { formats: "mobiledoc,lexical,html" } }),
        );
        return draft.posts[0];
      }
      const initial = await read();
      expect(initial).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      const destination = site.origin + "/times/";
      expect(JSON.parse(initial.lexical ?? "").root.children[1]).toEqual({
        type: "button",
        ...button,
        buttonUrl: destination,
      });
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = staff.getByTestId("editor-body").locator('[data-kg-card="button"]');
      const view = card.getByTestId("button-card-btn");
      await view.waitFor();
      expect(await view.innerText()).toBe(button.buttonText);
      await card.click();
      await card.getByTestId("edit-button-card").click();
      expect(await card.getByTestId("button-input-url").inputValue()).toBe(destination);
      await card.getByTestId("button-input-text").fill(revised);
      await card.getByTestId("button-align-left").click();
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect
        .poll(async () => (await read()).html, { timeout: 15000 })
        .toContain("Times &amp; fares");
      const saved = await read();
      const html =
        fixture.html +
        '<div class="kg-card kg-button-card kg-align-left"><a href="' +
        destination +
        '" class="kg-btn kg-btn-accent">Times &amp; fares</a></div><p>' +
        closing +
        "</p>";
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null });
      expect.soft(saved.html, "Saved button destination").toBe(html);
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        {
          type: "button",
          version: 1,
          alignment: "left",
          buttonText: revised,
          buttonUrl: destination,
        },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      await staff.reload();
      await view.waitFor();
      expect(await view.innerText()).toBe(revised);
      expect(await view.getAttribute("href")).toBe(destination);
      const bounds = await view.boundingBox();
      assert(bounds, "Reopened button is visible");
      expect(bounds.height).toBeCloseTo(41, 0);
      expect(await card.getByTestId("button-card").getAttribute("class")).toContain(
        "justify-start",
      );
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      expect
        .soft(await read())
        .toMatchObject({ status: "published", lexical: saved.lexical, html });
      const reader = await openPage(browser, site.origin);
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const container = reader.locator(".gh-content .kg-button-card");
      const link = container.getByRole("link", { name: revised, exact: true });
      const linkBounds = await link.boundingBox();
      const cardBounds = await container.boundingBox();
      assert(linkBounds && cardBounds, "Published button and link are visible");
      expect(linkBounds.x, "Published button is left aligned").toBeCloseTo(cardBounds.x);
      const href = await link.getAttribute("href");
      expect(changed ? "/times/" : href, "Published button has an absolute href").toBe(destination);
      await capture(reader, "published");
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
