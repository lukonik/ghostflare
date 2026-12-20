import { chromium, type Page, type Response } from "playwright";
import { assert, expect, test } from "vitest";
import { createDraft } from "../browser";
import { fixture } from "../fixture";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const adminPosts = "/ghost/api/admin/posts/";
const postsList = "/ghost/#/posts/";
const revision = " The afternoon ferry was added.";

interface SavedPost {
  id: string;
  url: string;
  title: string;
  slug: string;
  status: "draft" | "scheduled";
  updated_at: string;
  published_at: string | null;
  html: string;
  lexical: string;
  email: unknown;
}

async function readPost(page: Page, id: string): Promise<SavedPost> {
  const response = await page.request.get(`${adminPosts}${id}/?formats=lexical,html`);
  expect(response.status(), "Read the saved post").toBe(200);
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  return posts[0];
}

async function waitForWrite(page: Page, id: string, status: SavedPost["status"]) {
  return page.waitForResponse((response) => {
    return (
      new URL(response.url()).pathname === `${adminPosts}${id}/` &&
      response.request().method() === "PUT" &&
      response.request().postDataJSON()?.posts?.[0]?.status === status
    );
  });
}

async function checkWrite(response: Response, previous: SavedPost, action: string) {
  expect(response.status(), `${action} PUT`).toBe(200);
  expect(response.request().postDataJSON().posts[0].updated_at, `${action} revision`).toBe(
    previous.updated_at,
  );
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  expect(posts[0].id).toBe(previous.id);
  return posts[0] as SavedPost;
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/scheduling/${worker ? "worker" : "ghost"}-${scene}-1280.png`,
    animations: "disabled",
  });
}

async function schedule(
  page: Page,
  previous: SavedPost,
  date: string,
  time: string,
  first: boolean,
) {
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByTestId("publish-setting-publish-at").getByRole("button").click();
  await page.getByRole("radio", { name: "Schedule for later", exact: true }).click();
  const dateInput = page.getByTestId("publish-schedule-date");
  await dateInput.fill(date);
  await dateInput.blur();
  const timeInput = page.getByTestId("publish-schedule-time");
  await timeInput.fill(time);
  await timeInput.blur();
  expect(await dateInput.inputValue()).toBe(date);
  expect(await timeInput.inputValue()).toBe(time);
  if (first) await capture(page, "time-picker");

  await page.getByTestId("publish-continue").click();
  const confirm = page.getByTestId("publish-confirm");
  expect(await confirm.innerText()).toMatch(/^Publish post, on /);
  expect(await page.getByTestId("publish-flow-confirm").innerText()).toContain(time);
  if (first) await capture(page, "final-review");
  const [response] = await Promise.all([
    waitForWrite(page, previous.id, "scheduled"),
    confirm.click(),
  ]);
  const saved = await checkWrite(response, previous, "Schedule");
  expect(saved.status).toBe("scheduled");
  assert(saved.published_at, "Schedule response includes the publication time");
  // Ghost's picker can retain seconds. Both targets persist the chosen UTC minute.
  expect(saved.published_at, "Scheduled UTC minute and whole seconds").toMatch(
    new RegExp(`^${date}T${time}:\\d{2}\\.000Z$`),
  );

  await page.waitForURL((url) => /^#\/posts\/?$/.test(url.hash));
  const celebration = page.getByRole("dialog").filter({ hasText: "All set!" });
  await celebration.getByText(fixture.title, { exact: true }).waitFor();
  await page
    .getByTestId("post-list-item-link")
    .filter({ hasText: fixture.title })
    .filter({ hasText: "Scheduled" })
    .waitFor();
  if (first) await capture(page, "scheduled-confirmation");
  if (first) {
    const preview = await celebration
      .getByText(fixture.title, { exact: true })
      .evaluate((element) => element.closest("a")?.href);
    expect(
      preview === saved.url && new URL(saved.url).pathname.startsWith("/p/"),
      "Shared preview",
    ).toBe(true);
    // Keep both the real clipboard and the preview address out of the test output.
    await page.evaluate((url) => {
      Object.defineProperty(navigator.clipboard, "writeText", {
        value: async (text: string) => {
          document.body.dataset.copiedPreview = String(text === url);
        },
      });
    }, saved.url);
    await celebration.getByRole("button", { name: "Copy link" }).click();
    await expect.poll(() => page.evaluate(() => document.body.dataset.copiedPreview)).toBe("true");
  }
  await celebration.getByRole("button", { name: "Close", exact: true }).first().click();
  await celebration.waitFor({ state: "hidden" });
  return saved.published_at;
}

async function reopen(page: Page, id: string, status: "Scheduled" | "Draft", text: string) {
  await page.goto(postsList);
  const entry = page.getByTestId("post-list-item-link").filter({ hasText: fixture.title });
  await entry.filter({ hasText: status }).click();
  await page.waitForURL((url) => url.hash.replace(/\/$/, "") === `#/editor/post/${id}`);
  await page.getByTestId("editor-status").filter({ hasText: status }).waitFor();
  await page.getByTestId("editor-body").getByText(text, { exact: true }).waitFor();
  expect(await page.getByTestId("editor-title-input").inputValue()).toBe(fixture.title);
}

async function unschedule(page: Page, previous: SavedPost, time: string, captureDialog: boolean) {
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Unschedule", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Unschedule", exact: true });
  await dialog.getByText("This post has been scheduled").waitFor();
  expect(await dialog.innerText()).toContain(time);
  if (captureDialog) await capture(page, "unschedule");
  const confirm = dialog.getByTestId("publish-revert-to-draft");
  const [response] = await Promise.all([waitForWrite(page, previous.id, "draft"), confirm.click()]);
  expect(response.request().postDataJSON().posts[0].published_at, "Clear schedule on revert").toBe(
    null,
  );
  const saved = await checkWrite(response, previous, "Unschedule");
  expect(saved).toMatchObject({ status: "draft", published_at: null });
  await page.getByTestId("editor-status").filter({ hasText: "Draft" }).waitFor();
}

async function checkPrivate(origin: string, post: SavedPost) {
  const admin = origin + adminPosts + post.id + "/";
  const denial = await fetch(admin, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({
      posts: [{ status: "draft", published_at: null, updated_at: post.updated_at }],
    }),
  });
  expect(denial.status, "Anonymous visitor cannot unschedule the post").toBe(403);
  expect((await denial.json()).errors[0].type).toBe("NoPermissionError");
  const response = await fetch(`${origin}/${fixture.slug}/`, { redirect: "manual" });
  expect(response.status, `Anonymous permalink while ${post.status}`).toBe(404);
  const html = await response.text();
  expect(html.includes(fixture.title) || html.includes(fixture.body)).toBe(false);
}

test("Schedule a post, edit and reschedule it, then reopen the canceled draft", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2396);
  try {
    if ("start" in target) target.start?.();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        baseURL: target.origin,
        viewport: { width: 1280, height: 800 },
        serviceWorkers: "block",
        timezoneId: "UTC",
      });
      page.setDefaultTimeout(12_000);
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === target.origin ? route.continue() : route.abort(),
      );
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );

      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const date = tomorrow.toISOString().slice(0, 10);
      const firstTime = "16:20";
      const secondTime = "18:45";
      const revisedText = fixture.body + revision;
      const revisedHtml = `<p>${revisedText}</p>`;
      const id = await createDraft(page, target.origin);
      await page.waitForURL((url) => url.hash.replace(/\/$/, "") === `#/editor/post/${id}`);
      const editable = page.getByTestId("editor-body").getByRole("textbox").first();
      // The draft's first autosave can land while the shared helper is still typing.
      await editable.click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.insertText(fixture.body);
      await page.keyboard.press("ControlOrMeta+s");
      await expect
        .poll(async () => (await readPost(page, id)).html, { timeout: 15_000 })
        .toBe(fixture.html);
      const draft = await readPost(page, id);
      const scheduledAt = await schedule(page, draft, date, firstTime, true);
      await reopen(page, id, "Scheduled", fixture.body);
      const scheduled = await readPost(page, id);
      expect(scheduled).toMatchObject({
        status: "scheduled",
        published_at: scheduledAt,
        html: fixture.html,
        email: null,
      });
      await capture(page, "scheduled-editor");
      await checkPrivate(target.origin, scheduled);
      expect(await readPost(page, id)).toEqual(scheduled);

      await editable.click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.type(revision);
      await page.mouse.move(890, 33);
      const [edit] = await Promise.all([
        waitForWrite(page, id, "scheduled"),
        page.getByRole("button", { name: "Update", exact: true }).click(),
      ]);
      await checkWrite(edit, scheduled, "Update while scheduled");
      const edited = await readPost(page, id);
      expect(edited).toMatchObject({
        status: "scheduled",
        html: revisedHtml,
        published_at: scheduled.published_at,
        email: null,
      });

      // Ghost's publish menu changes the schedule by reverting and choosing a new time.
      await unschedule(page, edited, firstTime, false);
      const intermediate = await readPost(page, id);
      expect(intermediate).toMatchObject({
        status: "draft",
        html: revisedHtml,
        published_at: null,
      });
      expect(JSON.parse(intermediate.lexical)).toEqual(JSON.parse(edited.lexical));
      const rescheduledAt = await schedule(page, intermediate, date, secondTime, false);
      await reopen(page, id, "Scheduled", revisedText);
      const rescheduled = await readPost(page, id);
      // Simulate a stale schedule in a copy of the settled Admin read to exercise this assertion.
      const observedTime = changed ? scheduledAt : rescheduled.published_at;
      expect(observedTime, "Reopened post stores the second schedule").toBe(rescheduledAt);
      expect(rescheduled).toMatchObject({ status: "scheduled", html: revisedHtml, email: null });

      await unschedule(page, rescheduled, secondTime, true);
      await reopen(page, id, "Draft", revisedText);
      const canceled = await readPost(page, id);
      expect(canceled).toMatchObject({
        id,
        title: fixture.title,
        slug: fixture.slug,
        status: "draft",
        published_at: null,
        html: revisedHtml,
        email: null,
      });
      expect(JSON.parse(canceled.lexical)).toEqual(JSON.parse(edited.lexical));
      await capture(page, "canceled-draft");
      await checkPrivate(target.origin, canceled);
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});
