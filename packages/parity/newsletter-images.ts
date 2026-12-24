import { readFileSync } from "node:fs";
import type { APIRequestContext } from "playwright";
import { expect } from "vitest";
import { admin } from "./member-helpers";

export async function newsletterImages(api: APIRequestContext) {
  const members = "status:free,status:-free";
  const buffer = readFileSync(new URL("./ferry.png", import.meta.url));
  async function image(name: string, web: string, email: string) {
    const response = await api.post(admin + "images/upload/", {
      multipart: { file: { name: name + ".png", mimeType: "image/png", buffer } },
    });
    expect(response.status()).toBe(201);
    const {
      images: [{ url: src }],
    } = await response.json();
    return {
      type: "image",
      version: 1,
      src,
      width: 288,
      height: 112,
      cardWidth: "regular",
      title: "",
      alt: name + " view",
      href: "https://example.test/" + name + "/",
      caption: name + " map",
      visibility: {
        web: { nonMember: false, memberSegment: web },
        email: { memberSegment: email },
      },
    };
  }
  return [
    await image("harbour", members, "status:free"),
    await image("island", "", "status:-free"),
    await image("channel", members, members),
    await image("quay", members, ""),
  ];
}

// Playwright runs this against the preview article or an inert copy of the delivered mail.
export function imageCards(source: Element | string) {
  const body =
    typeof source === "string"
      ? new DOMParser()
          .parseFromString(source, "text/html")
          .querySelector('[data-testid="email-preview-content"]')
      : source;
  return Array.from(body?.querySelectorAll(".kg-image-card") ?? [], (card) => {
    const img = card.querySelector("img");
    return {
      src: img?.src,
      alt: img?.alt,
      width: Number(img?.getAttribute("width")),
      height: Number(img?.getAttribute("height")),
      href: img?.closest("a")?.href,
      caption: card.querySelector(".kg-card-figcaption")?.textContent,
    };
  });
}

export function checkNewsletterImages(
  images: Awaited<ReturnType<typeof newsletterImages>>,
  status: "free" | "paid" | "all",
  intro: string,
  message: { html: string; plaintext: string; preheader: string | null },
  cards: ReturnType<typeof imageCards>,
) {
  const [free, paid, common] = images;
  const visible =
    status === "free" ? [free, common] : status === "paid" ? [paid, common] : [common];
  // Inline captions run into the next link. The preheader keeps the original
  // destination while delivery substitutes a local tracking URL in plaintext.
  const expected = visible.map(({ href, caption }) => href + caption).join("");
  expect.soft(message.preheader, status + " preheader").toBe(intro + "\n\n" + expected);
  expect.soft(cards, status + " images").toHaveLength(visible.length);
  for (const image of images) {
    if (!visible.includes(image)) {
      for (const body of [message.html, message.plaintext]) {
        for (const marker of [image.src, image.alt, image.href, image.caption])
          expect.soft(body.includes(marker), status + " hidden " + marker).toBe(false);
      }
    }
  }
  const links = visible.map(({ src, alt, width, height, caption, href }, index) => {
    const card = cards[index];
    expect.soft(card, status + " " + alt).toMatchObject({ src, alt, width, height, caption });
    return { destination: href, link: card?.href, caption };
  });
  const plain = links.map(({ link, caption }) => link + caption).join("");
  expect.soft(message.plaintext.includes(intro + "\n\n" + plain), status + " plaintext").toBe(true);
  return links;
}
