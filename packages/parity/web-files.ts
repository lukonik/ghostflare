import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { checkedAdminJson } from "./admin-client-helpers";
import { file, fileCaption, fileTitle } from "./media-fixture";
import { admin } from "./member-helpers";

export async function publicFile(page: Page, origin: string) {
  const { files } = await checkedAdminJson<{ files: { url: string }[] }>(
    "Upload timetable",
    201,
    () => page.request.post(admin + "files/upload/", { multipart: { file } }),
  );
  const src = new URL(files[0].url, origin).href;
  expect(new URL(src).origin).toBe(origin);
  return {
    node: {
      type: "file",
      version: 1,
      src,
      fileTitle,
      fileCaption,
      fileName: file.name,
      fileSize: file.buffer.length,
    },
    link: src,
    html:
      '<div class="kg-card kg-file-card">' +
      `<a class="kg-file-card-container" href="${src}" title="Download" download="">` +
      '<div class="kg-file-card-contents">' +
      '<div class="kg-file-card-title">Sailing times &amp; fares</div>' +
      `<div class="kg-file-card-caption">${fileCaption}</div>` +
      '<div class="kg-file-card-metadata">' +
      `<div class="kg-file-card-filename">${file.name}</div>` +
      '<div class="kg-file-card-filesize">24 Bytes</div></div></div>' +
      '<div class="kg-file-card-icon">download-circle</div></a></div>',
    text: fileTitle + fileCaption + file.name + "24 Bytesdownload-circle",
    tokens: ["Sailing times", fileCaption, file.name, "24 Bytes"],
    invalid: [{ src: "file:///timetable.txt" }, { fileSize: -1 }],
  };
}

// Ghost and the Worker draw different paths around the same named download icon.
export function withIconTitle(html: string) {
  const icon = /<svg [^>]*>.*?<title>([^<]+)<\/title>.*?<\/svg>/s;
  expect(html).toMatch(icon);
  return html.replace(icon, "$1");
}

// Observe the tile at rest and after hover. The pointer stays on the link
// during download, so wait for the fade before capturing the article.
export async function checkDownloadHover(link: Locator) {
  const icon = link.locator(".kg-file-card-icon");
  const linkStyle = () =>
    link.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        opacity: Number(style.opacity),
        property: style.transitionProperty,
        duration: style.transitionDuration,
        easing: style.transitionTimingFunction,
      };
    });
  const tile = () =>
    icon.evaluate((element) => {
      const before = getComputedStyle(element, "::before");
      const layer = before.content === "none" ? getComputedStyle(element) : before;
      const property = layer === before ? "opacity" : "background-color";
      const [r, g, b, alpha = 1] = layer.backgroundColor.match(/[\d.]+/g)!.map(Number);
      return {
        color: [r, g, b],
        opacity: alpha * Number(layer.opacity),
        duration: layer.transitionProperty === property ? layer.transitionDuration : "0s",
        easing: layer.transitionTimingFunction,
      };
    });
  const fade = { color: [34, 34, 34], duration: "0.35s", easing: "ease-in-out" };
  const card = { property: "all", duration: "0.35s", easing: "ease-in-out" };
  expect.soft(await linkStyle(), "Download link at rest").toEqual({ ...card, opacity: 1 });
  const resting = await tile();
  if (import.meta.env.MODE === "changed") resting.duration = "0s";
  expect.soft(resting, "Download icon at rest").toEqual({ ...fade, opacity: 0.06 });
  await link.hover();
  // The tile's serialized alpha can round to 0.08 before the link finishes fading.
  await expect.poll(tile).toEqual({ ...fade, opacity: 0.08 });
  await expect.poll(linkStyle).toEqual({ ...card, opacity: 0.8 });
}
