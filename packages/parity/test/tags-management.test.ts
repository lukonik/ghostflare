import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { singlePostFixture } from "../publication";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const viewport = { width: 1280, height: 800 };
const admin = "/ghost/api/admin/";
const original = { name: "Harbor notices", slug: "harbor-notices" };
const renamed = { name: "Ferry notices", slug: "ferry-notices" };
const taggedPost = "Ferry schedule";
const controlPost = "Town minutes";

async function prepare(page: Page, origin: string) {
  const password = randomUUID();
  const { email, name, site } = fixture;
  expect(
    (
      await page.request.post(admin + "authentication/setup/", {
        data: { setup: [{ email, name, password, blogTitle: site }] },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post(admin + "session/", {
        data: { username: email, password },
      })
    ).status(),
  ).toBe(201);
  await singlePostFixture(page.request, origin);
  const created = await page.request.post(admin + "tags/", {
    data: { tags: [original] },
  });
  expect(created.status()).toBe(201);
  const {
    tags: [tag],
  } = await created.json();
  const tagged = await page.request.post(admin + "posts/", {
    data: { posts: [{ title: taggedPost, status: "published", tags: [{ id: tag.id }] }] },
  });
  expect(tagged.status()).toBe(201);
  const {
    posts: [post],
  } = await tagged.json();
  const control = await page.request.post(admin + "posts/", {
    data: { posts: [{ title: controlPost, status: "published" }] },
  });
  expect(control.status()).toBe(201);
  const {
    posts: [untagged],
  } = await control.json();
  return {
    tagId: tag.id as string,
    postId: post.id as string,
    untagged: untagged as { id: string; updated_at: string },
  };
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/tags/${worker ? "worker" : "ghost"}-${name}-${viewport.width}.png`,
    animations: "disabled",
  });
}

test("Rename a tag, open its archive and filtered posts, then delete the tag", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2387);
  try {
    if ("start" in target) target.start?.();
    const { origin } = target;
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        baseURL: origin,
        viewport,
        serviceWorkers: "block",
        extraHTTPHeaders: { Origin: origin },
      });
      page.setDefaultTimeout(10_000);
      await page.context().route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.origin === "https://fonts.bunny.net" && url.pathname === "/css") {
          return route.fulfill({ contentType: "text/css", body: "" });
        }
        return route.abort();
      });
      const { tagId, postId, untagged } = await prepare(page, origin);
      await page.goto("/ghost/#/tags");
      await page.getByRole("link", { name: original.name, exact: true }).click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill(renamed.name);
      await page.getByRole("textbox", { name: "Slug", exact: true }).fill(renamed.slug);
      await page.keyboard.press("Control+s");
      await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
      await page.waitForURL("**/#/tags/" + renamed.slug);
      await page.getByTestId("tag-detail-title").waitFor();
      const result = await page.request.get(
        admin + "tags/slug/" + renamed.slug + "/?include=count.posts",
      );
      expect(result.status()).toBe(200);
      expect(await result.json()).toMatchObject({
        tags: [{ ...renamed, id: tagId, count: { posts: 1 } }],
      });
      await capture(page, "tag-detail");

      await page.getByRole("button", { name: "Tag actions", exact: true }).click();
      const [archive] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("menuitem", { name: "View posts", exact: true }).click(),
      ]);
      await archive.waitForURL(origin + "/tag/" + renamed.slug + "/");
      await archive.getByRole("heading", { name: renamed.name, exact: true }).waitFor();
      await archive.getByRole("heading", { name: taggedPost, exact: true }).waitFor();
      await archive.close();

      await page.locator('[data-test-link="tags-back"]').click();
      const row = page.getByTestId("tag-list-row").filter({
        has: page.getByRole("link", { name: renamed.name, exact: true }),
      });
      await row.getByRole("link", { name: "1 post", exact: true }).click();
      await page.waitForURL("**/#/posts?tag=" + renamed.slug);
      await page.getByText(taggedPost, { exact: true }).waitFor();
      await page.getByText(renamed.name, { exact: true }).first().waitFor();
      expect(await page.getByText(controlPost, { exact: true }).count()).toBe(0);
      await capture(page, "tag-filtered-posts");

      const attached = await page.request.put(admin + "posts/" + untagged.id + "/", {
        data: { posts: [{ updated_at: untagged.updated_at, tags: [{ id: tagId }] }] },
      });
      expect(attached.status()).toBe(200);
      await page.goto("/ghost/#/tags/" + renamed.slug);
      // Ghost reuses the earlier count on this hash navigation until a page reload.
      if (!worker) await page.reload();
      await page.getByRole("button", { name: "Tag actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Delete tag", exact: true }).click();
      const dialog = page.getByTestId("delete-tag-modal");
      await dialog.waitFor();
      expect(await dialog.getByTestId("delete-tag-posts-count").innerText()).toBe("2 posts");
      await capture(page, "tag-delete");
      await dialog.getByTestId("confirm-delete-tag").click();
      await page.waitForURL("**/#/tags");
      await dialog.waitFor({ state: "hidden" });
      expect((await page.request.get(admin + "tags/" + tagId + "/")).status()).toBe(404);
      const post = await page.request.get(admin + "posts/" + postId + "/?include=tags");
      expect(post.status()).toBe(200);
      expect(await post.json()).toMatchObject({
        posts: [{ id: postId, title: taggedPost, status: "published", tags: [] }],
      });
      expect((await page.request.get("/tag/" + renamed.slug + "/")).status()).toBe(404);
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});
