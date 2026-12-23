import { readFileSync } from "node:fs";
import type { Page } from "playwright";
import { expect } from "vitest";

export const file = {
  name: "sailing-times.txt",
  mimeType: "text/plain",
  buffer: Buffer.from("Harbor departure: 07:00\n"),
};
export const fileTitle = "Sailing times & fares";
export const fileCaption = "Print this timetable before boarding.";

export const video = {
  name: "harbor-crossing.mp4",
  mimeType: "video/mp4",
  // A Chrome-recorded canvas animation of a yellow ferry, 160 × 90 and about 3 seconds.
  buffer: readFileSync(new URL("./fixtures/harbor-crossing.mp4", import.meta.url)),
};

export const audio = {
  name: "harbor-signal.wav",
  mimeType: "audio/wav",
  buffer: makeAudio(),
};

function makeAudio() {
  // Three seconds of a quiet 440 Hz tone in mono 8 kHz PCM.
  const sampleRate = 8000;
  const samples = 3 * sampleRate;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    bytes.writeInt16LE(
      Math.round(250 * Math.sin((2 * Math.PI * 440 * index) / sampleRate)),
      44 + index * 2,
    );
  }
  return bytes;
}

export function editorCard(page: Page, kind: "file" | "audio" | "video") {
  return page.getByTestId("editor-body").locator(`[data-kg-card="${kind}"]`);
}

export async function insertCard(page: Page, kind: "file" | "audio" | "video", location: string) {
  await page
    .getByTestId("editor-body")
    .getByText(location, { exact: true })
    .click({ clickCount: 3 });
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString().trim()))
    .toBe(location);
  await page.keyboard.type("/");
  await page.locator("[data-kg-slash-menu]").waitFor();
  await page.keyboard.type(kind);
  const label = kind[0].toUpperCase() + kind.slice(1);
  await page.locator(`[data-kg-card-menu-item="${label}"]`).click();
  return editorCard(page, kind);
}
