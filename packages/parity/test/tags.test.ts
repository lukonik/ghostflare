import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { publish } from "../browser";
import { fixture } from "../fixture";
import { singlePostFixture } from "../publication";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };
const admin = "/ghost/api/admin/";
const posts = admin + "posts/";
const permalink = `/${fixture.slug}/`;
const control = { title: "Town council notes", slug: "town-council-notes" };
const primary = { name: "Ferry routes", slug: "ferry-routes", visibility: "public" };
const secondary = { name: "Harbor departures", slug: "harbor-departures", visibility: "public" };
const internal = { name: "#Crew roster", slug: "hash-crew-roster", visibility: "internal" };
const description = "Routes from the harbor to the islands.";

interface Tag {
  name: string;
  slug: string;
  visibility: string;
}

const archivePath = (tag: Tag) => `/tag/${tag.slug}/`;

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

async function preparePublication(staff: Page, origin: string) {
  const password = randomUUID();
  const { email, name, site } = fixture;
  const setup = await staff.request.post(admin + "authentication/setup/", {
    data: { setup: [{ email, name, password, blogTitle: site }] },
  });
  expect(setup.status(), "Create the disposable owner").toBe(201);
  const login = await staff.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(login.status(), "Sign in as the owner").toBe(201);
  await singlePostFixture(staff.request, origin);
  // Removing Ghost's seed post leaves its unused News tag in Admin.
  if (!worker) {
    const seed = await staff.request.get(admin + "tags/slug/news/?include=count.posts");
    expect(seed.status()).toBe(200);
    const [news] = (await seed.json()).tags;
    expect(news.count.posts).toBe(0);
    expect((await staff.request.delete(admin + "tags/" + news.id + "/")).status()).toBe(204);
  }
  const controlPost = await staff.request.post(posts, {
    data: { posts: [{ ...control, status: "published" }] },
  });
  expect(controlPost.status(), "Publish a control post without tags").toBe(201);
}

async function capture(page: Page, name: string, fullPage = false) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/tags/${worker ? "worker" : "ghost"}-${name}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

async function addManagedTag(staff: Page) {
  await staff.goto("/ghost/#/posts/");
  await staff.getByRole("link", { name: "Tags", exact: true }).click();
  await staff.getByRole("link", { name: "New tag", exact: true }).click();
  await staff.getByRole("textbox", { name: "Name", exact: true }).fill(primary.name);
  await staff.getByRole("textbox", { name: "Slug", exact: true }).fill(primary.slug);
  await staff.getByRole("textbox", { name: "Description", exact: true }).fill(description);
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await staff.getByRole("button", { name: "Saved", exact: true }).waitFor();
  await staff.goto("/ghost/#/tags");
  const row = tagRow(staff, primary.name);
  await row.waitFor();
  expect(await row.innerText()).toContain(primary.slug);
  expect(await row.innerText()).toContain("0 posts");
}

function tagRow(staff: Page, name: string) {
  return staff.getByTestId("tag-list-row").filter({
    has: staff.getByRole("link", { name, exact: true }),
  });
}

async function createDraft(staff: Page) {
  await staff.goto("/ghost/#/editor/post/");
  const [created] = await Promise.all([
    staff.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === posts && response.request().method() === "POST",
    ),
    (async () => {
      await staff.getByTestId("editor-title-input").fill(fixture.title);
      await staff.getByTestId("editor-body").getByRole("textbox").first().click();
      await staff.keyboard.type(fixture.body);
    })(),
  ]);
  expect(created.status(), "Create the draft in the editor").toBe(201);
  const [draft] = (await created.json()).posts;
  expect(draft).toMatchObject({ slug: fixture.slug, title: fixture.title, status: "draft" });
  expect(draft.id).toMatch(/^[a-z0-9_-]+$/i);
  // The first POST can happen partway through typing. Wait across the
  // autosave interval and verify the entire saved paragraph.
  await expect
    .poll(async () => (await readPost(staff, draft.id)).html, { timeout: 12000 })
    .toBe(fixture.html);
  return draft.id as string;
}

async function readPost(staff: Page, id: string) {
  const response = await staff.request.get(`${posts}${id}/?include=tags&formats=html`);
  expect(response.status(), "Read the saved Admin post").toBe(200);
  const { posts: saved } = await response.json();
  expect(saved).toHaveLength(1);
  return saved[0] as { id: string; status: string; html: string; tags: Tag[] };
}

function checkAssignment(post: Awaited<ReturnType<typeof readPost>>, status: string, tags: Tag[]) {
  expect(post).toMatchObject({ status, html: fixture.html });
  expect(
    post.tags.map(({ name, slug, visibility }) => ({ name, slug, visibility })),
    "The saved tag order and visibility",
  ).toEqual(tags);
}

async function openTagPicker(staff: Page) {
  await staff.mouse.move(900, 32, { steps: 8 });
  const toggle = staff.getByTestId("settings-menu-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  // During Ghost's slide-in, the field has a box outside the viewport.
  // Wait for Playwright to confirm it is stable and receives pointer events.
  await staff.getByTestId("settings-tags-input").click({ trial: true });
}

async function changeAssignment(staff: Page, id: string, action: () => Promise<void>) {
  const [saved] = await Promise.all([
    staff.waitForResponse((response) => {
      const request = response.request();
      return (
        new URL(response.url()).pathname === `${posts}${id}/` &&
        request.method() === "PUT" &&
        Array.isArray(request.postDataJSON()?.posts?.[0]?.tags)
      );
    }),
    action(),
  ]);
  expect(saved.status(), "Save the tag assignment from the editor").toBe(200);
}

async function addTag(staff: Page, id: string, name: string, create = false) {
  await staff.getByTestId("settings-tags-input").fill(name);
  const options = staff.getByTestId("settings-tags-list").getByRole("option");
  const option = create
    ? options.filter({ hasText: "Create" }).filter({ hasText: name })
    : options.filter({ has: staff.getByText(name, { exact: true }) });
  await changeAssignment(staff, id, () => option.click());
  await staff.getByTestId("settings-tags-token").filter({ hasText: name }).waitFor();
}

async function checkChips(staff: Page, expected: Tag[]) {
  const chips = staff.getByTestId("settings-tags-token");
  await expect.poll(() => chips.count()).toBe(expected.length);
  for (const [index, tag] of expected.entries()) {
    expect(await chips.nth(index).innerText()).toContain(tag.name);
  }
}

async function reopen(staff: Page, id: string) {
  await staff.getByTestId("post-list-item-link").filter({ hasText: fixture.title }).click();
  await staff.waitForURL((url) => url.hash.replace(/\/$/, "") === `#/editor/post/${id}`);
  await staff.getByTestId("editor-title-input").waitFor();
  expect(await staff.getByTestId("editor-title-input").inputValue()).toBe(fixture.title);
}

async function checkArticle(reader: Page, origin: string, tags: Tag[]) {
  const response = await reader.goto(permalink);
  assert(response, "Read the published article");
  expect(response.status(), "Read the published article").toBe(200);
  const article = reader.locator("main article.gh-article");
  await article.getByRole("heading", { name: fixture.title, level: 1 }).waitFor();
  await article.locator(".gh-content").getByText(fixture.body, { exact: true }).waitFor();
  expect(
    await article.evaluate((element) =>
      [...element.classList].filter((part) => part.startsWith("tag-")),
    ),
    "Source article classes reflect the tag assignment",
  ).toEqual(tags.map((tag) => `tag-${tag.slug}`));
  const link = article.locator("a.gh-article-tag");
  await link.waitFor();
  expect(await link.textContent(), "Source's primary tag label").toBe(tags[0].name);
  // Change only the disposable browser document to check that the link assertion is sensitive.
  if (changed)
    await link.evaluate((anchor, path) => anchor.setAttribute("href", path), archivePath(internal));
  expect(
    await link.evaluate((anchor: HTMLAnchorElement) => anchor.href),
    "Source's primary tag links to its public archive",
  ).toBe(origin + archivePath(tags[0]));
  expect(
    (await response.text()).includes(internal.name),
    "Public HTML omits the internal tag name",
  ).toBe(false);
  return link;
}

async function checkArchive(reader: Page, origin: string, tag: Tag) {
  expect(reader.url()).toBe(origin + archivePath(tag));
  const archive = reader.locator(".gh-archive");
  await archive.getByRole("heading", { level: 1, name: tag.name, exact: true }).waitFor();
  expect(await reader.locator('link[rel="canonical"]').getAttribute("href")).toBe(
    origin + archivePath(tag),
  );
  if (tag === primary) await archive.getByText(description, { exact: true }).waitFor();
  const cards = reader.locator(".gh-feed article.gh-card");
  expect(await cards.locator(".gh-card-title").allTextContents(), "Filtered archive cards").toEqual(
    [fixture.title],
  );
  expect(
    await cards
      .getByRole("link")
      .filter({ hasText: fixture.title })
      .evaluate((card: HTMLAnchorElement) => card.href),
    "Archive card points back to the article",
  ).toBe(origin + permalink);
}

test("Assign and remove public and internal tags in Admin and follow the Source archive", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2385);
  try {
    if ("start" in target) target.start?.();
    const { origin } = target;
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openViewer(browser, origin, true);
      const reader = await openViewer(browser, origin);
      await preparePublication(staff, origin);
      await addManagedTag(staff);
      const id = await createDraft(staff);
      await openTagPicker(staff);
      await addTag(staff, id, primary.name);
      await addTag(staff, id, secondary.name, true);
      await addTag(staff, id, internal.name, true);
      const assigned = [primary, secondary, internal];
      checkAssignment(await readPost(staff, id), "draft", assigned);

      await staff.goto("/ghost/#/posts/");
      await reopen(staff, id);
      await expect
        .poll(() => staff.getByTestId("settings-menu-toggle").getAttribute("aria-expanded"))
        .toBe("true");
      await checkChips(staff, assigned);
      await staff
        .getByTestId("settings-tags-token")
        .first()
        .evaluate((node) => node.scrollIntoView({ block: "center" }));
      await capture(staff, "admin-editor-tags");
      await staff.getByTestId("settings-menu-toggle").click();
      await publish(staff, id);
      await staff.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
      checkAssignment(await readPost(staff, id), "published", assigned);

      expect((await reader.goto("/"))?.status()).toBe(200);
      await reader.locator(".gh-feed").getByText(control.title, { exact: true }).waitFor();
      for (const viewport of [desktop, mobile]) {
        await reader.setViewportSize(viewport);
        const link = await checkArticle(reader, origin, assigned);
        await capture(reader, "public-article", true);
        const [opened] = await Promise.all([
          reader.waitForResponse(
            (response) =>
              response.url() === origin + archivePath(primary) &&
              response.request().isNavigationRequest(),
          ),
          link.click(),
        ]);
        expect(opened.status(), "Follow the primary tag's archive").toBe(200);
        await checkArchive(reader, origin, primary);
        await capture(reader, "public-archive", true);
      }
      expect(
        (await reader.goto(archivePath(internal)))?.status(),
        "Internal archives are private",
      ).toBe(404);

      await staff.reload();
      await reopen(staff, id);
      await openTagPicker(staff);
      await checkChips(staff, assigned);
      const chip = staff.getByRole("button", { name: `Remove ${primary.name}`, exact: true });
      await changeAssignment(staff, id, () => chip.press("Enter"));
      await checkChips(staff, [secondary, internal]);
      checkAssignment(await readPost(staff, id), "published", [secondary, internal]);
      await checkArticle(reader, origin, [secondary, internal]);
      await capture(reader, "public-after-removal", true);
      expect(
        (await reader.goto(archivePath(primary)))?.status(),
        "The tag without published posts has no archive",
      ).toBe(404);
      expect(
        (await reader.goto(archivePath(secondary)))?.status(),
        "The remaining tag has an archive",
      ).toBe(200);
      await checkArchive(reader, origin, secondary);

      await staff.goto("/ghost/#/tags");
      await tagRow(staff, secondary.name).waitFor();
      expect(await tagRow(staff, primary.name).innerText()).toContain("0 posts");
      expect(await tagRow(staff, secondary.name).innerText()).toContain("1 post");
      expect(await tagRow(staff, internal.name).count()).toBe(0);
      await capture(staff, "admin-public-tags");
      await staff
        .getByTestId("tags-header-tabs")
        .getByText("Internal tags", { exact: true })
        .click();
      await tagRow(staff, internal.name).waitFor();
      expect(await tagRow(staff, internal.name).innerText()).toContain(internal.slug);
      expect(await tagRow(staff, primary.name).count()).toBe(0);
      await capture(staff, "admin-internal-tags");
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});
