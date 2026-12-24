import { readFileSync } from "node:fs";
import type { APIRequestContext } from "playwright";
import { assert, expect } from "vitest";
import { checkedAdminJson } from "./admin-client-helpers";
import { video } from "./media-fixture";
import { admin } from "./member-helpers";

const everyone = "status:free,status:-free";

export async function newsletterVideo(api: APIRequestContext, origin: string) {
  const buffer = readFileSync(new URL("./ferry.png", import.meta.url));
  async function upload(title: string, nonMember: boolean, web: string, email: string) {
    const name = title.toLowerCase();
    const file = { ...video, name: name + ".mp4" };
    const thumbnail = { name: name + ".png", mimeType: "image/png", buffer };
    const { media } = await checkedAdminJson<{ media: { url: string; thumbnail_url: string }[] }>(
      title,
      201,
      () => api.post(admin + "media/upload/", { multipart: { file, thumbnail } }),
    );
    const { url: src, thumbnail_url: thumbnailSrc } = media[0];
    expect(new URL(src).origin).toBe(origin);
    expect(new URL(thumbnailSrc).origin).toBe(origin);
    const link = origin + "/" + name + "/";
    const node = {
      type: "video",
      version: 1,
      src,
      thumbnailSrc,
      width: 160,
      height: 90,
      duration: 3,
      caption: `<a href="${link}">${title}</a>`,
      visibility: {
        web: { nonMember, memberSegment: web },
        email: { memberSegment: email },
      },
    };
    return { title, link, node };
  }
  return [
    await upload("Channel", true, "", everyone),
    await upload("Crossing", false, "status:-free", everyone),
    await upload("Quay", false, "status:-free", "status:free"),
    await upload("Island", false, "status:free", "status:-free"),
    await upload("Ferry", true, everyone, everyone),
    await upload("Jetty", false, "status:-free", ""),
  ];
}

// Inspect only the article. In delivery, parse the local submission without loading any assets.
export function videoCards(source: Element | string) {
  const body =
    typeof source === "string"
      ? new DOMParser()
          .parseFromString(source, "text/html")
          .querySelector('[data-testid="email-preview-content"]')
      : source;
  return Array.from(body?.querySelectorAll(".kg-video-card") ?? [], (card) => {
    const preview = card.querySelector<HTMLAnchorElement>("a.kg-video-preview");
    const caption = card.querySelector(".kg-card-figcaption");
    return {
      poster: preview?.querySelector("table")?.getAttribute("background"),
      label: preview?.getAttribute("aria-label"),
      href: preview?.getAttribute("href"),
      target: preview?.target,
      title: caption?.textContent,
      link: caption?.querySelector("a")?.getAttribute("href"),
    };
  });
}

// The nested table contributes a nonbreaking space, then the linked poster and caption.
function videoText(preview: string, title: string, link: string) {
  return (
    "\n".repeat(13) +
    "\u00a0" +
    "\n".repeat(5) +
    "[" +
    preview +
    "]" +
    "\n".repeat(5) +
    title +
    " [" +
    link +
    "]\n"
  );
}

export function checkNewsletterVideo(
  clips: Awaited<ReturnType<typeof newsletterVideo>>,
  status: "free" | "paid" | "all",
  introduction: string,
  postUrl: string,
  message: { html: string; plaintext: string; preheader: string | null },
  cards: ReturnType<typeof videoCards>,
) {
  const [guest, paidWeb, free, paid, unrestricted] = clips;
  const visible = [
    guest,
    paidWeb,
    ...(status === "free" ? [free] : status === "paid" ? [paid] : []),
    unrestricted,
  ];
  expect(cards, status + " video count").toHaveLength(visible.length);
  for (const clip of clips) {
    if (!visible.includes(clip)) {
      for (const body of [message.html, message.plaintext]) {
        for (const marker of [clip.node.src, clip.node.thumbnailSrc, clip.title, clip.link])
          expect.soft(body.includes(marker), status + " hidden " + clip.title).toBe(false);
      }
    }
  }
  const links = visible.map((clip, index) => {
    const { title, link: caption, node } = clip;
    const { href: preview, link, ...details } = cards[index];
    expect.soft(details, status + " " + title).toEqual({
      poster: node.thumbnailSrc,
      title,
      label: "Play video",
      target: "_blank",
    });
    assert(preview && link, status + " " + title + " links");
    const destination = clip === unrestricted ? postUrl : node.src;
    return { title, destination, caption, preview, link };
  });
  const header = links.map(({ title, destination, caption }) =>
    videoText(destination, title, caption),
  );
  const plain = links.map(({ title, preview, link }) => videoText(preview, title, link));
  expect
    .soft(message.preheader, status + " video preheader")
    .toBe((introduction + header.join("")).slice(0, 500));
  expect
    .soft(message.plaintext.includes(introduction + plain.join("")), status + " video plaintext")
    .toBe(true);
  return links;
}
