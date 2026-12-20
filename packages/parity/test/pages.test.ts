import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, type Browser, type Locator, type Page, type Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { singlePostFixture } from "../publication";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };
const admin = "/ghost/api/admin/";
const content = "/ghost/api/content/";
const pages = admin + "pages/";
const title = "Ferry dock directions";
const slug = "ferry-dock-directions";
const permalink = `/${slug}/`;
const paragraph = "Follow the blue signs from the station to the dock.";
const alt = "Footpath to the ferry dock";
const image = {
  name: "Ferry Dock.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};

interface PageRecord {
  id: string;
  uuid: string;
  slug: string;
  title: string;
  status: string;
  published_at: string | null;
  updated_at: string;
  lexical: string;
  html: string;
}

async function openViewer(browser: Browser, origin: string, staff = false) {
  const page = await browser.newPage({
    baseURL: origin,
    viewport: desktop,
    serviceWorkers: "block",
    extraHTTPHeaders: staff ? { Origin: origin } : undefined,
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
  return page;
}

async function seed(staff: Page, origin: string) {
  const password = randomUUID();
  const { email, name, site } = fixture;
  const setup = await staff.request.post(admin + "authentication/setup/", {
    data: { setup: [{ email, name, password, blogTitle: site }] },
  });
  expect(setup.status(), "Create the fixture owner").toBe(201);
  const login = await staff.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(login.status(), "Sign in as the fixture owner").toBe(201);
  await singlePostFixture(staff.request, origin);
  if (!worker) {
    // Disposable Ghost seeds an About page. Use the same page list on both targets.
    const seedPage = await staff.request.get(pages + "?filter=slug:about");
    expect(seedPage.status(), "Read the disposable About page").toBe(200);
    const { pages: about } = await seedPage.json();
    expect(about).toHaveLength(1);
    expect(about[0]).toMatchObject({ slug: "about", title: "About this site" });
    const removed = await staff.request.delete(pages + about[0].id + "/");
    expect(removed.status(), "Remove the disposable About page").toBe(204);
  }
  const created = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title: fixture.title, status: "published" }] },
  });
  expect(created.status(), "Publish the control post").toBe(201);
  const [post] = (await created.json()).posts;
  expect(post).toMatchObject({ slug: fixture.slug, status: "published" });
}

async function capture(page: Page, name: string, fullPage = false) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/pages/${worker ? "worker" : "ghost"}-${name}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

function waitForWrite(page: Page, method: string, path: string, status?: string) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === path &&
      response.request().method() === method &&
      (!status || response.request().postDataJSON()?.pages?.[0]?.status === status),
  );
}

async function readPage(staff: Page, id: string): Promise<PageRecord> {
  const response = await staff.request.get(`${pages}${id}/?formats=lexical,html`);
  expect(response.status(), "Read the saved page from the Admin API").toBe(200);
  const saved = (await response.json()).pages as PageRecord[];
  expect(saved).toHaveLength(1);
  return saved[0];
}

function imageHtml(src: string, description: string) {
  return (
    "<p>" +
    paragraph +
    "</p>" +
    '<figure class="kg-card kg-image-card"><img src="' +
    src +
    '" class="kg-image" alt="' +
    description +
    '" loading="lazy" width="288" height="112"></figure>'
  );
}

function row(page: Page) {
  return page.getByTestId("post-list-item-link").filter({ hasText: title });
}

async function reopen(staff: Page, id: string) {
  await row(staff).click();
  await staff.waitForURL((url) => url.hash.replace(/\/$/, "") === `#/editor/page/${id}`);
  const input = staff.getByTestId("editor-title-input");
  await input.waitFor();
  expect(await input.inputValue()).toBe(title);
}

async function checkPicture(picture: Locator, src: string, expectedAlt?: string) {
  await picture.waitFor({ state: "visible" });
  expect(await picture.getAttribute("src")).toBe(src);
  if (expectedAlt !== undefined) expect(await picture.getAttribute("alt")).toBe(expectedAlt);
  expect(
    await picture.evaluate(async (element: HTMLImageElement) => {
      await element.decode();
      return [element.naturalWidth, element.naturalHeight];
    }),
  ).toEqual([288, 112]);
}

async function createAndEditPage(staff: Page, origin: string) {
  await staff.goto("/ghost/#/posts/");
  await staff.getByRole("link", { name: "Pages", exact: true }).click();
  await staff.waitForURL((url) => /^#\/pages\/?$/.test(url.hash));
  await staff.getByText("New page", { exact: true }).click();
  const editor = staff.getByTestId("editor-body");
  const [created] = await Promise.all([
    waitForWrite(staff, "POST", pages),
    (async () => {
      await staff.getByTestId("editor-title-input").fill(title);
      await editor.getByRole("textbox").first().click();
      await staff.keyboard.type(paragraph);
    })(),
  ]);
  expect(created.status(), "Create draft in the Admin Pages API").toBe(201);
  const [createdPage] = (await created.json()).pages as PageRecord[];
  expect(createdPage).toMatchObject({ slug, title, status: "draft" });
  const { id } = createdPage;
  expect(id).toMatch(/^[a-z0-9_-]+$/i);
  await staff.keyboard.press("End");
  await staff.keyboard.press("Enter");
  await staff.keyboard.type("/image");
  await staff.locator("[data-kg-slash-menu]").getByText("Image", { exact: true }).first().waitFor();
  const [chooser] = await Promise.all([
    staff.waitForEvent("filechooser"),
    staff.keyboard.press("Enter"),
  ]);
  const [uploaded] = await Promise.all([
    waitForWrite(staff, "POST", admin + "images/upload/"),
    chooser.setFiles(image),
  ]);
  expect(uploaded.status(), "Upload the page image").toBe(201);
  const [{ url: src }] = (await uploaded.json()).images as { url: string }[];
  expect(new URL(src).origin).toBe(origin);
  const picture = editor.getByTestId("image-card-populated");
  await checkPicture(picture, src);
  await staff.keyboard.press("ControlOrMeta+s");
  await expect
    .poll(async () => (await readPage(staff, id)).html, { timeout: 15_000 })
    .toBe(imageHtml(src, ""));
  const before = await readPage(staff, id);

  await staff.mouse.move(890, 33);
  await staff.getByRole("link", { name: "Pages", exact: true }).click();
  await row(staff).waitFor();
  await capture(staff, "admin-draft-list");
  await staff.setViewportSize(mobile);
  await row(staff).waitFor();
  await capture(staff, "admin-draft-list");
  await staff.setViewportSize(desktop);
  await reopen(staff, id);
  await checkPicture(picture, src);
  await picture.click();
  await editor.locator('button[name="alt-toggle-button"]').click();
  const description = editor.getByPlaceholder("Type alt text for image (optional)");
  await description.fill(alt);
  await description.press("Tab");
  await staff.keyboard.press("ControlOrMeta+s");
  await expect
    .poll(async () => (await readPage(staff, id)).html, { timeout: 15_000 })
    .toBe(imageHtml(src, alt));
  const after = await readPage(staff, id);
  const originalCard = JSON.parse(before.lexical).root.children[1];
  expect(originalCard).toMatchObject({ type: "image", src, alt: "" });
  expect(
    JSON.parse(after.lexical).root.children[1],
    "Only the image card alt text changed",
  ).toEqual({
    ...originalCard,
    alt,
  });
  await staff.reload();
  await checkPicture(picture, src, alt);
  await staff.getByText("10 words", { exact: true }).first().waitFor();
  await capture(staff, "admin-editor");
  await staff.setViewportSize(mobile);
  await checkPicture(picture, src, alt);
  await capture(staff, "admin-editor");
  await staff.setViewportSize(desktop);
  return { draft: after, src };
}

function anonymousRead(origin: string, path: string, key?: string) {
  const url = new URL(path, origin);
  if (key) url.searchParams.set("key", key);
  return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
}

async function checkLists(staff: Page, origin: string, key: string, id: string) {
  const [home, feed, browse, postBySlug, adminBrowse] = await Promise.all([
    anonymousRead(origin, "/"),
    anonymousRead(origin, "/rss/"),
    anonymousRead(origin, content + "posts/", key),
    anonymousRead(origin, content + "posts/slug" + permalink, key),
    staff.request.get(admin + "posts/"),
  ]);
  expect(home.status, "Homepage").toBe(200);
  expect(feed.status, "Public RSS feed").toBe(200);
  expect(feed.headers.get("content-type"), "RSS media type").toMatch(/^application\/rss\+xml\b/);
  expect(browse.status, "Content Posts browse").toBe(200);
  expect(postBySlug.status, "A page slug in the Content Posts API").toBe(404);
  expect(adminBrowse.status(), "Admin Posts browse").toBe(200);
  const [homeHtml, feedXml, contentPosts, adminPosts] = await Promise.all([
    home.text(),
    feed.text(),
    browse.json(),
    adminBrowse.json(),
  ]);
  expect(homeHtml.includes(fixture.title), "Homepage contains the public control post").toBe(true);
  expect(
    feedXml.includes(`<link>${origin}/${fixture.slug}/</link>`),
    "RSS contains the control post",
  ).toBe(true);
  // Mutate a copy of the disposable RSS result to prove a leaked page is caught.
  const xml = changed
    ? feedXml.replace(
        "</channel>",
        `<item><title>${title}</title><link>${origin}${permalink}</link></item></channel>`,
      )
    : feedXml;
  for (const [surface, body] of [
    ["Homepage", homeHtml],
    ["RSS feed", xml],
  ] as const) {
    expect(body.includes(title), `${surface} leaks the standalone page title`).toBe(false);
    expect(body.includes(permalink), `${surface} links to the standalone page`).toBe(false);
    expect(body.includes(paragraph), `${surface} leaks the standalone page body`).toBe(false);
  }
  for (const [surface, result] of [
    ["Content", contentPosts],
    ["Admin", adminPosts],
  ] as const) {
    expect(
      result.posts.map((post: { slug: string }) => post.slug),
      `${surface} Posts listing`,
    ).toEqual([fixture.slug]);
    expect(result.posts.some((post: { id: string }) => post.id === id)).toBe(false);
  }
}

async function checkPageReads(origin: string, key: string, page: PageRecord, published: boolean) {
  const [publicPage, keyedPage, listing] = await Promise.all([
    anonymousRead(origin, permalink),
    anonymousRead(origin, content + "pages/slug" + permalink, key),
    anonymousRead(origin, content + "pages/", key),
  ]);
  expect(publicPage.status, "Public standalone page").toBe(published ? 200 : 404);
  expect(keyedPage.status, "Content Pages slug lookup").toBe(published ? 200 : 404);
  expect(listing.status, "Content Pages browse").toBe(200);
  const [html, result, { pages: browse }] = await Promise.all([
    publicPage.text(),
    keyedPage.json(),
    listing.json(),
  ]);
  const listed = browse.filter((item: { id: string }) => item.id === page.id);
  expect(listed).toHaveLength(published ? 1 : 0);
  expect(html.includes(page.html), "Raw public page contains the rendered document").toBe(
    published,
  );
  if (published) {
    expect(result.pages).toHaveLength(1);
    for (const record of [result.pages[0], listed[0]]) {
      expect(record).toMatchObject({
        id: page.id,
        title,
        slug,
        url: origin + permalink,
        html: page.html,
      });
      expect(record).not.toHaveProperty("lexical");
      expect(record).not.toHaveProperty("mobiledoc");
    }
    const projected = await anonymousRead(
      origin,
      content + "pages/slug" + permalink + "?fields=title,url",
      key,
    );
    expect(projected.status, "Content Pages slug field selection").toBe(200);
    expect(await projected.json()).toEqual({ pages: [{ slug, title, url: origin + permalink }] });
  } else {
    expect(result.errors[0].type).toBe("NotFoundError");
    expect(html.includes(title)).toBe(false);
    expect(html.includes(paragraph)).toBe(false);
  }
}

async function validateStatusWrite(response: Response, revision: string) {
  expect(response.status(), "Write page publication status").toBe(200);
  expect(response.request().postDataJSON().pages[0].updated_at).toBe(revision);
  expect(await response.headerValue("x-cache-invalidate")).toBe("/*");
}

test("Publish and withdraw a standalone page with a reopened Koenig card", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2380);
  try {
    if ("start" in target) target.start?.();
    const { origin } = target;
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openViewer(browser, origin, true);
      const reader = await openViewer(browser, origin);
      await seed(staff, origin);
      const { draft, src } = await createAndEditPage(staff, origin);
      const { id, uuid } = draft;
      const home = await anonymousRead(origin, "/");
      const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a Content API key embedded in the homepage");
      await checkPageReads(origin, key, draft, false);

      await staff.mouse.move(890, 33);
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const previewPath = `/p/${uuid}/`;
      const preview = staff.frameLocator(`iframe[src*="${previewPath}"]`).first();
      await preview.getByRole("heading", { name: title, level: 1 }).waitFor();
      await preview.locator(".gh-content").getByText(paragraph, { exact: true }).waitFor();
      await checkPicture(preview.locator(".gh-content figure.kg-image-card img"), src, alt);
      const shared = await anonymousRead(origin, previewPath);
      expect(shared.status, "Draft UUID preview chooses a viewer").toBe(302);
      const location = new URL(shared.headers.get("location")!, origin);
      expect(location.origin).toBe(origin);
      expect(location.searchParams.get("member_status")).toBe("free");
      expect(
        (await (await anonymousRead(origin, location.pathname + location.search)).text()).includes(
          draft.html,
        ),
      ).toBe(true);
      await staff.keyboard.press("Escape");

      await staff.getByRole("button", { name: "Publish", exact: true }).click();
      await staff.getByTestId("publish-continue").click();
      const confirm = staff.getByTestId("publish-confirm");
      expect(await confirm.innerText()).toMatch(/Publish page, right now/);
      const [publishedWrite] = await Promise.all([
        waitForWrite(staff, "PUT", pages + id + "/", "published"),
        confirm.click(),
      ]);
      await validateStatusWrite(publishedWrite, draft.updated_at);
      await staff.waitForURL((url) => /^#\/pages\/?$/.test(url.hash));
      const celebration = staff.getByRole("dialog").filter({ hasText: "Your page is published." });
      await celebration.getByText(title, { exact: true }).waitFor();
      await capture(staff, "admin-published");
      await celebration.getByRole("button", { name: "Close", exact: true }).click();
      const published = await readPage(staff, id);
      expect(published).toMatchObject({ id, slug, title, status: "published", html: draft.html });
      expect(Number.isFinite(Date.parse(published.published_at ?? ""))).toBe(true);
      expect(JSON.parse(published.lexical)).toEqual(JSON.parse(draft.lexical));

      await checkPageReads(origin, key, published, true);
      await checkPageReads(origin, key, published, true);
      await checkLists(staff, origin, key, id);
      const redirect = await anonymousRead(origin, previewPath);
      expect(redirect.status, "Published UUID preview redirects to the permalink").toBe(301);
      expect(new URL(redirect.headers.get("location")!, origin).href).toBe(origin + permalink);

      for (const viewport of [desktop, mobile]) {
        await reader.setViewportSize(viewport);
        expect((await reader.goto(permalink))?.status()).toBe(200);
        const article = reader.getByRole("article");
        await article.getByRole("heading", { level: 1, name: title, exact: true }).waitFor();
        await article.locator(".gh-content").getByText(paragraph, { exact: true }).waitFor();
        expect(
          await article.getByText(fixture.name, { exact: true }).count(),
          "Page has no post byline",
        ).toBe(0);
        expect(await reader.locator('link[rel="canonical"]').getAttribute("href")).toBe(
          origin + permalink,
        );
        await checkPicture(article.locator(".gh-content figure.kg-image-card img"), src, alt);
        await capture(reader, "public-page", true);
      }

      await reopen(staff, id);
      await staff.getByTestId("editor-status").filter({ hasText: "Published" }).waitFor();
      await staff.getByRole("button", { name: "Unpublish", exact: true }).click();
      const [withdrawnWrite] = await Promise.all([
        waitForWrite(staff, "PUT", pages + id + "/", "draft"),
        staff.getByTestId("publish-revert-to-draft").click(),
      ]);
      await validateStatusWrite(withdrawnWrite, published.updated_at);
      await staff.getByTestId("editor-status").filter({ hasText: "Draft" }).waitFor();
      const withdrawn = await readPage(staff, id);
      expect(withdrawn).toMatchObject({
        id,
        slug,
        title,
        status: "draft",
        published_at: published.published_at,
        html: published.html,
      });
      expect(JSON.parse(withdrawn.lexical)).toEqual(JSON.parse(published.lexical));
      await checkPageReads(origin, key, withdrawn, false);
      await checkLists(staff, origin, key, id);
      expect((await reader.reload())?.status(), "Reader reloads the withdrawn page").toBe(404);
      await staff.getByRole("link", { name: "Pages", exact: true }).click();
      await reopen(staff, id);
      await checkPicture(
        staff.getByTestId("editor-body").getByTestId("image-card-populated"),
        src,
        alt,
      );
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});
