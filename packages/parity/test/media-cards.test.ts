import { readFileSync } from "node:fs";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { createDraft, expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import {
  audio,
  video,
  file,
  fileTitle,
  fileCaption,
  editorCard,
  insertCard,
} from "../media-fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { publication } from "../target";

const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

const audioTitle = "Harbor signal & bells";
const postPath = "/" + fixture.slug + "/";
const cardLocations = {
  file: "File card goes here.",
  audio: "Audio card goes here.",
  video: "Video card goes here.",
};

function mediaNodes(lexical: string) {
  return JSON.parse(lexical).root.children.filter((node: { type: string }) =>
    ["file", "audio", "video"].includes(node.type),
  );
}

async function addCard(page: Page, kind: keyof typeof cardLocations) {
  // Koenig opens its picker after insertion. Let that finish before choosing the file.
  const [chooser, card] = await Promise.all([
    page.waitForEvent("filechooser"),
    insertCard(page, kind, cardLocations[kind]),
  ]);
  const input = card.locator('input[type="file"]');
  expect(
    await input.evaluate((node, picker) => node === picker, chooser.element()),
    `${kind} picker`,
  ).toBe(true);
  await expectEditing(card, `${kind} picker`);
  return input;
}

async function expectEditing(card: Locator, step: string) {
  // Clicking here would hide a lost selection or a read-only metadata field.
  await expect
    .poll(
      () =>
        card.evaluate((node) => [
          node.getAttribute("data-kg-card-selected"),
          node.getAttribute("data-kg-card-editing"),
        ]),
      { message: `Selected and editing at ${step}` },
    )
    .toEqual(["true", "true"]);
}

async function uploadUrl(page: Page, kind: "file" | "audio" | "video" | "thumbnail") {
  const resource = kind === "file" ? "files" : "media";
  const method = kind === "thumbnail" ? "PUT" : "POST";
  const path = admin + resource + (kind === "thumbnail" ? "/thumbnail/upload/" : "/upload/");
  const response = await page
    .waitForResponse(
      (result) => new URL(result.url()).pathname === path && result.request().method() === method,
    )
    .catch((cause: unknown) => {
      throw new Error(`Expected ${method} ${path} for ${kind}`, { cause });
    });
  expect(response.status(), `Browser ${kind} upload`).toBe(kind === "thumbnail" ? 200 : 201);
  const payload = await response.json();
  const rows = payload[resource];
  expect(rows, `Upload response has one ${resource} entry`).toHaveLength(1);
  const url = new URL(rows[0].url);
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.pathname).toMatch(new RegExp(`^/content/${resource}/\\d{4}/\\d{2}/`));
  return url.href;
}

async function uploadCards(page: Page) {
  const body = page.getByTestId("editor-body");
  await body.getByText(fixture.body, { exact: true }).click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  for (const location of Object.values(cardLocations)) {
    await expectCaretAtEnd(body.locator("p").last(), "Media paragraph");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(location);
  }

  await expect
    .poll(() => body.locator("p").allTextContents(), {
      message: "Separate media marker paragraphs before editing",
    })
    .toEqual([fixture.body, ...Object.values(cardLocations)]);

  const fileInput = await addCard(page, "file");
  const fileCard = editorCard(page, "file");
  const [rejected] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === admin + "files/upload/" &&
        response.request().method() === "POST",
    ),
    fileInput.setInputFiles({ ...file, name: "sailing-times.exe" }),
  ]);
  expect(rejected.status(), "Reject a file with an unsupported extension").toBe(415);
  expect((await rejected.json()).errors[0].type).toBe("UnsupportedMediaTypeError");
  await fileCard.getByTestId("media-placeholder-errors").waitFor();
  const [fileUrl] = await Promise.all([uploadUrl(page, "file"), fileInput.setInputFiles(file)]);
  await fileCard.locator('[data-kg-file-card="fileTitle"]').waitFor();
  await expectEditing(fileCard, "file replacement");
  await fileCard.locator('[data-kg-file-card="fileTitle"]').fill(fileTitle);
  await fileCard.locator('[data-kg-file-card="fileDescription"]').fill(fileCaption);

  const audioInput = await addCard(page, "audio");
  const [audioUrl] = await Promise.all([uploadUrl(page, "audio"), audioInput.setInputFiles(audio)]);
  const title = editorCard(page, "audio").getByTestId("audio-title");
  await expect.poll(() => title.inputValue()).toBe("Harbor signal");
  await expectEditing(editorCard(page, "audio"), "audio upload");
  await title.fill(audioTitle);

  const videoMarker = body.getByText(cardLocations.video, { exact: true });
  await expect
    .poll(() => videoMarker.count(), {
      message: "Video marker paragraph after editing the audio title",
    })
    .toBe(1);
  const videoInput = await addCard(page, "video");
  const [videoUrl, thumbnailUrl] = await Promise.all([
    uploadUrl(page, "video"),
    uploadUrl(page, "thumbnail"),
    videoInput.setInputFiles(video),
  ]);
  await expect
    .poll(() => editorCard(page, "video").getByAltText("Video thumbnail").getAttribute("src"))
    .toBe(thumbnailUrl);
  await expectEditing(editorCard(page, "video"), "video upload");

  const postTitle = page.getByTestId("editor-title-input");
  await postTitle.click();
  await postTitle.press("ControlOrMeta+s");
  return { fileUrl, audioUrl, videoUrl, thumbnailUrl };
}

type Uploads = Awaited<ReturnType<typeof uploadCards>>;

async function screenshot(page: Page, scene: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({
    path: `test-results/media-cards/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

async function checkReopenedCards(page: Page, thumbnailUrl: string) {
  const cards = page.getByTestId("editor-body").locator("[data-kg-card]");
  await expect
    .poll(() =>
      cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-kg-card"))),
    )
    .toEqual(["file", "audio", "video"]);
  const fileCard = editorCard(page, "file");
  expect(await fileCard.locator('[data-kg-file-card="fileTitle"]').inputValue()).toBe(fileTitle);
  expect(await fileCard.locator('[data-kg-file-card="fileDescription"]').inputValue()).toBe(
    fileCaption,
  );
  expect(await fileCard.locator('[data-kg-file-card="dataset"]').innerText()).toContain(file.name);
  const audioCard = editorCard(page, "audio");
  expect(await audioCard.getByTestId("audio-title").inputValue()).toBe(audioTitle);
  expect(await audioCard.getByTestId("media-duration").innerText()).toBe("0:03");
  const thumbnail = editorCard(page, "video").getByAltText("Video thumbnail");
  expect(await thumbnail.getAttribute("src")).toBe(thumbnailUrl);
  await thumbnail.evaluate((image: HTMLImageElement) => image.decode());
}

async function checkPlayer(card: Locator, kind: "audio" | "video", expectedUrl: string) {
  const player = card.locator(kind);
  expect(await player.getAttribute("src")).toBe(expectedUrl);
  expect(await player.getAttribute("preload")).toBe("metadata");
  const mediaState = () =>
    player.evaluate((element: HTMLMediaElement) => ({
      paused: element.paused,
      currentTime: element.currentTime,
      duration: element.duration,
      error: element.error?.code,
    }));
  await expect
    .poll(async () => (await mediaState()).duration, { timeout: 8000 })
    .toBeGreaterThan(2.8);
  expect((await mediaState()).duration).toBeLessThan(3.1);
  const play =
    kind === "audio"
      ? card.getByRole("button", { name: "Play audio" })
      : card.locator(".kg-video-large-play-icon");
  await play.click();
  await expect.poll(async () => (await mediaState()).currentTime).toBeGreaterThan(0.15);
  const pause = card.getByRole("button", { name: `Pause ${kind}` });
  await pause.click();
  expect(await mediaState()).toMatchObject({ paused: true, error: undefined });
}

async function checkPublicCards(reader: Page, uploads: Uploads, expectedHtml: string) {
  const response = await reader.goto(postPath);
  expect(response?.status()).toBe(200);
  const html = await response!.text();
  // Alter a copy of the rendered response to prove a missing poster is detected.
  const observed =
    import.meta.env.MODE === "changed"
      ? html.replace(`data-kg-thumbnail="${uploads.thumbnailUrl}"`, 'data-kg-thumbnail=""')
      : html;
  expect(
    observed.includes(expectedHtml),
    "Source retains the saved file, audio, video and thumbnail markup",
  ).toBe(true);

  const article = reader.getByRole("article");
  expect(await article.getByRole("heading", { level: 1 }).innerText()).toBe(fixture.title);
  const cards = article.locator(".gh-content > .kg-card");
  expect(
    await cards.evaluateAll((nodes) =>
      nodes.map((node) =>
        Array.from(node.classList).find((name) =>
          ["kg-file-card", "kg-audio-card", "kg-video-card"].includes(name),
        ),
      ),
    ),
  ).toEqual(["kg-file-card", "kg-audio-card", "kg-video-card"]);

  const fileCard = cards.and(reader.locator(".kg-file-card"));
  expect(await fileCard.locator(".kg-file-card-title").innerText()).toBe(fileTitle);
  const caption = fileCard.locator(".kg-file-card-caption");
  expect(await caption.innerText()).toBe(fileCaption);
  expect(await fileCard.locator(".kg-file-card-filename").innerText()).toBe(file.name);
  const link = fileCard.getByRole("link");
  expect(await link.getAttribute("href")).toBe(uploads.fileUrl);
  expect(await link.getAttribute("download")).toBe("");

  const audioCard = cards.and(reader.locator(".kg-audio-card"));
  expect(await audioCard.locator(".kg-audio-title").innerText()).toBe(audioTitle);
  const videoCard = cards.and(reader.locator(".kg-video-card"));
  expect(await videoCard.getAttribute("data-kg-thumbnail")).toBe(uploads.thumbnailUrl);
  const videoPlayer = videoCard.locator("video");
  expect(
    await videoPlayer.evaluate((element) => getComputedStyle(element).backgroundImage),
  ).toContain(uploads.thumbnailUrl);
  expect(await videoPlayer.getAttribute("playsinline")).toBe("");
  expect(await videoPlayer.getAttribute("width")).toBe("160");
  expect(await videoPlayer.getAttribute("height")).toBe("90");
  const thumbnail = await videoCard.evaluate(async (_element, src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, uploads.thumbnailUrl);
  expect(thumbnail).toEqual([160, 90]);
  await screenshot(reader, "source", true);
  const viewport = reader.viewportSize();
  assert(viewport, "The reader viewport is set");
  const mobile = viewport.width === 390;
  if (mobile && import.meta.env.MODE === "changed-layout") {
    await reader.addStyleTag({
      content: ".kg-file-card .kg-file-card-contents { margin-bottom: 4px !important; }",
    });
  }
  const captionLayout = await caption.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = Array.from(range.getClientRects());
    const bounds = element.getBoundingClientRect();
    return {
      lines: lines.length,
      fits: lines.every(
        (line) =>
          line.left >= bounds.left - 1 &&
          line.right <= bounds.right + 1 &&
          line.top >= bounds.top - 1 &&
          line.bottom <= bounds.bottom + 1,
      ),
    };
  });
  expect(captionLayout, `File caption at ${viewport.width}px`).toEqual({
    lines: mobile ? 2 : 1,
    fits: true,
  });
  for (const [kind, card, expectedHeight] of [
    // The Source 1.7.7 fixture grows when the caption wraps at 390px.
    ["File", fileCard, mobile ? 117.46875 : 102],
    ["Audio", audioCard, 104],
  ] as const) {
    const label = `${kind} card at ${viewport.width}px`;
    const box = await card.boundingBox();
    assert(box, `${label} has a visible box`);
    expect
      .soft(
        Math.abs(box.height - expectedHeight),
        `${label} height ${box.height}px, expected ${expectedHeight}px`,
      )
      .toBeLessThan(2);
    expect
      .soft(
        Math.abs(box.width - (viewport.width === 1280 ? 720 : 341)),
        `${label} width ${box.width}px`,
      )
      .toBeLessThan(2);
  }
  const videoLabel = `Video player at ${viewport.width}px`;
  const bounds = await videoPlayer.boundingBox();
  assert(bounds, `${videoLabel} has a visible box`);
  expect(bounds.width / bounds.height, `${videoLabel} aspect ratio`).toBeCloseTo(16 / 9, 1);
  expect(bounds.x + bounds.width, `${videoLabel} right edge`).toBeLessThanOrEqual(viewport.width);
  expect(bounds.x, `${videoLabel} left edge`).toBeGreaterThanOrEqual(0);

  const [download] = await Promise.all([reader.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toBe(file.name);
  expect(readFileSync((await download.path())!)).toEqual(file.buffer);
  await checkPlayer(audioCard, "audio", uploads.audioUrl);
  await checkPlayer(videoCard, "video", uploads.videoUrl);
}

test("Upload, reopen and publish a file, audio and video in Koenig", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2411);
  const { origin } = target;
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    browser = await chromium.launch({ channel: "chrome" });
    const staff = await openPage(browser, origin);
    await staff.setViewportSize(viewports[0]);
    const id = await createDraft(staff, origin);
    const read = async () => {
      const response = await staff.request.get(admin + "posts/" + id + "/?formats=lexical,html");
      expect(response.status()).toBe(200);
      return (await response.json()).posts[0];
    };
    await staff.keyboard.press("ControlOrMeta+s");
    await expect.poll(async () => (await read()).html, { timeout: 10_000 }).toBe(fixture.html);
    const uploads = await uploadCards(staff);
    const { fileUrl, audioUrl, videoUrl, thumbnailUrl } = uploads;
    const savedCards = [
      {
        type: "file",
        version: 1,
        src: fileUrl,
        fileName: file.name,
        fileTitle,
        fileCaption,
        fileSize: file.buffer.length,
      },
      {
        type: "audio",
        version: 1,
        src: audioUrl,
        mimeType: audio.mimeType,
        title: audioTitle,
        duration: 3,
      },
      {
        type: "video",
        version: 1,
        src: videoUrl,
        mimeType: video.mimeType,
        fileName: video.name,
        thumbnailSrc: thumbnailUrl,
        width: 160,
        height: 90,
      },
    ];
    await expect
      .poll(async () => mediaNodes((await read()).lexical), { timeout: 12_000 })
      .toMatchObject(savedCards);
    const draft = await read();
    expect(draft.status).toBe("draft");
    expect(draft.lexical).not.toMatch(/blob:/);

    await staff.reload();
    await staff.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
    for (const viewport of viewports) {
      await staff.setViewportSize(viewport);
      await checkReopenedCards(staff, thumbnailUrl);
      await screenshot(staff, "admin");
    }
    await staff.setViewportSize(viewports[0]);
    await publish(staff, id);
    const published = await read();
    expect(published).toMatchObject({
      id,
      status: "published",
      visibility: "public",
      html: draft.html,
    });
    // Reopening can normalize the direction of the trailing empty paragraph.
    expect(mediaNodes(published.lexical)).toStrictEqual(mediaNodes(draft.lexical));
    await singlePostFixture(staff.request, origin);

    for (const viewport of viewports) {
      const reader = await openPage(browser, origin);
      try {
        await reader.setViewportSize(viewport);
        await checkPublicCards(reader, uploads, published.html);
      } finally {
        await reader.close();
      }
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
