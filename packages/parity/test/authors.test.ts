import { inviteAuthor, writerEmail, writerProfile } from "../author-helpers";
import type { APIResponse, Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { publish } from "../browser";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };
const posts = admin + "posts/";
const articlePath = "/" + fixture.slug + "/";
const ownerOnly = "Town council minutes";
const writerOnly = "A guide to the water taxis";

interface Author {
  id: string;
  name: string;
  slug: string;
}

function authorPath(author: Author) {
  return "/author/" + author.slug + "/";
}

async function checked(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  return response.json();
}

async function seedPost(page: Page, fields: object, authors: Author[]) {
  const {
    posts: [post],
  } = await checked(
    await page.request.post(posts, {
      data: { posts: [{ ...fields, authors: authors.map(({ id }) => ({ id })) }] },
    }),
    201,
    "Seed an isolated post with its initial authors",
  );
  expect(post.authors.map(({ id }: Author) => id)).toEqual(authors.map(({ id }) => id));
  return post.id as string;
}

async function readAuthors(page: Page, id: string, expected: Author[], status: string) {
  const {
    posts: [post],
  } = await checked(
    await page.request.get(posts + id + "/?formats=html&include=authors"),
    200,
    "Read the saved post from Admin",
  );
  expect(post).toMatchObject({ id, status, title: fixture.title, html: fixture.html });
  expect(post.authors.map(({ id, name, slug }: Author) => ({ id, name, slug }))).toEqual(
    expected.map(({ id, name, slug }) => ({ id, name, slug })),
  );
  expect(post.primary_author).toMatchObject({ id: expected[0].id });
}

const toggle = (page: Page) => page.getByTestId("settings-menu-toggle");
const chips = (page: Page) => page.getByTestId("settings-author-chip");
const authorList = (page: Page) => page.getByTestId("settings-authors-list");
const authorInput = (page: Page) =>
  page.getByTestId("settings-authors-picker").getByRole("combobox");
const remove = (page: Page, name: string) =>
  page.getByRole("button", { name: "Remove " + name, exact: true });
const option = (page: Page, name: string) =>
  authorList(page)
    .getByRole("option")
    .filter({ has: page.getByText(name, { exact: true }) });

async function openSettings(page: Page, id: string) {
  await page.goto("/ghost/#/editor/post/" + id + "/");
  await page.getByTestId("editor-title-input").waitFor();
  // The restored panel opens when Koenig becomes ready. Reading expanded
  // before the toggle is enabled can close the newly restored panel.
  await expect.poll(() => toggle(page).isEnabled(), { timeout: 10000 }).toBe(true);
  if ((await toggle(page).getAttribute("aria-expanded")) !== "true") await toggle(page).click();
  await expect.poll(() => toggle(page).getAttribute("aria-expanded")).toBe("true");
  await page.getByTestId("post-settings-sidebar").waitFor();
}

async function checkChips(page: Page, authors: Author[]) {
  await expect
    .poll(async () => (await chips(page).allTextContents()).map((label) => label.trim()))
    .toEqual(authors.map(({ name }) => name));
}

async function changeAssignment(
  page: Page,
  id: string,
  expected: Author[],
  action: () => Promise<void>,
) {
  const [saved] = await Promise.all([
    page.waitForResponse((response) => {
      const request = response.request();
      return (
        new URL(response.url()).pathname === posts + id + "/" &&
        request.method() === "PUT" &&
        Array.isArray(request.postDataJSON()?.posts?.[0]?.authors)
      );
    }),
    action(),
  ]);
  expect(saved.status(), "Save the Authors field from the editor").toBe(200);
  expect(
    saved
      .request()
      .postDataJSON()
      .posts[0].authors.map(({ id }: Author) => id),
  ).toEqual(expected.map(({ id }) => id));
  const {
    posts: [post],
  } = await saved.json();
  expect(post.authors.map(({ id }: Author) => id)).toEqual(expected.map(({ id }) => id));
  await checkChips(page, expected);
}

async function dragBefore(page: Page, source: Locator, destination: Locator) {
  await source.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await source.click({ trial: true });
  const from = await source.boundingBox();
  const to = await destination.boundingBox();
  assert(from && to, "Both author chips must have on-screen positions");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

async function capture(page: Page, scene: string, fullPage = false) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/authors/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

async function checkArticle(page: Page, origin: string, authors: Author[]) {
  const response = await page.goto(articlePath);
  assert(response, "Open the Source article as an anonymous reader");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html.includes(fixture.html), "Raw HTML includes the article paragraph").toBe(true);
  expect(
    html.includes(writerEmail) || html.includes(fixture.email),
    "No staff emails in article HTML",
  ).toBe(false);
  const article = page.locator("main article.gh-article");
  await article.getByRole("heading", { name: fixture.title, level: 1 }).waitFor();
  await article.locator(".gh-content").getByText(fixture.body, { exact: true }).waitFor();
  const byline = article.locator(".gh-article-author-name");
  const links = byline.getByRole("link");
  // Swap author links in the disposable document to prove the order check can fail.
  if (changed) await links.first().evaluate((first) => first.before(first.nextElementSibling!));
  expect(await links.allTextContents(), "Source byline preserves the assigned order").toEqual(
    authors.map(({ name }) => name),
  );
  expect((await byline.innerText()).trim()).toBe(authors.map(({ name }) => name).join(", "));
  const urls = authors.map((author) => origin + authorPath(author));
  expect(
    await links.evaluateAll((nodes: HTMLAnchorElement[]) => nodes.map(({ href }) => href)),
  ).toEqual(urls);
  const avatars = article.locator(".gh-article-author-image > a");
  expect(
    await avatars.evaluateAll((nodes: HTMLAnchorElement[]) => nodes.map(({ href }) => href)),
  ).toEqual(urls);
  if (authors.some((author) => author.slug === writerProfile.slug)) {
    const image = avatars.locator("img.author-profile-image");
    expect(await image.getAttribute("src")).toMatch(
      /^\/content\/images\/size\/w160\/format\/webp\/\d{4}\/\d{2}\/harbor-portrait\.png$/,
    );
    await image.evaluate((element: HTMLImageElement) => element.decode());
  }
  return links;
}

async function checkArchive(page: Page, origin: string, author: Author, titles: string[]) {
  const url = origin + authorPath(author);
  expect(page.url()).toBe(url);
  expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(url);
  const archive = page.locator(".gh-archive");
  const heading = archive.getByRole("heading", { level: 1, name: author.name, exact: true });
  await heading.waitFor();
  if (author.slug === writerProfile.slug) {
    expect(await heading.getByRole("link").getAttribute("href")).toBe(writerProfile.website);
    await archive
      .locator(".gh-article-excerpt")
      .getByText(writerProfile.bio, { exact: true })
      .waitFor();
    await archive
      .locator(".gh-author-location")
      .getByText(writerProfile.location, { exact: true })
      .waitFor();
    expect(await archive.locator(".gh-author-social a").getAttribute("href")).toBe(
      "https://x.com/mayaferries",
    );
    const portrait = archive.getByRole("img", { name: writerProfile.name });
    expect(await portrait.getAttribute("src")).toMatch(
      /^\/content\/images\/size\/w320\/format\/webp\/\d{4}\/\d{2}\/harbor-portrait\.png$/,
    );
    expect(
      await portrait.evaluate(
        (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
      ),
    ).toBe(true);
  }
  const cards = page.locator(".gh-feed article.gh-card .gh-card-title");
  expect(await page.locator(".gh-feed .gh-card-date").last().getAttribute("datetime")).toBe(
    "2026-01-01",
  );
  expect(
    await cards.allTextContents(),
    "Author archive includes exactly their published posts",
  ).toEqual(titles);
}

async function followArchive(
  page: Page,
  link: Locator,
  origin: string,
  author: Author,
  titles: string[],
) {
  const [opened] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === origin + authorPath(author) && response.request().isNavigationRequest(),
    ),
    link.click(),
  ]);
  expect(opened.status(), "Follow the Source byline to the author archive").toBe(200);
  const html = await opened.text();
  expect(
    html.includes(writerEmail) || html.includes(fixture.email),
    "No staff emails in archive HTML",
  ).toBe(false);
  await checkArchive(page, origin, author, titles);
}

test("Order post authors in Admin and follow their Source byline to filtered archives", async () => {
  await withMemberPublication(
    async ({ origin, page: ownerPage, openViewer, mailUrl, password, owner }) => {
      await ownerPage.setViewportSize(desktop);
      await ownerPage.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      expect(
        (
          await ownerPage.request.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
        "Sign in as the Owner",
      ).toBe(201);
      const {
        users: [ownerProfile],
      } = await checked(
        await ownerPage.request.get(admin + "users/me/?include=roles"),
        200,
        "Read the Owner identity",
      );
      expect(ownerProfile).toMatchObject({
        id: owner.id,
        name: fixture.name,
        roles: [{ name: "Owner" }],
      });
      const primary = { id: owner.id, name: fixture.name, slug: ownerProfile.slug };
      const authorPage = await openViewer();
      await authorPage.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      const writer = await inviteAuthor(ownerPage, authorPage, mailUrl, origin);
      await singlePostFixture(ownerPage.request, origin);
      const published = { status: "published", published_at: "2026-01-01T10:00:00.000Z" };
      await seedPost(ownerPage, { ...published, title: ownerOnly }, [primary]);
      await seedPost(ownerPage, { ...published, title: writerOnly }, [writer]);
      const privateId = await seedPost(
        ownerPage,
        { title: "Unreleased ferry plans", status: "draft" },
        [writer],
      );
      const id = await seedPost(
        ownerPage,
        {
          status: "draft",
          title: fixture.title,
          slug: fixture.slug,
          lexical: content(fixture.body).lexical,
        },
        [primary],
      );

      // The upstream editor acceptance test hides Authors from an Author on their own editable draft.
      await openSettings(authorPage, privateId);
      expect(await authorPage.getByTestId("settings-authors-picker").count()).toBe(0);

      await openSettings(ownerPage, id);
      await checkChips(ownerPage, [primary]);
      await authorInput(ownerPage).click();
      await option(ownerPage, writer.name).waitFor();
      expect(
        await option(ownerPage, primary.name).count(),
        "Current author is absent from choices",
      ).toBe(0);
      await changeAssignment(ownerPage, id, [primary, writer], async () => {
        await authorInput(ownerPage).fill(writer.name);
        await option(ownerPage, writer.name).click();
      });
      await changeAssignment(ownerPage, id, [writer, primary], () =>
        dragBefore(ownerPage, remove(ownerPage, writer.name), remove(ownerPage, primary.name)),
      );
      await readAuthors(ownerPage, id, [writer, primary], "draft");
      await ownerPage.reload();
      await openSettings(ownerPage, id);
      await checkChips(ownerPage, [writer, primary]);
      await chips(ownerPage)
        .first()
        .evaluate((node) => node.scrollIntoView({ block: "center" }));
      await capture(ownerPage, "admin-ordered-authors");

      await toggle(ownerPage).click();
      await publish(ownerPage, id);
      await ownerPage
        .getByRole("dialog")
        .getByRole("button", { name: "Close", exact: true })
        .click();
      await readAuthors(ownerPage, id, [writer, primary], "published");

      const reader = await openViewer();
      for (const viewport of [desktop, mobile]) {
        await reader.setViewportSize(viewport);
        const byline = await checkArticle(reader, origin, [writer, primary]);
        await capture(reader, "public-byline", true);
        await followArchive(reader, byline.first(), origin, writer, [fixture.title, writerOnly]);
        await capture(reader, "public-author-archive", true);
        const reloadedByline = await checkArticle(reader, origin, [writer, primary]);
        await followArchive(reader, reloadedByline.nth(1), origin, primary, [
          fixture.title,
          ownerOnly,
        ]);
      }

      await openSettings(ownerPage, id);
      await changeAssignment(ownerPage, id, [primary], () =>
        remove(ownerPage, writer.name).press("Enter"),
      );
      await readAuthors(ownerPage, id, [primary], "published");
      await checkArticle(reader, origin, [primary]);
      expect((await reader.goto(authorPath(writer)))?.status()).toBe(200);
      await checkArchive(reader, origin, writer, [writerOnly]);
    },
  );
});
