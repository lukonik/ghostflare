import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const admin = "/ghost/api/admin/";
const post = { title: "Ferry schedule", slug: "ferry-schedule" };
const standalone = { title: "Harbor guide", slug: "harbor-guide" };
const existingTag = { name: "Island news", slug: "island-news" };
const newTag = {
  name: "Harbor notices",
  slug: "harbor-notices",
  description: "Updates from the harbor and its ferry service.",
};
const nameError = "You must specify a name for the tag.";
const writeError = "The tag could not be saved. Please try again.";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };

async function seed(page: Page) {
  const { email, name, site } = fixture;
  const password = randomUUID();
  const setup = await page.request.post(admin + "authentication/setup/", {
    data: { setup: [{ email, name, password, blogTitle: site }] },
  });
  expect(setup.status(), "Create the disposable owner").toBe(201);
  const login = await page.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(login.status(), "Sign in as the owner").toBe(201);

  // Ghost seeds one of each resource. Remove them only from the disposable publication.
  if (!worker) {
    for (const [resource, slug] of [
      ["posts", "coming-soon"],
      ["pages", "about"],
      ["tags", "news"],
    ]) {
      const result = await page.request.get(admin + resource + "/?filter=slug:" + slug);
      expect(result.status(), `Read the disposable ${slug} seed`).toBe(200);
      const seeds = (await result.json())[resource];
      expect(seeds).toHaveLength(1);
      expect(seeds[0].slug).toBe(slug);
      const removed = await page.request.delete(admin + resource + "/" + seeds[0].id + "/");
      expect(removed.status(), `Remove the disposable ${slug} seed`).toBe(204);
    }
  }

  for (const [resource, data] of [
    ["posts", { ...post, status: "draft" }],
    ["pages", { ...standalone, status: "draft" }],
    ["tags", existingTag],
  ] as const) {
    const result = await page.request.post(admin + resource + "/", {
      data: { [resource]: [data] },
    });
    expect(result.status(), `Create the fixture ${resource}`).toBe(201);
    expect((await result.json())[resource]).toMatchObject([data]);
  }
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/admin-interactions/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function atRoute(page: Page, path: string) {
  await page.waitForURL((url) => url.hash.replace(/\/$/, "") === `#${path}`);
}

function tagRow(page: Page, name: string) {
  return page.getByTestId("tag-list-row").filter({
    has: page.getByRole("link", { name, exact: true }),
  });
}

function postRow(page: Page, title: string) {
  return page.getByTestId("post-list-item-link").getByText(title, { exact: true });
}

async function openNavigation(page: Page, destination: "Pages" | "Tags", narrow: boolean) {
  if (narrow) await page.getByRole("button", { name: "Toggle Sidebar", exact: true }).click();
  await page.getByRole("link", { name: destination, exact: true }).press("Enter");
  await atRoute(page, "/" + destination.toLowerCase());
}

async function checkMobileEscape(page: Page) {
  const toggle = page.getByRole("button", { name: "Toggle Sidebar", exact: true });
  const trigger = await toggle.elementHandle();
  const link = page.getByRole("link", { name: "Pages", exact: true });
  await toggle.press("Enter");
  await link.waitFor();
  expect(await trigger.getAttribute("aria-expanded")).toBe("true");
  const sidebarId = await trigger.getAttribute("aria-controls");
  assert(sidebarId, "Mobile navigation toggle identifies its sidebar");
  await expect
    .poll(() =>
      page.evaluate(
        (id) => document.getElementById(id)?.contains(document.activeElement),
        sidebarId,
      ),
    )
    .toBe(true);
  await capture(page, "navigation");
  await page.keyboard.press("Escape");
  await link.waitFor({ state: "hidden" });
  expect(await toggle.getAttribute("aria-expanded")).toBe("false");
  // Ghost dismisses the sheet but leaves focus outside the toggle.
  if (worker) {
    await expect
      .poll(() => toggle.evaluate((element) => element === document.activeElement))
      .toBe(true);
  }
  await atRoute(page, "/posts");
}

async function createTag(page: Page) {
  // Ghost renders only the plus icon at mobile widths, without an accessible name.
  await page.locator('a[href="#/tags/new"]').click();
  await atRoute(page, "/tags/new");
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  const slug = page.getByRole("textbox", { name: "Slug", exact: true });
  const description = page.getByRole("textbox", { name: "Description", exact: true });
  const save = page.getByRole("button", { name: "Save", exact: true });
  const write = "**" + admin + "tags/**";
  let attempts = 0;
  await page.route(write, async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || new URL(request.url()).pathname !== admin + "tags/") {
      await route.fallback();
      return;
    }
    attempts++;
    if (attempts === 1) {
      await route.fulfill({
        status: 400,
        json: { errors: [{ type: "ValidationError", message: writeError }] },
      });
      return;
    }
    await route.fallback();
  });

  await description.fill(newTag.description);
  await save.click();
  const nameFieldError = page.locator("#tag-name-error");
  await nameFieldError.waitFor();
  // The same accessible field error is asserted in Ghost's Tag Detail acceptance test.
  expect(await name.getAttribute("aria-describedby")).toBe("tag-name-error");
  expect(await name.getAttribute("aria-invalid")).toBe("true");
  expect(await nameFieldError.innerText()).toBe(nameError);
  await save.waitFor();
  expect(await description.inputValue()).toBe(newTag.description);
  expect(attempts, "Client validation prevents any tag write").toBe(0);
  await capture(page, "tag-validation");

  await name.fill(newTag.name);
  await name.blur();
  await expect.poll(() => slug.inputValue()).toBe(newTag.slug);
  await nameFieldError.waitFor({ state: "hidden" });
  const waitForWrite = () =>
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === admin + "tags/" &&
        response.request().method() === "POST",
    );
  const [rejected] = await Promise.all([waitForWrite(), save.click()]);
  expect(rejected.status(), "First valid submission gets the controlled API error").toBe(400);
  await page.getByRole("button", { name: "Retry", exact: true }).waitFor();
  await page.getByText(writeError, { exact: true }).waitFor();
  expect(await name.inputValue()).toBe(newTag.name);
  expect(await slug.inputValue()).toBe(newTag.slug);
  expect(await description.inputValue()).toBe(newTag.description);
  const before = await page.request.get(admin + "tags/slug/" + newTag.slug + "/");
  expect(before.status(), "Rejected submission leaves the tag absent").toBe(404);
  await capture(page, "tag-save-error");

  // Worker refreshes the session on the way to the saved tag. Hold that
  // request so a second edit cannot slip into the form about to unmount.
  const heading = page.getByTestId("tag-detail-title").filter({ hasText: newTag.name });
  let lockedDuringRefresh = false;
  if (worker)
    await page.route(
      "**" + admin + "authentication/setup/",
      async (route) => {
        await heading.waitFor();
        lockedDuringRefresh = await description.isDisabled();
        await route.continue();
      },
      { times: 1 },
    );
  const [created] = await Promise.all([waitForWrite(), description.press("ControlOrMeta+s")]);
  expect(created.status(), "Keyboard save retries the tag write").toBe(201);
  expect(created.request().postDataJSON()).toMatchObject({ tags: [newTag] });
  const { tags } = await created.json();
  expect(tags).toMatchObject([{ ...newTag, visibility: "public" }]);
  expect(attempts, "One rejected save and one keyboard retry").toBe(2);
  await atRoute(page, "/tags/" + newTag.slug);
  await heading.waitFor();
  await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
  // Removing the last page route can release the in-flight one-shot setup
  // request. Wait for the saved form to mount after the session refresh.
  await page.unroute(write);
  if (worker) expect(lockedDuringRefresh, "Departing form cannot accept edits").toBe(true);
  expect(await description.isEditable()).toBe(true);
  await page.getByText(writeError, { exact: true }).waitFor({ state: "hidden" });
  expect(await name.inputValue()).toBe(newTag.name);
  expect(await slug.inputValue()).toBe(newTag.slug);
  expect(await description.inputValue()).toBe(newTag.description);

  const read = await page.request.get(admin + "tags/slug/" + newTag.slug + "/");
  expect(read.status(), "Read the tag created by the keyboard retry").toBe(200);
  const stored = (await read.json()).tags;
  // Change only the comparison input to model a failed recovery that loses the description.
  const observed = changed ? [{ ...stored[0], description: "" }] : stored;
  expect(observed, "Keyboard retry persists the corrected tag and its description").toMatchObject([
    { ...newTag, id: tags[0].id, visibility: "public" },
  ]);
  await capture(page, "tag-saved");
}

test.each([desktop, mobile])(
  "Navigate Admin and recover a tag save at $width × $height",
  async (viewport) => {
    const target = worker
      ? await (await import("../worker-target")).workerPublication()
      : publication(undefined, 2405);
    try {
      if ("start" in target) target.start?.();
      const browser = await chromium.launch({ channel: "chrome" });
      try {
        const page = await browser.newPage({
          baseURL: target.origin,
          viewport,
          serviceWorkers: "block",
          timezoneId: "UTC",
          reducedMotion: "reduce",
          extraHTTPHeaders: { Origin: target.origin },
        });
        page.setDefaultTimeout(10_000);
        await page.context().route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (url.origin === target.origin) return route.continue();
          if (url.origin === "https://fonts.bunny.net" && url.pathname === "/css") {
            return route.fulfill({ contentType: "text/css", body: "" });
          }
          if (url.href === "https://static.ghost.org/v4.0.0/images/ghost-orb-1.png") {
            return route.fulfill({
              contentType: "image/png",
              path: fileURLToPath(
                new URL(
                  "../../../upstream/ghost/clients/admin/src/assets/images/ghost-orb.png",
                  import.meta.url,
                ),
              ),
            });
          }
          return route.abort();
        });
        await seed(page);
        await page.goto("/ghost/#/posts");
        await postRow(page, post.title).waitFor();
        await capture(page, "posts");

        const narrow = viewport.width === mobile.width;
        if (narrow) await checkMobileEscape(page);
        await openNavigation(page, "Pages", narrow);
        await postRow(page, standalone.title).waitFor();
        expect(await postRow(page, post.title).count(), "Pages excludes the draft post").toBe(0);
        await capture(page, "pages");
        await openNavigation(page, "Tags", narrow);
        await tagRow(page, existingTag.name).waitFor();
        await capture(page, "tags");

        await createTag(page);
        await page.goBack();
        await atRoute(page, "/tags");
        const row = tagRow(page, newTag.name);
        await row.waitFor();
        expect(await row.innerText()).toContain(newTag.slug);
        expect(await row.innerText()).toContain(newTag.description);
        await page.goBack();
        await atRoute(page, "/pages");
        await postRow(page, standalone.title).waitFor();
        await page.goBack();
        await atRoute(page, "/posts");
        await postRow(page, post.title).waitFor();

        await page.keyboard.press("ControlOrMeta+,");
        await atRoute(page, "/settings");
        await page.getByTestId("title-and-description").waitFor();
        await page.goBack();
        await atRoute(page, "/posts");
        await postRow(page, post.title).waitFor();

        // Ghost's sidebar.acceptance.test.tsx selects Drafts and clears it with Posts.
        if (narrow) await page.keyboard.press("ControlOrMeta+b");
        const drafts = page.getByRole("link", { name: "Drafts", exact: true });
        await drafts.press("Enter");
        await atRoute(page, "/posts?type=draft");
        await postRow(page, post.title).waitFor();
        if (narrow) await drafts.waitFor({ state: "hidden" });
        else await expect.poll(() => drafts.getAttribute("aria-current")).toBe("page");
        await postRow(page, post.title).click();
        await page.getByTestId("editor-title-input").waitFor();
        await page.getByRole("link", { name: "Posts", exact: true }).click();
        await atRoute(page, "/posts?type=draft");
        await postRow(page, post.title).waitFor();
        await page.getByRole("link", { name: "Posts", exact: true }).press("Enter");
        await atRoute(page, "/posts");
        await postRow(page, post.title).waitFor();
      } finally {
        await browser.close();
      }
    } finally {
      await target.stop?.();
    }
  },
);
