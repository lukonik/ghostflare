import type { Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { createDraft, expectCaretAtEnd } from "../browser";
import { fixture } from "../fixture";
import { audio, video as crossing, insertCard } from "../media-fixture";
import { admin, withMailPublication, worker } from "../member-helpers";

const video = { ...crossing, name: "trip.mp4" };
const changed = import.meta.env.MODE === "changed";

function mediaNode(lexical: string, kind: "audio" | "video") {
  const { root } = JSON.parse(lexical);
  const children: {
    type: string;
    src?: string;
    thumbnailSrc?: string;
    customThumbnailSrc?: string;
  }[] = root.children;
  return children.find(({ type }) => type === kind);
}

async function checkObject(url: string, bytes: Buffer, label: string, alter = false) {
  const response = await fetch(url, { redirect: "manual", cache: "no-store" });
  expect(response.status, label).toBe(200);
  const actual = Buffer.from(await response.arrayBuffer());
  const observed = alter ? actual.subarray(0, -1) : actual;
  expect.soft(observed.equals(bytes), label).toBe(true);
}

async function captureCard(page: Page, card: Locator, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await card.screenshot({
    path: `test-results/media-recovery/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

function videoTransfer(page: Page, name: string) {
  return page.evaluateHandle(
    ({ bytes, name, mimeType }) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(bytes)], name, { type: mimeType }));
      return data;
    },
    { bytes: Array.from(video.buffer), name, mimeType: video.mimeType },
  );
}

async function holdVideoFrame(page: Page) {
  // Hold the local JPEG only, before Koenig calls the network uploader.
  await page.evaluate(() => {
    delete document.documentElement.dataset.frame;
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      HTMLCanvasElement.prototype.toBlob = original;
      document.addEventListener(
        "release-frame",
        () =>
          original.call(
            this,
            (blob) => {
              callback(blob);
              document.documentElement.dataset.frame = "released";
            },
            type,
            quality,
          ),
        { once: true },
      );
      document.documentElement.dataset.frame = "waiting";
    };
  });
}

async function expectVideoGuard(page: Page) {
  await page.locator('html[data-frame="waiting"]').waitFor({ state: "attached" });
  expect(await page.getByTestId("editor-status").innerText()).toContain("Uploading video");
  for (const name of ["Publish", "Preview"]) {
    expect(await page.getByRole("button", { name, exact: true }).isDisabled()).toBe(true);
  }
}

async function releaseVideoFrame(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event("release-frame")));
  await page.locator('html[data-frame="released"]').waitFor({ state: "attached" });
}

test("Recover a draft after unreadable audio and a failed video thumbnail", async () => {
  await withMailPublication(
    async ({ page, origin }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const id = await createDraft(page, origin);
      const read = async () =>
        (await (await page.request.get(admin + "posts/" + id + "/?formats=lexical,html")).json())
          .posts[0];
      await expect.poll(async () => (await read()).html, { timeout: 10000 }).toBe(fixture.html);
      const save = async (title: string) => {
        const input = page.getByTestId("editor-title-input");
        await input.fill(title);
        await input.press("ControlOrMeta+s");
        await expect.poll(async () => (await read()).title, { timeout: 10000 }).toBe(title);
        return read();
      };
      const editor = page.getByTestId("editor-body");
      await editor.getByText(fixture.body, { exact: true }).click();
      await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
      await expectCaretAtEnd(editor.locator("p").last(), "Draft");
      await page.keyboard.press("Enter");
      await page.keyboard.insertText("Watch the harbor.");
      const track = await insertCard(page, "audio", fixture.body);
      const sound = track.locator('input[name="audio-input"]');
      const damaged = { ...audio, name: "short.wav", buffer: audio.buffer.subarray(0, 8) };
      const media = origin + admin + "media/upload/";
      const waitForUpload = (url: string, method: "POST" | "PUT", timeout = 10000) =>
        page.waitForResponse(
          (response) => response.url() === url && response.request().method() === method,
          { timeout },
        );
      // Ghost accepts the MIME and extension. The corrupt object survives, but
      // Koenig cannot read its duration. Keep checking video on the old Worker,
      // which fails the audio expectation without making an upload request.
      const [unreadable] = await Promise.all([
        waitForUpload(media, "POST", 5000).catch((error: unknown) => {
          if (error instanceof Error && error.name === "TimeoutError") return undefined;
          throw error;
        }),
        sound.setInputFiles(damaged),
      ]);
      expect.soft(unreadable?.status(), "Unreadable WAV upload status").toBe(201);
      const damagedUrl: string | undefined =
        unreadable?.status() === 201 ? (await unreadable.json()).media[0].url : undefined;
      if (unreadable?.status() === 201) assert(damagedUrl, "Unreadable WAV object URL");
      if (damagedUrl)
        await checkObject(damagedUrl, damaged.buffer, "Unreadable WAV bytes after upload", changed);
      await sound.waitFor({ state: "attached" });
      expect
        .soft(await track.getByTestId("audio-upload-errors").count(), "Unreadable WAV picker")
        .toBe(0);
      await captureCard(page, track, "unreadable-audio");
      const failed = await save("Broken recording");
      expect(mediaNode(failed.lexical, "audio")?.src || "").toBe("");
      expect(failed.html).not.toContain("<audio");
      expect(failed.lexical).not.toMatch(/short\.wav|blob:/);
      const [accepted] = await Promise.all([
        waitForUpload(media, "POST"),
        sound.setInputFiles(audio),
      ]);
      expect(accepted.status()).toBe(201);
      const trackUrl = (await accepted.json()).media[0].url;
      await checkObject(trackUrl, audio.buffer, "Replacement WAV bytes");
      await track.getByTestId("audio-card-populated").waitFor();
      const recovered = await save("Recovered recording");
      expect(mediaNode(recovered.lexical, "audio")?.src).toBe(trackUrl);
      expect(recovered.html).toContain(trackUrl);
      await page.reload();
      await track.getByTestId("audio-card-populated").waitFor();

      const card = await insertCard(page, "video", "Watch the harbor.");
      const input = card.locator('input[type="file"]');
      const thumbnail = origin + admin + "media/thumbnail/upload/";
      await page.route(
        thumbnail,
        (route) =>
          route.fulfill({
            status: 415,
            json: {
              errors: [
                { type: "UnsupportedMediaTypeError", message: "Please select a valid image." },
              ],
            },
          }),
        { times: 1 },
      );
      if (worker) await holdVideoFrame(page);
      const uploaded = waitForUpload(media, "POST");
      const refused = waitForUpload(thumbnail, "PUT");
      await input.setInputFiles(video);
      if (worker) {
        await expectVideoGuard(page);
        await releaseVideoFrame(page);
      }
      const original = await uploaded;
      expect(original.status()).toBe(201);
      expect((await refused).status()).toBe(415);
      const firstUrl = (await original.json()).media[0].url;
      await checkObject(firstUrl, video.buffer, "Original video bytes after failed thumbnail");
      expect
        .soft(await card.getByTestId("media-placeholder-errors").innerText())
        .toBe("Request contains an unknown or unsupported file type.");
      await captureCard(page, card, "failed-thumbnail");
      const partial = await save("Failed thumbnail");
      expect(partial.html).toContain(trackUrl);
      const firstNode = mediaNode(partial.lexical, "video");
      expect.soft(changed ? "" : firstNode?.src, "Video source in saved Lexical").toBe(firstUrl);
      const rendered = await page.evaluate((html: string) => {
        const document = new DOMParser().parseFromString(html, "text/html");
        const card = document.querySelector(".kg-video-card");
        return {
          src: card?.querySelector("video")?.getAttribute("src"),
          thumbnail: card?.getAttribute("data-kg-thumbnail"),
          customThumbnail: card?.getAttribute("data-kg-custom-thumbnail"),
        };
      }, partial.html);
      expect.soft(rendered, "Rendered video without a generated thumbnail").toEqual({
        src: firstUrl,
        thumbnail: "",
        customThumbnail: "",
      });
      expect.soft(firstNode?.thumbnailSrc || "").toBe("");
      expect.soft(firstNode?.customThumbnailSrc || "").toBe("");
      const retry = async () => {
        if (!worker) return input.setInputFiles({ ...video, name: "retry.mp4" });
        await holdVideoFrame(page);
        const dataTransfer = await videoTransfer(page, "retry.mp4");
        try {
          const placeholder = card.getByTestId("media-placeholder");
          await placeholder.dispatchEvent("dragenter", { dataTransfer });
          await card.locator('[data-kg-card-drag-text="true"]').waitFor();
          await card.getByTestId("media-placeholder-errors").waitFor({ state: "hidden" });
          await placeholder.dispatchEvent("drop", { dataTransfer });
          await expectVideoGuard(page);
          await releaseVideoFrame(page);
        } finally {
          await dataTransfer.dispose();
        }
      };
      const [retried, poster] = await Promise.all([
        waitForUpload(media, "POST"),
        waitForUpload(thumbnail, "PUT"),
        retry(),
      ]);
      expect(retried.status()).toBe(201);
      expect(poster.status()).toBe(200);
      const posterUrl = (await poster.json()).media[0].url;
      const clipUrl = (await retried.json()).media[0].url;
      expect(clipUrl).not.toBe(firstUrl);
      await checkObject(clipUrl, video.buffer, "Replacement video bytes");
      await expect
        .poll(() => card.getByAltText("Video thumbnail").getAttribute("src"))
        .toBe(posterUrl);
      const saved = await save("Ready to sail");
      for (const url of [posterUrl, clipUrl, trackUrl]) expect(saved.html).toContain(url);
      expect(mediaNode(saved.lexical, "audio")?.src).toBe(trackUrl);
      expect(mediaNode(saved.lexical, "video")).toMatchObject({
        src: clipUrl,
        thumbnailSrc: posterUrl,
      });
      expect(saved.lexical).not.toContain(firstUrl);
      expect(await page.getByRole("button", { name: "Publish", exact: true }).isEnabled()).toBe(
        true,
      );
      await page.reload();
      await track.getByTestId("audio-card-populated").waitFor();
      expect(await card.getByAltText("Video thumbnail").getAttribute("src")).toBe(posterUrl);
      await card
        .getByAltText("Video thumbnail")
        .evaluate((image: HTMLImageElement) => image.decode());
      await captureCard(page, track, "reopened-audio");
      await captureCard(page, card, "reopened-video");
      if (damagedUrl)
        await checkObject(damagedUrl, damaged.buffer, "Unreadable WAV bytes after replacement");
      await checkObject(firstUrl, video.buffer, "Original video bytes after replacement");
      if (worker) {
        await page.getByRole("button", { name: "Preview", exact: true }).click();
        const frame = page.frameLocator('iframe[src*="/p/"]').first();
        for (const kind of ["audio", "video"]) {
          const player = frame.locator(kind + "[controls]");
          await player.waitFor();
          await expect
            .poll(() => player.evaluate((element: HTMLMediaElement) => element.duration), {
              timeout: 8000,
            })
            .toBeGreaterThan(2.8);
        }
      }
    },
    { port: 2450 },
  );
});

test.skipIf(!worker)("Cancel a pasted video while Koenig decodes its thumbnail", async () => {
  await withMailPublication(async ({ page, origin }) => {
    const id = await createDraft(page, origin);
    const read = async () =>
      (await (await page.request.get(admin + "posts/" + id + "/?formats=lexical,html")).json())
        .posts[0];
    await expect.poll(async () => (await read()).html, { timeout: 10000 }).toBe(fixture.html);
    const uploads: string[] = [];
    page.on("request", (request) => {
      if (request.url().startsWith(origin + admin + "media/")) uploads.push(request.method());
    });

    await holdVideoFrame(page);
    const data = await videoTransfer(page, "discarded.mp4");
    try {
      const editor = page.getByTestId("editor-body");
      await editor.getByText(fixture.body, { exact: true }).click();
      await page.keyboard.press("ControlOrMeta+End");
      await editor.locator("[data-lexical-editor]").evaluate((element, clipboardData) => {
        element.dispatchEvent(
          new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
        );
      }, data);
      const card = editor.locator('[data-kg-card="video"]');
      await card.waitFor();
      await expectVideoGuard(page);
      await card.click();
      await expect.poll(() => card.getAttribute("data-kg-card-selected")).toBe("true");
      await page.keyboard.press("Backspace");
      await card.waitFor({ state: "detached" });
      await expect
        .poll(() => page.getByRole("button", { name: "Publish", exact: true }).isEnabled())
        .toBe(true);
      await releaseVideoFrame(page);

      const title = page.getByTestId("editor-title-input");
      await title.fill("Canceled video");
      await title.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).title).toBe("Canceled video");
      const post = await read();
      expect(post.html).toBe(fixture.html);
      expect(post.lexical).not.toMatch(/discarded\.mp4|blob:/);
      expect(uploads).toEqual([]);
    } finally {
      await data.dispose();
    }
  });
});
