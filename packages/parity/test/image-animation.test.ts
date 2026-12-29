import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { expect, test } from "vitest";
import { staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { publication } from "../target";

// PARITY_WORKER=1 pnpm parity image-animation.test.ts --mode animation
// reports every local Images difference against the Ghost 6.85.0 resize contract.
const diagnostic = import.meta.env.MODE === "animation";
const localFallbacks = worker && !diagnostic;

// Two opaque 800 x 400 frames (solid red then solid blue), 250 ms each.
const inputs = {
  gif: Buffer.from(
    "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",
    "base64",
  ),
  webp: Buffer.from(
    "UklGRqgAAABXRUJQVlA4WAoAAAACAAAAHwMAjwEAQU5JTQYAAAD/////AABBTk1GOgAAAAAAAAAAAB8DAI8BAPoAAAJWUDhMIgAAAC8fw2MABxD9j/4HABTp/3+K6H/qf//73//+97///e//IwBBTk1GOgAAAAAAAAAAAB8DAI8BAPoAAABWUDhMIgAAAC8fw2MABxDR//4HABTp/3+K6H/qf//73//+97///e//IwA=",
    "base64",
  ),
};

async function decode(page: Page, bytes: Buffer, type: string) {
  return page.evaluate(
    async ({ base64, type }) => {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const decoder = new ImageDecoder({ data, type, preferAnimation: true });
      try {
        await decoder.tracks.ready;
        const count = decoder.tracks.selectedTrack!.frameCount;
        if (count > 2) throw new Error("Unexpected frame count: " + count);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        const frames = [];
        for (let frameIndex = 0; frameIndex < count; frameIndex++) {
          const { image } = await decoder.decode({ frameIndex });
          try {
            const { displayWidth: width, displayHeight: height } = image;
            context.clearRect(0, 0, 1, 1);
            context.drawImage(image, width / 2, height / 2, 1, 1, 0, 0, 1, 1);
            frames.push({
              width,
              height,
              center: Array.from(context.getImageData(0, 0, 1, 1).data),
            });
          } finally {
            image.close();
          }
        }
        return frames;
      } finally {
        decoder.close();
      }
    },
    { base64: bytes.toString("base64"), type },
  );
}

function checkFrames(
  frames: Awaited<ReturnType<typeof decode>>,
  width: number,
  label: string,
  still = false,
) {
  expect
    .soft(
      frames.map((f) => [f.width, f.height]),
      label,
    )
    .toEqual(
      still
        ? [[width, width / 2]]
        : [
            [width, width / 2],
            [width, width / 2],
          ],
    );
  for (const [index, frame] of frames.entries()) {
    const expected = index === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255];
    expect(frame.center[3], label).toBe(255);
    for (const [channel, value] of frame.center.entries()) {
      expect(Math.abs(value - expected[channel]), label + " frame " + index).toBeLessThan(10);
    }
  }
}

async function read(url: string) {
  const response = await fetch(url, { redirect: "manual" });
  return {
    status: response.status,
    type: response.headers.get("content-type"),
    location: response.headers.get("location"),
    bytes: Buffer.from(await response.arrayBuffer()),
  };
}

async function repeated(url: string) {
  const first = await read(url);
  const again = await read(url);
  expect(again.status, url).toBe(first.status);
  expect(again.type, url).toBe(first.type);
  expect(again.location, url).toBe(first.location);
  if (first.status === 200) expect(again.bytes.equals(first.bytes), url).toBe(true);
  return first;
}

async function checkUpload(page: Page, origin: string, format: keyof typeof inputs) {
  const buffer = inputs[format];
  const name = "signal." + format;
  const mimeType = "image/" + format;
  const frames = await decode(page, buffer, mimeType);
  checkFrames(frames, 800, name);
  const ref = "preview-" + format;
  const response = await page.request.post(admin + "images/upload/", {
    maxRedirects: 0,
    multipart: { file: { name, mimeType, buffer }, ref },
  });
  expect(response.status()).toBe(201);
  const [image] = (await response.json()).images;
  expect(image.ref).toBe(ref);
  const src = new URL(image.url);
  expect(src.origin).toBe(origin);
  expect(src.pathname).toMatch(/^\/content\/images\/\d{4}\/\d{2}\/[^/]+$/);
  expect(src.href).toBe(origin + src.pathname);
  expect(src.pathname.split("/").pop()).toBe(name);
  const original = src.href.replace("signal.", "signal_o.");
  async function checkImage(
    url: string,
    type: string,
    width: number,
    response?: Awaited<ReturnType<typeof repeated>>,
  ) {
    const result = response ?? (await repeated(url));
    expect(result.status, url).toBe(200);
    expect(result.type, url).toBe(type);
    expect(result.location, url).toBeNull();
    const decoded = await decode(page, result.bytes, type);
    const observed = decoded.slice();
    if (import.meta.env.MODE === "changed" && url === src.href) observed[1] = observed[0];
    checkFrames(observed, width, url, type === "image/png");
    return result.bytes;
  }

  const base = await checkImage(src.href, mimeType, 800);
  expect(base.equals(buffer)).toBe(true);
  expect((await checkImage(original, mimeType, 800)).equals(buffer)).toBe(true);

  async function redirect(url: string, result: Awaited<ReturnType<typeof repeated>>) {
    expect(result.status, url).toBe(302);
    expect(result.location, url).toBe(src.pathname + new URL(url).search);
    const destination = new URL(result.location!, origin);
    const bytes = await checkImage(destination.href, mimeType, 800);
    expect(bytes.equals(base), url).toBe(true);
  }

  const sized = (size: string) => src.href.replace("/images/", "/images/size/" + size + "/");
  const unknown = sized("w731/format/webp") + "?view=loop";
  await redirect(unknown, await repeated(unknown));
  for (const conversion of ["", "png", "webp", "gif"]) {
    const url = sized(conversion ? "w600/format/" + conversion : "w600");
    const result = await repeated(url);
    // Local Images redirects these four conversions. In strict mode compare
    // each actual status to Ghost, and still verify every redirect target.
    const fallback =
      localFallbacks && (conversion === "gif" || (format === "gif" && conversion !== "png"));
    if (diagnostic) expect.soft(result.status, url).toBe(200);
    if (fallback || (diagnostic && result.status === 302)) {
      await redirect(url, result);
      continue;
    }
    // The plain resize would expand this tiny WebP. Ghost retains it only
    // there. Local Images also returns it for an explicit WebP resize.
    const retain = format === "webp" && (!conversion || (localFallbacks && conversion === "webp"));
    const bytes = await checkImage(
      url,
      conversion ? "image/" + conversion : mimeType,
      retain ? 800 : 600,
      result,
    );
    if (retain) expect(bytes.equals(buffer), url).toBe(true);
    else if (!conversion) expect(bytes.length, url).toBeLessThan(buffer.length);
  }
  expect((await checkImage(original, mimeType, 800)).equals(buffer)).toBe(true);
  expect((await checkImage(src.href, mimeType, 800)).equals(base)).toBe(true);
}

test("Preserve animated uploads and decode sized images in frame order", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 28469);
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    browser = await chromium.launch({ channel: "chrome" });
    const page = await openPage(browser, target.origin);
    const { name, email, site: blogTitle } = fixture;
    const password = randomUUID();
    const setup = await page.request.post(admin + "authentication/setup/", {
      data: { setup: [{ name, email, blogTitle, password }] },
    });
    expect(setup.status()).toBe(201);
    await staffLogin(page, email, password);
    await page.goto("/ghost/", { waitUntil: "commit" });
    for (const format of ["gif", "webp"] as const) await checkUpload(page, target.origin, format);
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
