import type { FileChooser, Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { audio, file, insertCard, video } from "../media-fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const assets = { file, audio, video };
type Kind = keyof typeof assets;
type DocumentType = "post" | "page";
type Stage = "inserted" | "failed" | "retry-picker" | "uploaded" | "visibility" | "deselected";
const markers = {
  file: "Attach the harbor timetable.",
  audio: "Listen to the harbor signal.",
  video: "Watch the harbor crossing.",
};
const kinds: Kind[] = ["file", "audio", "video"];
const changed = import.meta.env.MODE === "changed";

const metadata: Record<Kind, string> = {
  file: '[data-kg-file-card="fileDescription"]',
  audio: '[data-testid="audio-title"]',
  video: '[data-testid="video-card-caption"] [contenteditable]',
};

async function observation(card: Locator, kind: Kind) {
  return card.evaluate((node, metadataSelector) => {
    const active = document.activeElement;
    const visibility = { visibilityProperty: true, opacityProperty: true };
    const metadataField = node.querySelector(metadataSelector);
    const field = metadataField?.checkVisibility(visibility) ? metadataField : null;
    const settings = node.querySelector("[data-kg-settings-panel]");
    const panel = settings?.checkVisibility(visibility) ? settings : null;
    const shadow = getComputedStyle(node).boxShadow;
    const greenOutline = [
      ...shadow.matchAll(/rgb\((\d+), (\d+), (\d+)\) 0px 0px 0px (\d+)px/g),
    ].find(([, red, green, blue]) => Number(green) > Math.max(Number(red), Number(blue)));
    const focus =
      !active || active === document.body
        ? "body"
        : node.contains(active)
          ? active === field
            ? "metadata"
            : active.getAttribute("name") || active.tagName
          : active.closest('[data-testid="editor-body"]')
            ? "editor"
            : "outside";
    return {
      selected: node.getAttribute("data-kg-card-selected") === "true",
      editing: node.getAttribute("data-kg-card-editing") === "true",
      focus,
      metadata: !field
        ? "hidden"
        : field.matches(":read-only") && field.getAttribute("contenteditable") !== "true"
          ? "read-only"
          : "editable",
      tabs: [...(panel?.querySelectorAll('button[data-testid^="tab-"]') ?? [])].map((tab) =>
        tab.textContent?.trim(),
      ),
      audience: [...(panel?.querySelectorAll('[data-testid="visibility-settings"]') ?? [])].map(
        (group) => ({
          name: group.querySelector("p")?.textContent?.trim(),
          options: [...group.querySelectorAll('[data-testid^="visibility-toggle-"]')].map(
            (option) => ({
              label: option.parentElement?.closest("label")?.textContent?.trim(),
              on: option.querySelector("input")?.checked,
            }),
          ),
        }),
      ),
      outline: greenOutline ? Number(greenOutline[4]) : 0,
    };
  }, metadata[kind]);
}

async function checkState(
  page: Page,
  card: Locator,
  documentType: DocumentType,
  kind: Kind,
  stage: Stage,
) {
  // Match the pointer position across targets without clicking the card.
  await page.mouse.move(1, 1);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const state = await observation(card, kind);
  const scene = `${documentType}-${kind}-${stage}`;
  const selected = stage !== "deselected";
  const populated = stage === "uploaded" || stage === "visibility";
  const tabs = !selected
    ? []
    : kind !== "video"
      ? ["Visibility"]
      : populated
        ? ["Design", "Visibility"]
        : [];
  const audience =
    tabs.includes("Visibility") && (kind !== "video" || stage === "visibility")
      ? [
          {
            name: "Web",
            options: [
              { label: "Public visitors", on: true },
              { label: "Free members", on: true },
            ],
          },
          ...(documentType === "post"
            ? [{ name: "Email", options: [{ label: "Free members", on: true }] }]
            : []),
        ]
      : [];
  if (changed && scene === "post-audio-uploaded") state.metadata = "read-only";
  if (changed && scene === "page-video-visibility") state.audience = [];
  expect.soft(state, scene).toEqual({
    selected,
    editing: selected,
    focus:
      stage === "retry-picker"
        ? "placeholder-button"
        : stage === "uploaded"
          ? "body"
          : stage === "visibility"
            ? "BUTTON"
            : "editor",
    metadata:
      populated || (kind === "video" && selected)
        ? "editable"
        : !selected && kind === "audio"
          ? "read-only"
          : "hidden",
    tabs,
    audience,
    outline: selected ? 2 : 0,
  });
  if (changed || stage === "retry-picker") return;
  await card.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({
    path: `test-results/media-selection/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

function waitForPicker(page: Page, message: string) {
  return page.waitForEvent("filechooser").catch((cause: unknown) => {
    throw new Error(message, { cause });
  });
}

function pickAgain(page: Page, card: Locator, scene: string) {
  return Promise.all([
    waitForPicker(page, `${scene} retry picker did not open`),
    card.getByTestId("media-placeholder").getByRole("button").click(),
  ]).then(([picker]) => picker);
}

function upload(page: Page, kind: Kind, picker: FileChooser, failed: boolean) {
  const uploaded = page.waitForResponse((response) => {
    const request = response.request();
    const resource = kind === "file" ? "files" : "media";
    return (
      request.method() === "POST" &&
      new URL(response.url()).pathname === `${admin}${resource}/upload/`
    );
  });
  const poster =
    kind === "video"
      ? page.waitForResponse(
          (response) =>
            response.request().method() === "PUT" &&
            new URL(response.url()).pathname === `${admin}media/thumbnail/upload/`,
        )
      : undefined;
  const asset = !failed
    ? assets[kind]
    : kind === "file"
      ? { ...file, name: "sailing-times.exe" }
      : kind === "audio"
        ? { ...audio, name: "short.wav", buffer: audio.buffer.subarray(0, 8) }
        : video;
  return Promise.all([uploaded, poster, picker.setFiles(asset)]);
}

async function compareCards(page: Page, documentType: DocumentType) {
  const body = page.getByTestId("editor-body");
  for (const kind of kinds) {
    const scene = `${documentType}-${kind}`;
    const [picker, card] = await Promise.all([
      waitForPicker(page, `${scene} insertion picker did not open`),
      insertCard(page, kind, markers[kind]),
    ]);
    await card.getByTestId("media-placeholder").waitFor();
    expect(
      await picker
        .element()
        .evaluate(
          (input, cardType) =>
            input instanceof HTMLInputElement &&
            input.closest("[data-kg-card]")?.getAttribute("data-kg-card") === cardType,
          kind,
        ),
      `${scene} opens its own picker`,
    ).toBe(true);
    await checkState(page, card, documentType, kind, "inserted");

    if (kind === "video") {
      await page.route(
        `**${admin}media/thumbnail/upload/`,
        (route) =>
          route.fulfill({
            status: 415,
            json: {
              errors: [{ type: "UnsupportedMediaTypeError", message: "Unsupported thumbnail" }],
            },
          }),
        { times: 1 },
      );
    }
    const [rejected, failedPoster] = await upload(page, kind, picker, true);
    expect(rejected.status(), `${scene} initial upload`).toBe(kind === "file" ? 415 : 201);
    if (kind === "video") expect(failedPoster?.status()).toBe(415);
    if (kind === "audio") {
      await card.locator('input[name="audio-input"]').waitFor({ state: "attached" });
      expect(await card.getByTestId("audio-upload-errors").count()).toBe(0);
    } else {
      const error = card.getByTestId("media-placeholder-errors");
      await error.waitFor();
      expect
        .soft(await error.innerText(), `${scene} unsupported upload message`)
        .toBe("Request contains an unknown or unsupported file type.");
    }
    await checkState(page, card, documentType, kind, "failed");

    const retry = await pickAgain(page, card, scene);
    await checkState(page, card, documentType, kind, "retry-picker");
    const [uploaded, poster] = await upload(page, kind, retry, false);
    expect(uploaded.status()).toBe(201);
    if (kind === "video") {
      assert(poster, "Expected a response for the retry thumbnail");
      expect(poster.status()).toBe(200);
      const url = (await poster.json()).media[0].url;
      const thumbnail = card.getByAltText("Video thumbnail");
      await expect.poll(() => thumbnail.getAttribute("src")).toBe(url);
      await thumbnail.evaluate((image: HTMLImageElement) => image.decode());
    } else if (kind === "audio") {
      await card.getByTestId("audio-card-populated").waitFor();
    } else {
      await card.locator('[data-kg-file-card="fileTitle"]').waitFor();
    }
    await checkState(page, card, documentType, kind, "uploaded");
    if (kind === "video") {
      await expect.soft(await card.getByTestId("tab-contents-design").isVisible()).toBe(true);
      await card.getByTestId("tab-visibility").click();
      await card.getByTestId("tab-contents-visibility").waitFor();
      await checkState(page, card, documentType, kind, "visibility");
    }
    await body.getByText("End of the media draft.", { exact: true }).click();
    await expect.poll(() => card.getAttribute("data-kg-card-selected")).toBe("false");
    await checkState(page, card, documentType, kind, "deselected");
  }
}

test("Compare media selection through insertion, upload failure and retry on drafts", async () => {
  await withMemberPublication(
    async ({ page, password }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const login = await page.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);

      const { root } = JSON.parse(content(fixture.body).lexical);
      const lexical = JSON.stringify({
        root: {
          ...root,
          children: [...Object.values(markers), "End of the media draft."].map(
            (marker) => JSON.parse(content(marker).lexical).root.children[0],
          ),
        },
      });
      for (const documentType of ["post", "page"] as const) {
        const collection = documentType + "s";
        const response = await page.request.post(admin + collection + "/", {
          data: { [collection]: [{ title: "Harbor media", lexical }] },
        });
        expect(response.status()).toBe(201);
        const [{ id }] = (await response.json())[collection];
        await page.goto(`/ghost/#/editor/${documentType}/${id}/`);
        await page.getByTestId("editor-body").getByText(markers.file, { exact: true }).waitFor();
        await compareCards(page, documentType);
      }
    },
    { port: 2672 },
  );
});
