import type { APIRequestContext } from "playwright";
import { expect } from "vitest";
import { checkedAdminJson } from "./admin-client-helpers";
import { file } from "./media-fixture";
import { admin } from "./member-helpers";

const everyone = "status:free,status:-free";

export async function newsletterFiles(api: APIRequestContext, origin: string) {
  async function upload(name: string, web: string, email: string) {
    const fileName = name + ".txt";
    const { files } = await checkedAdminJson<{ files: { url: string }[] }>(name, 201, () =>
      api.post(admin + "files/upload/", { multipart: { file: { ...file, name: fileName } } }),
    );
    const src = new URL(files[0].url, origin);
    expect(src.origin).toBe(origin);
    return {
      type: "file",
      version: 1,
      src: src.href,
      fileName,
      fileSize: file.buffer.length,
      fileTitle: name + " map",
      fileCaption: name + " route",
      visibility: {
        web: { nonMember: web === everyone, memberSegment: web },
        email: { memberSegment: email },
      },
    };
  }
  return [
    await upload("Bay", "status:-free", "status:free"),
    await upload("Cape", "status:free", "status:-free"),
    await upload("Pier", everyone, everyone),
    await upload("Cove", "status:-free", ""),
  ];
}

// Read the four anchors in order, including the icon with no text.
export function fileCards(source: Element | string) {
  const body =
    typeof source === "string"
      ? new DOMParser()
          .parseFromString(source, "text/html")
          .querySelector('[data-testid="email-preview-content"]')
      : source;
  return Array.from(body?.querySelectorAll("table.kg-file-card") ?? [], (table) =>
    Array.from(table.querySelectorAll("a"), (a) => ({
      label: a.className,
      text: a.textContent?.trim(),
      href: a.href,
      target: a.target,
    })),
  );
}

type FileCard = Awaited<ReturnType<typeof newsletterFiles>>[number];

function fileText(card: FileCard, urls: string[]) {
  // The outer table and thumbnail leave blank lines around every card.
  return (
    "\n".repeat(12) +
    card.fileTitle +
    " [" +
    urls[0] +
    "]" +
    "\n".repeat(7) +
    card.fileCaption +
    " [" +
    urls[1] +
    "]" +
    "\n".repeat(6) +
    card.fileName +
    " • 24 Bytes [" +
    urls[2] +
    "]" +
    "\n".repeat(8) +
    urls[3] +
    "\n".repeat(6)
  );
}

export function checkNewsletterFiles(
  files: FileCard[],
  status: "free" | "paid" | "all",
  introduction: string,
  postUrl: string,
  message: { html: string; plaintext: string; preheader: string | null },
  cards: ReturnType<typeof fileCards>,
) {
  const [free, paid, common] = files;
  const visible =
    status === "free" ? [free, common] : status === "paid" ? [paid, common] : [common];
  expect(cards, status + " file count").toHaveLength(visible.length);
  for (const card of files) {
    if (!visible.includes(card)) {
      for (const body of [message.html, message.plaintext]) {
        for (const marker of [card.fileTitle, card.fileCaption, card.fileName, card.src])
          expect.soft(body.includes(marker), status + " omitted " + card.fileName).toBe(false);
      }
    }
  }
  const links = visible.map((card, index) => {
    const anchors = cards[index];
    expect
      .soft(
        anchors.map(({ label, text, target }) => [label, text, target]),
        status + " file links",
      )
      .toEqual([
        ["kg-file-title", card.fileTitle, "_blank"],
        ["kg-file-description", card.fileCaption, "_blank"],
        ["kg-file-meta", card.fileName + " • 24 Bytes", "_blank"],
        ["", "", "_blank"],
      ]);
    return {
      card,
      destination: card === common ? postUrl : card.src,
      hrefs: anchors.map((a) => a.href),
    };
  });
  // The preheader keeps the original URLs. Only the rendered message uses
  // per-recipient tracking links in its plain text and HTML.
  const header = links.map(({ card, destination }) => fileText(card, Array(4).fill(destination)));
  const plain = links.map(({ card, hrefs }) => fileText(card, hrefs));
  expect
    .soft(message.preheader, status + " file preheader")
    .toBe([introduction, ...header].join("\n\n").slice(0, 500));
  expect
    .soft(
      message.plaintext.includes([introduction, ...plain].join("\n\n")),
      status + " file plaintext",
    )
    .toBe(true);
  return links;
}
