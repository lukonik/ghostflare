import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page, type Response } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import {
  createResponsiveImage,
  decodeImage,
  imageSizeUrl,
  responsiveImage,
} from "../responsive-fixture";
import { publication } from "../target";

const alt = "Sunrise over the ferry dock";
const path = `/${fixture.slug}/`;
const sizes = "(min-width: 720px) 720px";
const { width, height, mimeType } = responsiveImage;
const viewports = [
  { width: 1280, height: 800, requestedWidth: 1000, renderedWidth: 720 },
  { width: 390, height: 844, requestedWidth: 600, renderedWidth: 342 },
];

async function publishImage(staff: Page, src: string) {
  const lexical = JSON.parse(content(fixture.body).lexical);
  lexical.root.children.push({
    type: "image",
    version: 1,
    src,
    width,
    height,
    alt,
    cardWidth: "regular",
    caption: "",
    title: "",
    href: "",
  });
  const draft = await staff.request.post(admin + "posts/", {
    data: {
      posts: [
        {
          slug: fixture.slug,
          title: fixture.title,
          status: "draft",
          lexical: JSON.stringify(lexical),
        },
      ],
    },
  });
  expect(draft.status(), "Create a post with an image card").toBe(201);
  const [post] = (await draft.json()).posts;
  const published = await staff.request.put(`${admin}posts/${post.id}/`, {
    data: { posts: [{ updated_at: post.updated_at, status: "published" }] },
  });
  expect(published.status(), "Publish the image post").toBe(200);
}

async function checkPixels(
  page: Page,
  body: Uint8Array,
  expectedWidth: number,
  original: Awaited<ReturnType<typeof decodeImage>>,
) {
  const decoded = await decodeImage(page, body, mimeType);
  const expectedHeight = Math.round((expectedWidth * height) / width);
  expect([decoded.width, decoded.height], "Decoded PNG dimensions").toEqual([
    expectedWidth,
    expectedHeight,
  ]);
  for (const [sample, pixel] of decoded.pixels.entries()) {
    expect(pixel, `R/G/B/A at landmark ${sample}`).toEqual(original.pixels[sample]);
  }
  return { width: decoded.width, height: decoded.height, bytes: body.byteLength };
}

async function readSource(
  reader: Page,
  src: string,
  viewport: (typeof viewports)[number],
  original: Awaited<ReturnType<typeof decodeImage>>,
  originalBytes: number,
) {
  await reader.setViewportSize({ width: viewport.width, height: viewport.height });
  const assets: Response[] = [];
  reader.on("response", (response) => {
    if (response.request().resourceType() === "image") assets.push(response);
  });
  const navigation = await reader.goto(path);
  assert(navigation, "Expected a Source article response");
  expect(navigation.status()).toBe(200);
  expect(await reader.locator("h1.gh-article-title").innerText()).toBe(fixture.title);

  const selector = ".gh-content figure.kg-image-card img.kg-image";
  const attributes = ["src", "srcset", "sizes", "width", "height", "alt", "loading"];
  const expected = [
    src,
    [600, 1000, 1600, width]
      .map(
        (candidate) => `${candidate === width ? src : imageSizeUrl(src, candidate)} ${candidate}w`,
      )
      .join(", "),
    sizes,
    String(width),
    String(height),
    alt,
    "lazy",
  ];
  const rawAttributes = await reader.evaluate(
    ({ html, selector, attributes }) => {
      const raw = new DOMParser().parseFromString(html, "text/html").querySelector(selector);
      return attributes.map((key) => raw?.getAttribute(key));
    },
    { html: await navigation.text(), selector, attributes },
  );
  expect(rawAttributes, "Image card attributes in the Source response").toEqual(expected);

  const image = reader.locator(selector);
  await image.scrollIntoViewIfNeeded();
  const rendered = await image.evaluate(async (element: HTMLImageElement, attributes) => {
    await element.decode();
    const { width, height } = element.getBoundingClientRect();
    return {
      attributes: attributes.map((key) => element.getAttribute(key)),
      url: element.currentSrc,
      width,
      height,
      scale: window.devicePixelRatio,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  }, attributes);
  expect(rendered.attributes, "Image card attributes in Chrome").toEqual(expected);
  expect(rendered.scale, "Chrome device pixel ratio").toBe(1);
  expect(rendered.overflow, "Source article viewport overflow").toBe(0);
  expect(Math.abs(rendered.width - viewport.renderedWidth), "Rendered image width").toBeLessThan(2);
  expect(rendered.height, "Rendered image height preserves the original aspect ratio").toBeCloseTo(
    (rendered.width * height) / width,
    0,
  );

  const asset = assets.find((response) => response.url() === rendered.url);
  assert(asset, "Chrome must request the selected image from the publication");
  expect(asset.status(), "Status of the selected image response").toBe(200);
  expect(asset.request().redirectedFrom(), "The selected variant response is direct").toBeNull();
  expect(await asset.headerValue("content-type")).toBe(mimeType);
  const variant = await checkPixels(reader, await asset.body(), viewport.requestedWidth, original);
  expect(variant.bytes, "Selected variant is smaller than the uploaded PNG").toBeLessThan(
    originalBytes,
  );
  await reader.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  await reader.screenshot({
    path: `test-results/responsive-images/${worker ? "worker" : "ghost"}-source-${viewport.width}.png`,
    animations: "disabled",
  });
  return { url: rendered.url, rendered: [rendered.width, rendered.height], ...variant };
}

test("Serve responsive image cards, their source upload and missing media through Source", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2400);
  const { origin } = target;
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    browser = await chromium.launch({ channel: "chrome" });
    const staff = await openPage(browser, origin);
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    const setup = await staff.request.post(admin + "authentication/setup/", {
      data: { setup: [{ name, email, blogTitle, password }] },
    });
    expect(setup.status()).toBe(201);
    const session = await staff.request.post(admin + "session/", {
      data: { username: email, password },
    });
    expect(session.status()).toBe(201);

    const file = await createResponsiveImage(staff);
    const upload = await staff.request.post(admin + "images/upload/", {
      multipart: { file, ref: file.name },
    });
    expect(upload.status()).toBe(201);
    const [record] = (await upload.json()).images as { url: string; ref: string }[];
    const { url: src } = record;
    expect(record.ref).toBe(file.name);
    expect(new URL(src).origin).toBe(origin);
    expect(new URL(src).pathname).toMatch(/^\/content\/images\/\d{4}\/\d{2}\/Ferry-panorama\.png$/);
    await singlePostFixture(staff.request, origin);
    await publishImage(staff, src);

    const read = async (url: string) => {
      const response = await fetch(url, { redirect: "manual" });
      expect(response.status, `GET ${new URL(url).pathname}`).toBe(200);
      expect(response.headers.get("content-type")).toBe(mimeType);
      return Buffer.from(await response.arrayBuffer());
    };
    const originalBytes = await read(src.replace(/\.png$/, "_o.png"));
    expect(originalBytes.equals(file.buffer), "The _o upload retains the submitted PNG bytes").toBe(
      true,
    );
    const original = await decodeImage(staff, originalBytes, mimeType);
    expect([original.width, original.height]).toEqual([width, height]);

    const fallback = await checkPixels(staff, await read(src), width, original);
    expect(fallback.bytes).toBeLessThanOrEqual(originalBytes.length);
    const largerVariant = await checkPixels(
      staff,
      await read(imageSizeUrl(src, 1600)),
      1600,
      original,
    );
    const missing = src.replace(/\.png$/, "-missing.png");
    for (const url of [missing, imageSizeUrl(missing, 600)]) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await fetch(url, { redirect: "manual" });
        expect(response.status, `GET ${new URL(url).pathname}`).toBe(404);
        expect(response.headers.get("location")).toBeNull();
        expect(response.headers.get("content-type") ?? "").not.toMatch(/^image\//);
        await response.arrayBuffer();
      }
    }

    // Fresh anonymous contexts prevent Chrome from reusing a larger desktop candidate on mobile.
    const observations = [];
    for (const viewport of viewports) {
      const reader = await openPage(browser, origin);
      observations.push(await readSource(reader, src, viewport, original, originalBytes.length));
      await reader.close();
    }
    const selected = observations.map((observation) => observation.url);
    if (import.meta.env.MODE === "changed") selected[0] = src;
    expect(selected, "Chrome selects the desktop and mobile responsive URLs").toEqual(
      viewports.map(({ requestedWidth }) => imageSizeUrl(src, requestedWidth)),
    );
    console.log("Source media", {
      original: { width, height, bytes: originalBytes.length },
      fallback,
      largerVariant,
      desktop: observations[0],
      mobile: observations[1],
    });
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
