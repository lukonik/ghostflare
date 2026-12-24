import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, type Locator, type Page } from "playwright";
import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const image = {
  name: "Dock.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};
const description = "Passengers waiting at the dock";
const initial = "Morning ferry";
const addition = " before sunrise.";
const closing = "Board at the east dock.";

function body(src: string) {
  return JSON.stringify({
    version: "0.3.1",
    ghostVersion: "4.0",
    markups: [],
    atoms: [],
    cards: [
      [
        "image",
        {
          version: 1,
          src,
          width: 288,
          height: 112,
          alt: description,
          caption: "Morning <em>ferry</em>",
          cardWidth: "regular",
        },
      ],
    ],
    sections: [
      [1, "p", [[0, [], 0, fixture.body]]],
      [10, 0],
      [1, "p", [[0, [], 0, closing]]],
    ],
  });
}

async function checkImage(image: Locator, src: string) {
  await image.waitFor();
  expect(await image.getAttribute("src")).toBe(src);
  expect(await image.getAttribute("alt")).toBe(description);
  expect(
    await image.evaluate(async (node: HTMLImageElement) => {
      await node.decode();
      return [node.naturalWidth, node.naturalHeight];
    }),
  ).toEqual([288, 112]);
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-images-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig edits a converted Mobiledoc image caption and publishes its formatting and upload", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2764);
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
      const { images } = await checkedAdminJson<{ images: { url: string }[] }>(
        "Upload image",
        201,
        () => staff.request.post(admin + "images/upload/", { multipart: { file: image } }),
      );
      const src = images[0].url;
      expect(new URL(src).origin).toBe(site.origin);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mobiledoc draft", 201, () =>
        staff.request.post(admin + "posts/", {
          data: { posts: [{ title, mobiledoc: body(src) }] },
        }),
      );
      const { id } = posts[0];
      expect(posts[0]).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const editor = staff.getByTestId("editor-body");
      const card = editor.locator('[data-kg-card="image"]');
      const caption = card.getByTestId("image-caption-editor").locator("[contenteditable]");
      async function checkEditor(suffix = "") {
        await checkImage(card.getByTestId("image-card-populated"), src);
        await caption.locator("em").waitFor();
        expect((await caption.innerText()).trim()).toBe(initial + suffix);
        expect(await caption.locator("em").innerText()).toBe("ferry" + suffix);
      }
      await checkEditor();
      await caption.click();
      await caption.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
      await expectCaretAtEnd(caption, "Image caption");
      await staff.keyboard.insertText(addition);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      async function readDraft() {
        const saved = await checkedAdminJson<{ posts: AdminPost[] }>(
          "Read revised draft",
          200,
          () =>
            staff.request.get(admin + "posts/" + id + "/", {
              params: { formats: "mobiledoc,lexical,html" },
            }),
        );
        return saved.posts[0];
      }
      await expect
        .poll(async () => (await readDraft()).html, { timeout: 15000 })
        .toContain(addition);
      const saved = await readDraft();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null });
      const revised =
        '<span style="white-space: pre-wrap;">Morning </span><i><em class="italic" style="white-space: pre-wrap;">ferry before sunrise.</em></i>';
      const html =
        fixture.html +
        '<figure class="kg-card kg-image-card kg-card-hascaption"><img src="' +
        src +
        '" class="kg-image" alt="' +
        description +
        '" loading="lazy" width="288" height="112"><figcaption>' +
        revised +
        "</figcaption></figure><p>" +
        closing +
        "</p>";
      expect(saved.html).toBe(html);
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        {
          type: "image",
          version: 1,
          src,
          alt: description,
          width: 288,
          height: 112,
          caption: revised,
        },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      await staff.reload();
      await checkEditor(addition);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      const reader = await openPage(browser, site.origin);
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const article = reader.locator(".gh-content");
      await checkImage(article.locator("figure.kg-image-card > img.kg-image"), src);
      expect(await article.locator("figure > figcaption").innerText()).toBe(initial + addition);
      const metrics = await article.locator("figure > figcaption").evaluate((node) => {
        const style = getComputedStyle(node);
        const next = node.parentElement!.nextElementSibling!;
        return [style.textAlign, style.fontSize, style.marginTop, getComputedStyle(next).marginTop];
      });
      expect
        .soft(metrics, "Source image caption and next paragraph")
        .toEqual(["center", "14px", "12px", "48px"]);
      const rendered = await article
        .locator(":scope > *")
        .evaluateAll((nodes) => nodes.map((node) => node.outerHTML).join(""));
      const observed = changed ? rendered.replace(addition, "") : rendered;
      expect(observed, "Published image retains the revised caption").toBe(html);
      await capture(reader, "published");
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
