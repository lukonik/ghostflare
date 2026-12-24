import { readFileSync } from "node:fs";
import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { checkedAdminJson } from "./admin-client-helpers";
import { audio } from "./media-fixture";
import { admin, worker } from "./member-helpers";

const artwork = {
  name: "Ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("./ferry.png", import.meta.url)),
};

export async function publicAudio(page: Page, origin: string) {
  const { media } = await checkedAdminJson<{ media: { url: string; thumbnail_url: string }[] }>(
    "Upload harbor recording",
    201,
    () =>
      page.request.post(admin + "media/upload/", {
        multipart: { file: audio, thumbnail: artwork },
      }),
  );
  const { url: src, thumbnail_url: thumbnailSrc } = media[0];
  expect(new URL(src).origin).toBe(origin);
  expect(new URL(thumbnailSrc).origin).toBe(origin);
  const title = "Harbor signal";
  // The Worker labels the two sliders for assistive technologies.
  const seek = worker ? ' aria-label="Seek"' : "";
  const volume = worker ? ' aria-label="Volume"' : "";
  return {
    node: {
      type: "audio",
      version: 1,
      src,
      title,
      duration: 3,
      mimeType: audio.mimeType,
      thumbnailSrc,
    },
    link: src,
    html:
      '<div class="kg-card kg-audio-card">' +
      `<img src="${thumbnailSrc}" alt="audio-thumbnail" class="kg-audio-thumbnail">` +
      '<div class="kg-audio-thumbnail placeholder kg-audio-hide"></div>' +
      '<div class="kg-audio-player-container">' +
      `<audio src="${src}" preload="metadata"></audio>` +
      `<div class="kg-audio-title">${title}</div>` +
      '<div class="kg-audio-player">' +
      '<button class="kg-audio-play-icon" aria-label="Play audio"></button>' +
      '<button class="kg-audio-pause-icon kg-audio-hide" aria-label="Pause audio"></button>' +
      '<span class="kg-audio-current-time">0:00</span>' +
      '<div class="kg-audio-time">/<span class="kg-audio-duration">3</span></div>' +
      `<input type="range" class="kg-audio-seek-slider"${seek} max="100" value="0">` +
      '<button class="kg-audio-playback-rate" aria-label="Adjust playback speed">1×</button>' +
      '<button class="kg-audio-unmute-icon" aria-label="Unmute"></button>' +
      '<button class="kg-audio-mute-icon kg-audio-hide" aria-label="Mute"></button>' +
      `<input type="range" class="kg-audio-volume-slider"${volume} max="100" value="100">` +
      "</div></div></div>",
    text: title + "0:00/31×",
    tokens: [title],
    invalid: [
      { src: "file:///signal.wav" },
      { thumbnailSrc: "file:///cover.png" },
      { duration: -1 },
    ],
  };
}

// The placeholder and the four icon buttons use different SVG paths.
export function withAudioControls(html: string) {
  const icons = /<svg [^>]*>.*?<\/svg>/gs;
  expect(html.match(icons)).toHaveLength(5);
  return html.replace(icons, "");
}

export async function checkAudioPlayer(
  body: Locator,
  src: string,
  cover: string,
  title: string,
  preview: boolean,
) {
  const card = body.locator(".kg-audio-card");
  expect(await card.locator(".kg-audio-title").innerText()).toBe(title);
  const thumbnail = card.locator("img.kg-audio-thumbnail");
  expect(await thumbnail.getAttribute("src")).toBe(cover);
  await thumbnail.evaluate((image: HTMLImageElement) => image.decode());
  const track = card.locator("audio");
  expect(await track.getAttribute("src")).toBe(src);
  // Source previews on the Worker are script-free. Chromium supplies the
  // controls there, and Space toggles the focused native player.
  const native = worker && preview;
  expect(await track.evaluate((el: HTMLAudioElement) => el.controls)).toBe(native);
  expect(await card.locator(".kg-audio-player").isVisible()).toBe(!native);
  const media = { timeout: 8_000 };
  await expect.poll(() => track.evaluate((el: HTMLAudioElement) => el.duration), media).toBe(3);
  if (native) {
    expect(await track.isVisible()).toBe(true);
    await track.press("Space");
  } else {
    await expect.poll(() => card.locator(".kg-audio-duration").innerText(), media).toBe("0:03");
    await card.getByRole("button", { name: "Play audio" }).click();
  }
  await expect
    .poll(
      () => track.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0.15),
      media,
    )
    .toBe(true);
  if (native) await track.press("Space");
  else await card.getByRole("button", { name: "Pause audio" }).click();
  await expect
    .poll(() => track.evaluate((el: HTMLAudioElement) => [el.paused, el.ended, el.error]))
    .toEqual([true, false, null]);
}
