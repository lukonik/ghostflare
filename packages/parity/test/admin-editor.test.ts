import { chromium, type Locator, type Page } from "playwright";
import { expect, test } from "vitest";
import { createDraft } from "../browser";
import { fixture } from "../fixture";
import { singlePostFixture } from "../publication";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };

async function focused(control: Locator) {
  await expect.poll(() => control.evaluate((node) => node === document.activeElement)).toBe(true);
}

async function capture(page: Page, name: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/admin-editor/${worker ? "worker" : "ghost"}-${name}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function exercise(page: Page, id: string, suffix: string) {
  const path = "/ghost/api/admin/posts/" + id + "/";
  async function read() {
    const result = await page.request.get(path + "?formats=lexical,html");
    expect(result.status()).toBe(200);
    return (await result.json()).posts[0];
  }
  const title = page.getByTestId("editor-title-input");
  const body = page.getByTestId("editor-body").getByRole("textbox").first();
  const toggle = page.getByTestId("settings-menu-toggle");
  const preview = page.getByTestId("post-preview-modal");
  const publish = page.getByTestId("publish-flow-modal");
  const before = await read();
  await page.reload();
  await body.getByText(fixture.body, { exact: true }).waitFor();
  await page.mouse.move(165, 25);
  await page.getByTestId("editor-word-count").filter({ hasText: "6 words" }).waitFor();
  await capture(page, "draft");
  // Chrome uses the macOS editing key binding for moving to the end of this one-line title.
  await title.press(process.platform === "darwin" ? "Control+e" : "Control+End");
  expect(
    await title.evaluate(
      (element: HTMLTextAreaElement) =>
        element.selectionStart === element.value.length &&
        element.selectionEnd === element.value.length,
    ),
    "Title caret is at the end before moving focus to the body",
  ).toBe(true);
  await page.keyboard.press("ArrowDown");
  await focused(body);
  await title.press("ControlOrMeta+.");
  const tags = page.getByTestId("settings-tags-input");
  await tags.click({ trial: true });
  await focused(title);
  await capture(page, "settings");
  await tags.focus();
  await page.keyboard.press("ControlOrMeta+.");
  await tags.waitFor({ state: "hidden" });
  await focused(toggle);

  // Refuse the first explicit save at the browser boundary on both publications.
  const revised = fixture.title + " " + suffix;
  const problem = "Could not save this revision.";
  let writes = 0;
  await page.route(
    (url) => url.pathname === path,
    (route) => {
      if (route.request().method() !== "PUT" || ++writes > 1) return route.fallback();
      return route.fulfill({
        status: 422,
        json: { errors: [{ type: "ValidationError", message: problem }] },
      });
    },
  );
  await title.fill(revised);
  const [failed] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === path && response.request().method() === "PUT",
    ),
    title.press("ControlOrMeta+s"),
  ]);
  expect(failed.status()).toBe(422);
  expect(failed.request().postDataJSON().posts[0].title).toBe(revised);
  const retry = page.getByTestId("editor-save-error").getByRole("button", { name: "Retry" });
  await retry.waitFor();
  expect(await page.getByTestId("editor-save-error").innerText()).toContain(problem);
  await capture(page, "save-error");
  expect(await title.inputValue()).toBe(revised);
  expect(await read()).toMatchObject({
    title: before.title,
    updated_at: before.updated_at,
    lexical: before.lexical,
  });
  await retry.focus();
  await focused(retry);
  expect(writes).toBe(1);
  await page.keyboard.press("Enter");
  await retry.waitFor({ state: "hidden" });
  await expect.poll(async () => (await read()).title).toBe(revised);
  expect(writes).toBe(2);

  const finalTitle = revised + " edition";
  await title.fill(finalTitle);
  await title.press("ControlOrMeta+p");
  await preview.waitFor();
  const frame = preview.frameLocator('iframe[src*="/p/"]').first();
  await frame.getByRole("heading", { name: finalTitle, level: 1 }).waitFor();
  await frame.getByText(fixture.body, { exact: true }).first().waitFor();
  await capture(page, "preview");
  await page.keyboard.press("ControlOrMeta+p");
  await preview.waitFor({ state: "hidden" });
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await publish.getByTestId("publish-continue").waitFor();
  await capture(page, "publish");
  await page.keyboard.press("Escape");
  await publish.waitFor({ state: "hidden" });
  const saved = await read();
  expect(
    changed ? { ...saved, status: "published" } : saved,
    "Dismissing Publish keeps the saved draft",
  ).toMatchObject({
    title: finalTitle,
    status: "draft",
    html: fixture.html,
  });
  await page.reload();
  await body.getByText(fixture.body, { exact: true }).waitFor();
  expect(await title.inputValue()).toBe(finalTitle);
}

test("Navigate the draft by keyboard, retry a rejected save, preview and cancel publishing", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2406);
  try {
    if ("start" in target) target.start?.();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        baseURL: target.origin,
        viewport: desktop,
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(8000);
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === target.origin ? route.continue() : route.abort(),
      );
      const id = await createDraft(page, target.origin);
      await page.keyboard.press("ControlOrMeta+s");
      await expect
        .poll(
          async () => {
            const response = await page.request.get(
              "/ghost/api/admin/posts/" + id + "/?formats=html",
            );
            return (await response.json()).posts[0].html;
          },
          { timeout: 12000 },
        )
        .toBe(fixture.html);
      await singlePostFixture(page.request, target.origin);
      await exercise(page, id, "morning");
      await page.setViewportSize(mobile);
      await exercise(page, id, "evening");

      // Enter from the title inserts a paragraph ahead of existing content.
      const title = page.getByTestId("editor-title-input");
      await title.press("Enter");
      await focused(page.getByTestId("editor-body").getByRole("textbox").first());
      await page.keyboard.insertText("First crossing.");
      await page.keyboard.press("ControlOrMeta+s");
      await expect
        .poll(
          async () => {
            const response = await page.request.get(
              "/ghost/api/admin/posts/" + id + "/?formats=html",
            );
            return (await response.json()).posts[0].html;
          },
          { timeout: 10000 },
        )
        .toBe("<p>First crossing.</p>" + fixture.html);
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});
