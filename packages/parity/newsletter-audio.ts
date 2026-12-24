import type { APIRequestContext } from "playwright";
import { expect } from "vitest";
import { checkedAdminJson } from "./admin-client-helpers";
import { audio } from "./media-fixture";
import { admin } from "./member-helpers";

const members = "status:free,status:-free";

export async function newsletterAudio(api: APIRequestContext, origin: string) {
  async function upload(title: string, web: string, email: string, nonMember = false) {
    const file = { ...audio, name: title.toLowerCase() + ".wav" };
    const { media } = await checkedAdminJson<{ media: { url: string }[] }>(title, 201, () =>
      api.post(admin + "media/upload/", { multipart: { file } }),
    );
    const src = new URL(media[0].url, origin);
    expect(src.origin).toBe(origin);
    return {
      type: "audio",
      version: 1,
      src: src.href,
      title,
      duration: 3,
      mimeType: file.mimeType,
      visibility: {
        web: { nonMember, memberSegment: web },
        email: { memberSegment: email },
      },
    };
  }

  return [
    await upload("Beacon", "status:-free", members),
    await upload("Whistle", members, "status:free"),
    await upload("Bell", "status:free", "status:-free"),
    await upload("Siren", members, members, true),
    await upload("Chime", "status:-free", ""),
  ];
}

export function audioCards(source: Element | string) {
  const body =
    typeof source === "string"
      ? new DOMParser()
          .parseFromString(source, "text/html")
          .querySelector('[data-testid="email-preview-content"]')
      : source;
  return Array.from(body?.querySelectorAll("table.kg-audio-card") ?? [], (table) =>
    Array.from(table.querySelectorAll("a"), (a) => ({
      label: a.className,
      text: a.textContent?.trim(),
      href: a.href,
      target: a.target,
    })),
  );
}

function audioText(title: string, urls: string[]) {
  return (
    "\n".repeat(12) +
    urls[0] +
    "\n".repeat(3) +
    urls[1] +
    "\n".repeat(6) +
    title +
    " [" +
    urls[2] +
    "]" +
    "\n".repeat(10) +
    urls[3] +
    "\n".repeat(3) +
    "0:03 • Click to play audio [" +
    urls[4] +
    "]" +
    "\n".repeat(12)
  );
}

export function checkNewsletterAudio(
  recordings: Awaited<ReturnType<typeof newsletterAudio>>,
  status: "free" | "paid" | "all",
  introduction: string,
  postUrl: string,
  message: { html: string; plaintext: string; preheader: string | null },
  cards: ReturnType<typeof audioCards>,
) {
  const [shared, free, paid, publicCard] = recordings;
  const visible =
    status === "free"
      ? [shared, free, publicCard]
      : status === "paid"
        ? [shared, paid, publicCard]
        : [shared, publicCard];
  expect(cards, status + " recording count").toHaveLength(visible.length);
  for (const recording of recordings) {
    if (!visible.includes(recording)) {
      for (const body of [message.html, message.plaintext]) {
        for (const marker of [recording.title, recording.src])
          expect.soft(body.includes(marker), status + " omitted " + recording.title).toBe(false);
      }
    }
  }
  const links = visible.map((recording, index) => {
    const anchors = cards[index];
    expect
      .soft(
        anchors.map(({ label, text, target }) => [label, text, target]),
        status + " player links",
      )
      .toEqual([
        ["", "", "_blank"],
        ["", "", "_blank"],
        ["kg-audio-title", recording.title, "_blank"],
        ["kg-audio-play-button", "", "_blank"],
        ["kg-audio-duration", "0:03 • Click to play audio", "_blank"],
      ]);
    return {
      title: recording.title,
      destination: recording === publicCard ? postUrl : recording.src,
      hrefs: anchors.map((a) => a.href),
    };
  });
  const header = links.map(({ title, destination }) =>
    audioText(title, Array(5).fill(destination)),
  );
  const plain = links.map(({ title, hrefs }) => audioText(title, hrefs));
  expect
    .soft(message.preheader, status + " audio preheader")
    .toBe([introduction, ...header].join("\n\n").slice(0, 500));
  expect
    .soft(
      message.plaintext.includes([introduction, ...plain].join("\n\n")),
      status + " audio plaintext",
    )
    .toBe(true);
  return links;
}
