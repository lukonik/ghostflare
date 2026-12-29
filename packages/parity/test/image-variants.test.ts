import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { createResponsiveImage, decodeImage } from "../responsive-fixture";
import { publication } from "../target";

const png = "image/png";

function variantUrl(src: string, dimensions: string, format?: string) {
  const conversion = format ? `format/${format}/` : "";
  return src.replace("/content/images/", `/content/images/size/${dimensions}/${conversion}`);
}

async function readImage(url: string, mimeType: string) {
  const response = await fetch(url, { redirect: "manual" });
  const pathname = new URL(url).pathname;
  expect(response.status, `GET ${pathname}`).toBe(200);
  expect(response.headers.get("content-type"), pathname).toBe(mimeType);
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(response.headers.get("content-length"), pathname).toBe(String(bytes.length));
  return { bytes, etag: response.headers.get("etag") };
}

async function checkStableVariant(url: string, first: Awaited<ReturnType<typeof readImage>>) {
  const warm = await readImage(url, png);
  expect(warm.bytes.equals(first.bytes), "A repeated GET serves the same variant bytes").toBe(true);
  assert(first.etag, "The variant must supply an ETag");
  expect(warm.etag).toBe(first.etag);

  const head = await fetch(url, { method: "HEAD", redirect: "manual" });
  expect(head.status).toBe(200);
  expect(head.headers.get("content-type")).toBe(png);
  expect(head.headers.get("content-length")).toBe(String(first.bytes.length));
  expect(head.headers.get("etag")).toBe(first.etag);
  expect((await head.arrayBuffer()).byteLength).toBe(0);

  const conditional = await fetch(url, {
    redirect: "manual",
    cache: "force-cache",
    headers: { "If-None-Match": first.etag },
  });
  expect(conditional.status, "Matching validator returns a bodyless 304").toBe(304);
  expect((await conditional.arrayBuffer()).byteLength).toBe(0);
}

async function checkAnimations(page: Page) {
  const upload = (name: string, mimeType: string, buffer: Buffer) =>
    page.request.post(admin + "images/upload/", {
      multipart: { file: { name, mimeType, buffer } },
    });
  // A header alone gives image-size a plausible 1×1 dimension.
  const rejected = await upload(
    "broken.gif",
    "image/gif",
    Buffer.from("47494638396101000100", "hex"),
  );
  expect(rejected.status()).toBe(400);
  expect((await rejected.json()).errors[0].type).toBe("BadRequestError");

  // Two synthetic 1×1 frames, red and blue, at 250 ms each. A still
  // encoding is smaller, but the unformatted URL must retain both frames.
  const webp = Buffer.from(
    "UklGRoQAAABXRUJQVlA4WAoAAAACAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GKAAAAAAAAAAAAAAAAAAAAPoAAAJWUDhMDwAAAC8AAAAABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAAAAAAAAAPoAAABWUDhMDwAAAC8AAAAABxDR//4HIqL/AQA=",
    "base64",
  );
  const accepted = await upload("blinking.webp", "image/webp", webp);
  expect(accepted.status()).toBe(201);
  const src = (await accepted.json()).images[0].url;
  for (const url of [src, variantUrl(src, "w600"), src.replace(/\.webp$/, "_o.webp")]) {
    expect((await readImage(url, "image/webp")).bytes.equals(webp)).toBe(true);
  }
}

async function uploadPair(
  page: Page,
  origin: string,
  source: { name: string; width: number; height: number },
  stem: string,
  declaredType = png,
) {
  const file = await createResponsiveImage(page, { ...source, mimeType: png });
  const signature = "89504e470d0a1a0a";
  expect(file.buffer.toString("hex", 0, 8)).toBe(signature);
  const response = await page.request.post(admin + "images/upload/", {
    multipart: { file: { ...file, mimeType: declaredType }, ref: file.name },
  });
  expect(response.status()).toBe(201);
  const [image] = (await response.json()).images as { url: string; ref: string }[];
  expect(image.ref).toBe(file.name);
  const src = new URL(image.url);
  expect(src.origin).toBe(origin);
  expect(src.pathname).toMatch(new RegExp(`^/content/images/\\d{4}/\\d{2}/${stem}\\.png$`));
  expect(src.search).toBe("");
  const original = await readImage(src.href.replace(/\.png$/, "_o.png"), png);
  expect(original.bytes.equals(file.buffer), `${stem} original preserves the submitted file`).toBe(
    true,
  );
  const decodedOriginal = await decodeImage(page, original.bytes, png);
  expect([decodedOriginal.width, decodedOriginal.height]).toEqual([source.width, source.height]);
  const optimized = await readImage(src.href, png);
  expect(optimized.bytes.toString("hex", 0, 8)).toBe(signature);
  expect(optimized.bytes.length, `${stem} processed PNG is smaller`).toBeLessThan(
    file.buffer.length,
  );
  const decodedOptimized = await decodeImage(page, optimized.bytes, png);
  expect(decodedOptimized.pixels).toEqual(decodedOriginal.pixels);
  return {
    src: src.href,
    original,
    optimized,
    dimensions: [decodedOptimized.width, decodedOptimized.height],
    pixels: decodedOriginal.pixels,
  };
}

test("Keep exact PNG originals and serve repeatable sized and formatted variants", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2410);
  const { origin } = target;
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    browser = await chromium.launch({ channel: "chrome" });
    const page = await openPage(browser, origin);
    const { name, email, site: blogTitle } = fixture;
    const password = randomUUID();
    const setup = await page.request.post(admin + "authentication/setup/", {
      data: { setup: [{ name, email, blogTitle, password }] },
    });
    expect(setup.status()).toBe(201);
    const session = await page.request.post(admin + "session/", {
      data: { username: email, password },
    });
    expect(session.status()).toBe(201);
    await checkAnimations(page);

    const small = await uploadPair(
      page,
      origin,
      { name: "Ferry sample.png", width: 288, height: 112 },
      "Ferry-sample",
    );
    expect(small.dimensions).toEqual([288, 112]);

    // Keep the PNG filename and bytes, changing only the multipart declaration.
    const harbor = await uploadPair(
      page,
      origin,
      { name: "Harbor.png", width: 288, height: 112 },
      "Harbor",
      "image/jpeg",
    );
    expect(harbor.original.bytes.equals(small.original.bytes)).toBe(true);
    expect(harbor.dimensions).toEqual(small.dimensions);
    expect(harbor.pixels).toEqual(small.pixels);

    // The reserved suffix is stripped and normal duplicate naming applies.
    const large = await uploadPair(
      page,
      origin,
      { name: "Ferry sample_o.png", width: 2700, height: 1050 },
      "Ferry-sample-1",
    );
    expect(large.dimensions).toEqual([2000, 778]);
    const smallOriginal = await readImage(small.src.replace(/\.png$/, "_o.png"), png);
    expect(
      smallOriginal.bytes.equals(small.original.bytes),
      "Duplicate preserves first original",
    ).toBe(true);

    // This width exceeds the processed upload. Its pixels must come from the original.
    const scaledUrl = variantUrl(large.src, "w2400");
    const scaled = await readImage(scaledUrl, png);
    expect(await decodeImage(page, scaled.bytes, png)).toEqual({
      width: 2400,
      height: 933,
      pixels: large.pixels,
    });
    await checkStableVariant(scaledUrl, scaled);

    const crop = await readImage(variantUrl(large.src, "w64h64", "webp"), "image/webp");
    expect(crop.bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(crop.bytes.toString("ascii", 8, 12)).toBe("WEBP");
    // Near the right edge, a centered square shows the sun. A stretch would show sky.
    const cropped = await decodeImage(page, crop.bytes, "image/webp", [[0.9, 0.42]]);
    expect([cropped.width, cropped.height]).toEqual([64, 64]);
    for (const [channel, value] of cropped.pixels[0].entries()) {
      expect(
        Math.abs(value - large.pixels[1][channel]),
        "Center crop retains the sun",
      ).toBeLessThan(8);
    }

    for (const url of [variantUrl(large.src, "w731"), variantUrl(large.src, "w600", "bogus")]) {
      const response = await fetch(url, { redirect: "manual" });
      expect(response.status, `GET ${new URL(url).pathname}`).toBe(302);
      expect(response.headers.get("location")).toBe(new URL(large.src).pathname);
      await response.arrayBuffer();
    }
    console.log("Image variant bytes", {
      harborOriginal: harbor.original.bytes.length,
      harborOptimized: harbor.optimized.bytes.length,
      smallOriginal: small.original.bytes.length,
      smallOptimized: small.optimized.bytes.length,
      largeOriginal: large.original.bytes.length,
      largeOptimized: large.optimized.bytes.length,
      scaled: scaled.bytes.length,
      crop: crop.bytes.length,
    });
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
