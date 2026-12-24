import { readFileSync } from "node:fs";
import type { Page } from "playwright";
import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { editorCard, video } from "../media-fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const poster = {
  name: "Dock.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};
const original = {
  version: 1,
  fileName: video.name,
  mimeType: video.mimeType,
  width: 160,
  height: 90,
  duration: 3,
  caption: "Morning <em>ferry</em>",
};
const addition = " at sunrise.";
const closing = "Board at the east dock.";

function body(src: string, thumbnailSrc: string) {
  return JSON.stringify({
    version: "0.3.1",
    ghostVersion: "4.0",
    markups: [],
    atoms: [],
    cards: [["video", { ...original, src, thumbnailSrc }]],
    sections: [
      [1, "p", [[0, [], 0, fixture.body]]],
      [10, 0],
      [1, "p", [[0, [], 0, closing]]],
    ],
  });
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-video-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig edits a converted Mobiledoc video caption and readers can play the published clip", async () => {
  await withMemberPublication(
    async ({ page: staff, openViewer, origin, password }) => {
      await staff.setViewportSize({ width: 1280, height: 800 });
      staff.setDefaultNavigationTimeout(30000);
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff.request, origin);
      const { media } = await checkedAdminJson<{ media: { url: string; thumbnail_url: string }[] }>(
        "Upload video and poster",
        201,
        () =>
          staff.request.post(admin + "media/upload/", {
            multipart: { file: video, thumbnail: poster },
          }),
      );
      const upload = new URL(media[0].url, origin);
      const thumbnail = new URL(media[0].thumbnail_url, origin);
      expect([upload.origin, thumbnail.origin]).toEqual([origin, origin]);
      const mobiledoc = body(upload.pathname, thumbnail.pathname);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mobiledoc draft", 201, () =>
        staff.request.post(admin + "posts/", {
          data: { posts: [{ title: fixture.title, mobiledoc }] },
        }),
      );
      const { id } = posts[0];
      async function read() {
        const result = await checkedAdminJson<{ posts: AdminPost[] }>("Read video post", 200, () =>
          staff.request.get(admin + "posts/" + id + "/", {
            params: { formats: "mobiledoc,lexical,html" },
          }),
        );
        return result.posts[0];
      }
      const draft = await read();
      expect(draft).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      const converted = {
        type: "video",
        ...original,
        src: upload.href,
        thumbnailSrc: thumbnail.href,
      };
      expect(JSON.parse(draft.lexical ?? "").root.children[1]).toEqual(converted);
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = editorCard(staff, "video");
      const caption = card.getByTestId("video-card-caption").locator("[contenteditable]");
      async function checkEditor(suffix = "") {
        const image = card.getByAltText("Video thumbnail");
        expect(await image.getAttribute("src")).toBe(thumbnail.href);
        await image.evaluate((node: HTMLImageElement) => node.decode());
        expect(await caption.locator("em").innerText()).toBe("ferry" + suffix);
        expect((await caption.innerText()).trim()).toBe("Morning ferry" + suffix);
      }
      await checkEditor();
      await caption.click();
      await caption.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
      await expectCaretAtEnd(caption, "Video caption");
      await staff.keyboard.insertText(addition);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).html, { timeout: 15000 }).toContain(addition);
      const saved = await read();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null });
      const revised =
        '<p><span style="white-space: pre-wrap;">Morning </span><i><em class="italic" style="white-space: pre-wrap;">ferry at sunrise.</em></i></p>';
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        { ...converted, caption: revised },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      await staff.reload();
      await checkEditor(addition);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      expect(await read()).toMatchObject({
        status: "published",
        html: saved.html,
      });
      const reader = await openViewer();
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const player = reader.locator(".gh-content .kg-video-card");
      expect(await player.locator("figcaption").innerText()).toBe("Morning ferry" + addition);
      expect(await player.locator("figcaption em").innerText()).toBe("ferry" + addition);
      const clip = player.locator("video");
      expect(await clip.getAttribute("src")).toBe(upload.href);
      const artwork = await player.getAttribute("data-kg-thumbnail");
      expect(
        changed ? thumbnail.pathname : artwork,
        "Published video retains the absolute poster URL",
      ).toBe(thumbnail.href);
      expect(await clip.evaluate((node) => getComputedStyle(node).backgroundImage)).toContain(
        thumbnail.href,
      );
      await expect
        .poll(() => clip.evaluate((node: HTMLVideoElement) => [node.videoWidth, node.videoHeight]))
        .toEqual([160, 90]);
      await capture(reader, "published");
      await player.locator(".kg-video-large-play-icon").click();
      await expect
        .poll(() => clip.evaluate((node: HTMLVideoElement) => node.currentTime))
        .toBeGreaterThan(0.15);
      await player.getByRole("button", { name: "Pause video" }).click();
      expect(await clip.evaluate((node: HTMLVideoElement) => [node.paused, node.error])).toEqual([
        true,
        null,
      ]);
    },
    { port: 2779 },
  );
});
