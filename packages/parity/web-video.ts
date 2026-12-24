import { readFileSync } from "node:fs";
import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { checkedAdminJson } from "./admin-client-helpers";
import { video } from "./media-fixture";
import { admin, worker } from "./member-helpers";

const artwork = {
  name: "Ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("./ferry.png", import.meta.url)),
};

export async function publicVideo(page: Page, origin: string) {
  const { media } = await checkedAdminJson<{ media: { url: string; thumbnail_url: string }[] }>(
    "Upload crossing and poster",
    201,
    () =>
      page.request.post(admin + "media/upload/", {
        multipart: { file: video, thumbnail: artwork },
      }),
  );
  const { url: src, thumbnail_url: thumbnailSrc } = media[0];
  const custom = await checkedAdminJson<{ media: { url: string }[] }>(
    "Set custom poster",
    200,
    () =>
      page.request.put(admin + "media/thumbnail/upload/", {
        multipart: { url: src, file: artwork },
      }),
  );
  const customThumbnailSrc = custom.media[0].url;
  for (const url of [src, thumbnailSrc, customThumbnailSrc])
    expect(new URL(url).origin).toBe(origin);
  expect(customThumbnailSrc).not.toBe(thumbnailSrc);
  const caption = "Moonlight <em>crossing</em>";
  // The Worker gives both sliders accessible names. Check them separately from the icons.
  const seek = worker ? ' aria-label="Seek"' : "";
  const volume = worker ? ' aria-label="Volume"' : "";
  return {
    node: {
      type: "video",
      version: 1,
      src,
      thumbnailSrc,
      customThumbnailSrc,
      width: 160,
      height: 90,
      duration: 3,
      fileName: video.name,
      mimeType: video.mimeType,
      caption,
    },
    link: src,
    html:
      `<figure class="kg-card kg-video-card kg-width-regular kg-card-hascaption" data-kg-thumbnail="${thumbnailSrc}" data-kg-custom-thumbnail="${customThumbnailSrc}">` +
      '<div class="kg-video-container">' +
      `<video src="${src}" poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="160" height="90" playsinline="" preload="metadata" style="aspect-ratio: 160 / 90; background: transparent url('${customThumbnailSrc}') 50% 50% / cover no-repeat;"></video>` +
      '<div class="kg-video-overlay"><button class="kg-video-large-play-icon" aria-label="Play video"></button></div>' +
      '<div class="kg-video-player-container"><div class="kg-video-player">' +
      '<button class="kg-video-play-icon" aria-label="Play video"></button>' +
      '<button class="kg-video-pause-icon kg-video-hide" aria-label="Pause video"></button>' +
      '<span class="kg-video-current-time">0:00</span>' +
      '<div class="kg-video-time">/<span class="kg-video-duration">0:03</span></div>' +
      `<input type="range" class="kg-video-seek-slider"${seek} max="100" value="0">` +
      '<button class="kg-video-playback-rate" aria-label="Adjust playback speed">1×</button>' +
      '<button class="kg-video-unmute-icon" aria-label="Unmute"></button>' +
      '<button class="kg-video-mute-icon kg-video-hide" aria-label="Mute"></button>' +
      `<input type="range" class="kg-video-volume-slider"${volume} max="100" value="100">` +
      `</div></div></div><figcaption>${caption}</figcaption></figure>`,
    // The player contributes whitespace and controls to text. The caption is omitted.
    text: "\n".repeat(23) + "0:00\n\n/0:03\n\n\n1×" + "\n".repeat(16),
    tokens: ["Moonlight", "crossing</em>", "kg-video-card", thumbnailSrc, customThumbnailSrc],
    invalid: [
      { src: "file:///crossing.mp4" },
      { thumbnailSrc: "file:///cover.png" },
      { customThumbnailSrc: "file:///poster.png" },
      { caption: '<a href="file:///dock">Dock</a>' },
    ],
  };
}

export function withVideoControls(html: string) {
  const icons = /<svg [^>]*>.*?<\/svg>/gs;
  expect(html.match(icons)).toHaveLength(5);
  // Ghost indents the player template. Keep the outer audience newlines intact.
  return html
    .replace(icons, "")
    .replace(/<figure [^>]*>.*?<\/figure>/s, (figure) =>
      figure.replace(/>\s+</g, "><").replace(/>\s+\//g, ">/"),
    );
}

export async function checkVideoPlayer(
  body: Locator,
  clip: { src: string; thumbnailSrc: string; customThumbnailSrc: string },
  preview: boolean,
) {
  const card = body.locator(".kg-video-card");
  expect(await card.locator("figcaption").innerText()).toBe("Moonlight crossing");
  expect(await card.locator("figcaption em").innerText()).toBe("crossing");
  expect(await card.getAttribute("data-kg-thumbnail")).toBe(clip.thumbnailSrc);
  expect(await card.getAttribute("data-kg-custom-thumbnail")).toBe(clip.customThumbnailSrc);
  const player = card.locator("video");
  expect(await player.getAttribute("src")).toBe(clip.src);
  expect(await player.evaluate((node) => getComputedStyle(node).backgroundImage)).toContain(
    clip.customThumbnailSrc,
  );
  const native = worker && preview;
  expect(await player.evaluate((node: HTMLVideoElement) => node.controls)).toBe(native);
  const play = card.locator(".kg-video-large-play-icon");
  expect(await play.isVisible()).toBe(!native);
  const media = { timeout: 8_000 };
  await expect
    .poll(
      () => player.evaluate((node: HTMLVideoElement) => [node.videoWidth, node.videoHeight]),
      media,
    )
    .toEqual([160, 90]);
  if (native) await player.press("Space");
  else await play.click();
  await expect
    .poll(
      () => player.evaluate((node: HTMLVideoElement) => !node.paused && node.currentTime > 0.15),
      media,
    )
    .toBe(true);
  if (native) await player.press("Space");
  else await card.getByRole("button", { name: "Pause video" }).click();
  await expect
    .poll(() => player.evaluate((node: HTMLVideoElement) => [node.paused, node.ended, node.error]))
    .toEqual([true, false, null]);
}
