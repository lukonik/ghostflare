import { randomUUID } from "node:crypto";
import type { Locator, Page, Response } from "playwright";
import { assert, expect } from "vitest";
import { fixture } from "./fixture";

const adminPosts = "/ghost/api/admin/posts/";

// Wait for the browser selection before Koenig handles the next key.
export async function expectCaretAtEnd(editable: Locator, label: string) {
  await expect
    .poll(
      () =>
        editable.evaluate(async (element) => {
          // Let the editor process selectionchange before checking the final caret.
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const selection = window.getSelection();
          if (
            !selection?.isCollapsed ||
            !selection.anchorNode ||
            !element.contains(selection.anchorNode)
          ) {
            return false;
          }
          const tail = document.createRange();
          tail.selectNodeContents(element);
          tail.setStart(selection.anchorNode, selection.anchorOffset);
          return tail.toString() === "";
        }),
      { message: `${label} caret is at the end before insertion` },
    )
    .toBe(true);
}

function matchesWrite(response: Response, origin: string, method: string, path: string): boolean {
  const url = new URL(response.url());
  return url.origin === origin && url.pathname === path && response.request().method() === method;
}

async function savedPost(response: Response, action: string): Promise<Record<string, unknown>> {
  const payload: { posts?: Record<string, unknown>[] } | null = await response.json();
  const posts = payload?.posts;
  assert(Array.isArray(posts) && posts.length === 1 && posts[0], `${action} must return one post`);
  return posts[0];
}

export async function createDraft(staff: Page, origin: string): Promise<string> {
  const admin = new URL("/ghost/", origin);
  const opened = await staff.goto(admin.href);
  expect(opened?.status(), "GET Admin setup").toBe(200);
  await staff.getByLabel("Site title").fill(fixture.site);
  await staff.getByLabel("Full name").fill(fixture.name);
  await staff.getByLabel("Email address").fill(fixture.email);
  try {
    await staff.getByLabel("Password", { exact: true }).fill(randomUUID());
  } catch {
    // Playwright can include the submitted value in the action log on failure.
    throw new Error("Could not fill the owner password in Admin setup");
  }

  const waitForPost = (path: string) =>
    staff.waitForResponse((response) => matchesWrite(response, admin.origin, "POST", path));
  await Promise.all([
    waitForPost("/ghost/api/admin/authentication/setup/").then((response) => {
      expect(response.status(), "POST owner setup").toBe(201);
    }),
    waitForPost("/ghost/api/admin/session/").then((response) => {
      expect(response.status(), "POST staff session").toBe(201);
    }),
    staff.getByRole("button", { name: /Create account/ }).click(),
  ]);
  await staff.waitForURL((url) => url.hash.startsWith("#/setup/onboarding"));

  await staff.goto(new URL("#/editor/post/", admin).href);
  const [created] = await Promise.all([
    waitForPost(adminPosts),
    (async () => {
      await staff.getByTestId("editor-title-input").fill(fixture.title);
      await staff.getByTestId("editor-body").getByRole("textbox").first().click();
      await staff.keyboard.type(fixture.body);
    })(),
  ]);
  expect(created.status(), "POST draft").toBe(201);
  const draft = await savedPost(created, "POST draft");
  expect(draft.status, "New post status").toBe("draft");
  expect(draft.slug, "New post slug").toBe(fixture.slug);
  assert(
    typeof draft.id === "string" && /^[A-Za-z0-9_-]+$/.test(draft.id),
    "POST draft must return a URL-safe post ID",
  );
  return draft.id;
}

export async function publish(staff: Page, id: string): Promise<string> {
  const origin = new URL(staff.url()).origin;
  const path = `${adminPosts}${id}/`;
  // Typing in the editor hides the toolbar until the pointer moves again.
  await staff.mouse.move(900, 32, { steps: 8 });
  await staff.getByRole("button", { name: "Publish", exact: true }).click();
  await staff.getByTestId("publish-continue").click();
  const confirm = staff.getByTestId("publish-confirm");
  expect(await confirm.innerText(), "Final review action").toMatch(/Publish post, right now/);

  const [saved] = await Promise.all([
    staff.waitForResponse(
      (response) =>
        matchesWrite(response, origin, "PUT", path) &&
        // The editor can send another draft save before the publication write.
        response.request().postDataJSON()?.posts?.[0]?.status === "published",
    ),
    confirm.click(),
  ]);
  expect(saved.status(), "PUT publish post").toBe(200);
  expect(saved.request().postDataJSON().posts[0].updated_at, "Publish revision").toBeTruthy();
  expect(await saved.headerValue("x-cache-invalidate"), "Publish invalidation header").toBe("/*");
  const published = await savedPost(saved, "PUT publish post");
  expect(published.id, "Published post ID").toBe(id);
  expect(published.status, "Published post status").toBe("published");
  assert(
    typeof published.published_at === "string" &&
      Number.isFinite(Date.parse(published.published_at)),
    "PUT publish post must return a valid published_at timestamp",
  );

  await staff.waitForURL((url) => url.pathname === "/ghost/" && /^#\/posts\/?$/.test(url.hash));
  await staff
    .getByRole("dialog")
    .filter({ hasText: /Your post is published\.|That’s [\d,]+ posts? published\./ })
    .filter({ hasText: fixture.title })
    .waitFor({ state: "visible" });
  return published.published_at;
}

export async function readArticle(reader: Page, origin: string): Promise<void> {
  const permalink = new URL(`/${fixture.slug}/`, origin).href;
  const response = await reader.goto(permalink);
  assert(response, "GET published permalink must return a document response");
  expect(response.status(), "GET published permalink").toBe(200);
  expect(await response.headerValue("content-type"), "Published permalink content type").toMatch(
    /text\/html/i,
  );
  expect(reader.url(), "Reader browser URL").toBe(permalink);
  // The document may also contain a generated Content API key. Keep it out of failure output.
  expect(
    (await response.text()).includes(fixture.html),
    `Raw permalink HTML must contain ${fixture.html}`,
  ).toBe(true);
  expect(
    await reader.locator('link[rel="canonical"]').getAttribute("href"),
    "Published article canonical URL",
  ).toBe(permalink);

  const article = reader.getByRole("article");
  const heading = article.getByRole("heading", { level: 1 });
  const body = article.locator(".gh-content > p");
  await heading.waitFor({ state: "visible" });
  expect(await heading.innerText(), "Visible article heading").toBe(fixture.title);
  await body.waitFor({ state: "visible" });
  expect(await body.innerText(), "Visible article body").toBe(fixture.body);
}
