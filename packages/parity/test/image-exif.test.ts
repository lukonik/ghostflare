import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { expect, test } from "vitest";
import { staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { decodeImage, imageSizeUrl } from "../responsive-fixture";
import { publication } from "../target";

const mimeType = "image/jpeg";
const red = [220, 30, 30];
const green = [30, 220, 30];
const blue = [30, 30, 220];
const yellow = [220, 220, 30];
const upright = [blue, red, yellow, green];
const centers = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
];

async function makePhoto(page: Page, compact = false) {
  const data = await page.evaluate(
    ({ colors, width, height, quality }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      const image = context.createImageData(width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [r, g, b] = colors[Number(x >= width / 2) + 2 * Number(y >= height / 2)];
          // Vary texture and JPEG quality to exercise both sides of the size check.
          const noise = quality < 1 ? ((x * 13 + y * 7) % 111) - 55 : ((x * 31 + y * 17) % 21) - 10;
          image.data.set([r + noise, g + noise, b + noise, 255], (y * width + x) * 4);
        }
      }
      context.putImageData(image, 0, 0);
      return canvas.toDataURL("image/jpeg", quality).split(",")[1];
    },
    {
      colors: [red, green, blue, yellow],
      width: compact ? 192 : 800,
      height: compact ? 576 : 2400,
      quality: compact ? 0.12 : 1,
    },
  );
  const raw = Buffer.from(data, "base64");
  // APP1, Exif, little-endian TIFF, one IFD0 SHORT (Orientation 6, clockwise 90 degrees).
  const exif = Buffer.from(
    "ffe1002245786966000049492a0008000000010012010300010000000600000000000000",
    "hex",
  );
  return { raw, photo: Buffer.concat([raw.subarray(0, 2), exif, raw.subarray(2)]) };
}

// Inspect the encoded frame before a browser can silently apply the EXIF rotation.
// Our fixture has one known TIFF layout. Reject unexpected EXIF on re-encoded JPEGs.
function header(bytes: Buffer) {
  expect(bytes.readUInt16BE()).toBe(0xffd8);
  let orientation: number | undefined;
  let frame: { width: number; height: number } | undefined;
  for (let offset = 2; offset < bytes.length; offset += 2 + bytes.readUInt16BE(offset + 2)) {
    const marker = bytes.readUInt16BE(offset);
    if (marker === 0xffe1 && bytes.toString("ascii", offset + 4, offset + 10) === "Exif\0\0") {
      expect(orientation).toBeUndefined();
      expect(bytes.toString("hex", offset + 10, offset + 28)).toBe(
        "49492a000800000001001201030001000000",
      );
      orientation = bytes.readUInt16LE(offset + 28);
    }
    if (marker === 0xffc0 || marker === 0xffc2) {
      frame = { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
    }
    if (marker === 0xffda && frame) return { ...frame, orientation };
  }
  throw new Error("Missing JPEG frame");
}

async function checkDisplay(
  page: Page,
  bytes: Buffer,
  width: number,
  height: number,
  colors = upright,
) {
  const decoded = await decodeImage(page, bytes, mimeType, centers);
  expect([decoded.width, decoded.height]).toEqual([width, height]);
  for (const [index, color] of colors.entries()) {
    for (const [channel, value] of color.entries()) {
      expect(
        Math.abs(decoded.pixels[index][channel] - value),
        `quadrant ${index} channel ${channel}`,
      ).toBeLessThan(15);
    }
  }
}

async function read(url: string) {
  const response = await fetch(url, { redirect: "manual" });
  expect(response.status, new URL(url).pathname).toBe(200);
  expect(response.headers.get("content-type")).toBe(mimeType);
  return Buffer.from(await response.arrayBuffer());
}

async function upload(page: Page, origin: string, ref: string, photo: Buffer) {
  const response = await page.request.post(admin + "images/upload/", {
    multipart: { file: { name: ref, mimeType, buffer: photo }, ref },
  });
  expect(response.status()).toBe(201);
  const [image] = (await response.json()).images;
  expect(image.ref).toBe(ref);
  const url = new URL(image.url);
  expect(url.origin).toBe(origin);
  expect(url.pathname).toMatch(/^\/content\/images\/\d{4}\/\d{2}\/[^/]+\.jpg$/);
  expect(url.pathname.endsWith("/" + ref.replace(" ", "-"))).toBe(true);
  expect(url.href).toBe(origin + url.pathname);
  const original = await read(url.href.replace(/\.jpg$/, "_o.jpg"));
  expect(original.equals(photo)).toBe(true);
  return { url: url.href, original };
}

test("Rotate a JPEG with EXIF Orientation 6 on upload and when sizing the original", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 28453);
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    browser = await chromium.launch({ channel: "chrome" });
    const page = await openPage(browser, target.origin);
    const { raw, photo } = await makePhoto(page);
    expect(header(raw)).toEqual({ width: 800, height: 2400, orientation: undefined });
    await checkDisplay(page, raw, 800, 2400, [red, green, blue, yellow]);
    const source = { width: 800, height: 2400, orientation: 6 };
    expect(header(photo)).toEqual(source);
    await checkDisplay(page, photo, 2400, 800);
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    const setup = await page.request.post(admin + "authentication/setup/", {
      data: { setup: [{ name, email, blogTitle, password }] },
    });
    expect(setup.status()).toBe(201);
    await staffLogin(page, email, password);
    const { url, original } = await upload(page, target.origin, "Portrait sample.jpg", photo);
    expect(header(original)).toEqual(source);
    await checkDisplay(page, original, 2400, 800);
    const base = await read(url);
    const variantUrl = imageSizeUrl(url, 320);
    const variant = await read(variantUrl);
    expect((await read(variantUrl)).equals(variant)).toBe(true);
    for (const [bytes, width, height] of [
      [base, 2000, 667],
      [variant, 320, 107],
    ] as const) {
      expect(bytes.length).toBeLessThan(original.length);
      expect(header(bytes)).toEqual({ width, height, orientation: undefined });
      await checkDisplay(page, bytes, width, height);
    }

    // A noisy, low-quality JPEG can be smaller than either re-encoding.
    // In that case Ghost retains the original, including its orientation tag.
    const { photo: small } = await makePhoto(page, true);
    const compact = await upload(page, target.origin, "Compact.jpg", small);
    expect(header(compact.original)).toEqual({ width: 192, height: 576, orientation: 6 });
    for (const path of [compact.url, imageSizeUrl(compact.url, 320)]) {
      const retained = await read(path);
      expect(retained.equals(small), new URL(path).pathname).toBe(true);
      const display = await decodeImage(page, retained, mimeType, centers);
      expect([display.width, display.height]).toEqual([576, 192]);
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
