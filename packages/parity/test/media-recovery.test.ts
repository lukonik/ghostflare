import type { Page } from "playwright";
import { expect, test } from "vitest";
import { createDraft } from "../browser";
import { fixture } from "../fixture";
import { audio, video as crossing, insertCard } from "../media-fixture";
import { admin, withMailPublication, worker } from "../member-helpers";

const video = { ...crossing, name: "trip.mp4" };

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
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press("Enter");
      await page.keyboard.insertText("Watch the harbor.");
      const track = await insertCard(page, "audio", fixture.body);
      const sound = track.locator('input[name="audio-input"]');
      const damaged = { ...audio, name: "short.wav", buffer: audio.buffer.subarray(0, 8) };
      const media = origin + admin + "media/upload/";
      if (worker) {
        await sound.setInputFiles(damaged);
        await track.getByTestId("audio-upload-errors").waitFor();
      } else {
        // Ghost accepts the MIME and extension. Koenig cannot obtain a duration,
        // so the card never acquires a playable source and offers the picker again.
        const [response] = await Promise.all([
          page.waitForResponse(media),
          sound.setInputFiles(damaged),
        ]);
        expect(response.status()).toBe(201);
        await sound.waitFor({ state: "attached" });
      }
      const failed = await save("Broken recording");
      expect(failed.html).not.toContain("<audio");
      expect(failed.lexical).not.toMatch(/short\.wav|blob:/);
      const [accepted] = await Promise.all([
        page.waitForResponse(media),
        sound.setInputFiles(audio),
      ]);
      const trackUrl = (await accepted.json()).media[0].url;
      await track.getByTestId("audio-card-populated").waitFor();
      const recovered = await save("Recovered recording");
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
      const uploaded = page.waitForResponse(media);
      await input.setInputFiles(video);
      if (worker) {
        await expectVideoGuard(page);
        await releaseVideoFrame(page);
      }
      const firstUrl = (await (await uploaded).json()).media[0].url;
      await card.getByTestId("media-placeholder-errors").waitFor();
      const partial = await save("Failed thumbnail");
      expect(partial.html).toContain(trackUrl);
      expect(partial.html.includes(firstUrl)).toBe(!worker);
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
        page.waitForResponse(media),
        page.waitForResponse(thumbnail),
        retry(),
      ]);
      expect(retried.status()).toBe(201);
      expect(poster.status()).toBe(200);
      const posterUrl = (await poster.json()).media[0].url;
      const clipUrl = (await retried.json()).media[0].url;
      await expect
        .poll(() => card.getByAltText("Video thumbnail").getAttribute("src"))
        .toBe(posterUrl);
      const saved = await save("Ready to sail");
      for (const url of [posterUrl, clipUrl, trackUrl]) expect(saved.html).toContain(url);
      expect(saved.lexical).not.toContain(firstUrl);
      expect(await page.getByRole("button", { name: "Publish", exact: true }).isEnabled()).toBe(
        true,
      );
      await page.reload();
      await track.getByTestId("audio-card-populated").waitFor();
      await expect
        .poll(() => card.getByAltText("Video thumbnail").getAttribute("src"))
        .toBe(posterUrl);
      if (worker) {
        await page.getByRole("button", { name: "Preview", exact: true }).click();
        const frame = page.frameLocator('iframe[src*="/p/"]').first();
        for (const kind of ["audio", "video"]) {
          const player = frame.locator(kind + "[controls]");
          await expect
            .poll(() => player.evaluate((element: HTMLMediaElement) => element.duration))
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
