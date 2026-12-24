import type { Page } from "playwright";
import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { publish } from "../browser";
import { fixture } from "../fixture";
import { audio, editorCard } from "../media-fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const original = {
  version: 1,
  mimeType: audio.mimeType,
  title: "Harbor signal",
  duration: 3,
};
const revised = "Harbor signal & bells";
const closing = "Board at the east dock.";

function body(src: string) {
  return JSON.stringify({
    version: "0.3.1",
    ghostVersion: "4.0",
    markups: [],
    atoms: [],
    cards: [["audio", { ...original, src }]],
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
    path: `test-results/mobiledoc-audio-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig edits a converted Mobiledoc audio card and readers can play the recording", async () => {
  await withMemberPublication(
    async ({ page: staff, openViewer, origin, password }) => {
      await staff.setViewportSize({ width: 1280, height: 720 });
      staff.setDefaultNavigationTimeout(30000);
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff.request, origin);
      const { media } = await checkedAdminJson<{ media: { url: string }[] }>(
        "Upload audio",
        201,
        () => staff.request.post(admin + "media/upload/", { multipart: { file: audio } }),
      );
      const upload = new URL(media[0].url, origin);
      expect(upload.origin).toBe(origin);
      const mobiledoc = body(upload.pathname);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mobiledoc draft", 201, () =>
        staff.request.post(admin + "posts/", {
          data: { posts: [{ title: fixture.title, mobiledoc }] },
        }),
      );
      const { id } = posts[0];
      const path = admin + "posts/" + id + "/";
      async function read() {
        const result = await checkedAdminJson<{ posts: AdminPost[] }>("Read audio draft", 200, () =>
          staff.request.get(path, { params: { formats: "mobiledoc,lexical,html" } }),
        );
        return result.posts[0];
      }
      const draft = await read();
      expect(draft).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      const converted = { type: "audio", ...original, src: upload.href };
      expect(JSON.parse(draft.lexical ?? "").root.children[1]).toEqual(converted);
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = editorCard(staff, "audio");
      const title = card.getByTestId("audio-title");
      async function checkEditor(label: string) {
        expect(await title.inputValue()).toBe(label);
        expect(await card.getByTestId("media-duration").innerText()).toBe("0:03");
      }
      await checkEditor(original.title);
      await card.click();
      await staff.locator('[data-kg-card-toolbar="audio"] button[aria-label="Edit"]').click();
      await title.fill(revised);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect
        .poll(async () => (await read()).html, { timeout: 15000 })
        .toContain("Harbor signal &amp; bells");
      const saved = await read();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null });
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        { ...converted, title: revised },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      await staff.reload();
      await checkEditor(revised);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      expect(await read()).toMatchObject({
        status: "published",
        lexical: saved.lexical,
        html: saved.html,
      });
      const reader = await openViewer();
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const player = reader.locator(".gh-content .kg-audio-card");
      expect(await player.locator(".kg-audio-title").innerText()).toBe(revised);
      const track = player.locator("audio");
      const src = await track.getAttribute("src");
      expect(changed ? upload.pathname : src, "Published recording has an absolute source").toBe(
        upload.href,
      );
      await expect
        .poll(() => track.evaluate((element: HTMLAudioElement) => element.duration))
        .toBeCloseTo(3);
      const volume = player.locator(".kg-audio-volume-slider");
      const level = () => track.evaluate((element: HTMLAudioElement) => element.volume);
      expect(await volume.inputValue()).toBe("100");
      expect(await level()).toBe(1);
      await capture(reader, "published");
      // Use the reader's control. Direct changes to the media element
      // don't update the volume slider on the reference site.
      await volume.press("Home");
      expect(await volume.inputValue()).toBe("0");
      await expect.poll(level).toBe(0);
      await capture(reader, "quiet");
      await player.getByRole("button", { name: "Play audio" }).click();
      await expect
        .poll(() => track.evaluate((element: HTMLAudioElement) => element.currentTime))
        .toBeGreaterThan(0.15);
      await player.getByRole("button", { name: "Pause audio" }).click();
      expect(
        await track.evaluate((element: HTMLAudioElement) => [element.paused, element.error]),
      ).toEqual([true, null]);
    },
    { port: 2775 },
  );
});
