import type { Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor, writerProfile } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
// Source 1.7.7 sets posts_per_page in its package.json. The channel controller
// applies it to both taxonomy routes before rendering the archive feed.
const postsPerPage = 12;
const harborTag = {
  name: "Harbor crossings",
  slug: "harbor-crossings",
  description: "Departure reports from the ferry docks.",
};
const unusedTag = { name: "Unused tide chart", slug: "unused-tide-chart" };
const shared = Array.from({ length: 24 }, (_, index) => {
  const day = String(index + 1).padStart(2, "0");
  return {
    title: `Crossing report ${day}`,
    slug: `crossing-report-${day}`,
    published_at: `2026-01-${day}T10:00:00.000Z`,
  };
});
const tagOnly = {
  title: "Rain at the pier",
  slug: "rain-at-the-pier",
  published_at: "2026-01-17T12:00:00.000Z",
};
const authorOnly = {
  title: "The winter watch",
  slug: "the-winter-watch",
  published_at: "2026-01-06T12:00:00.000Z",
};
const draft = { title: "Unreleased tide bulletin", slug: "unreleased-tide-bulletin" };
const unrelated = {
  title: "Town hall minutes",
  slug: "town-hall-minutes",
  published_at: "2026-01-31T12:00:00.000Z",
};
const lexical = content(fixture.body).lexical;
const feedSelector = ".gh-feed > article.gh-card";

type Entry = (typeof shared)[number];
type ArchiveKind = "tag" | "author";

function archivePath(kind: ArchiveKind, slug: string, number = 1) {
  const base = `/${kind}/${slug}/`;
  return number === 1 ? base : base + `page/${number}/`;
}

const archives = [
  {
    kind: "tag",
    ...harborTag,
    entryLink: ".gh-article-tag",
    entries: [...shared, tagOnly],
  },
  {
    kind: "author",
    ...writerProfile,
    description: writerProfile.bio,
    entryLink: ".gh-article-author-name a",
    entries: [...shared, authorOnly],
  },
] as const;

type Archive = (typeof archives)[number];

function cardsFor(origin: string, entries: Entry[]) {
  return entries.map(({ title, slug, published_at }) => ({
    title,
    href: origin + "/" + slug + "/",
    date: published_at.slice(0, 10),
  }));
}

async function createTag(page: Page, tag: typeof unusedTag) {
  const response = await page.request.post(admin + "tags/", { data: { tags: [tag] } });
  expect(response.status(), "Create " + tag.name).toBe(201);
  const { tags } = await response.json();
  expect(tags[0]).toMatchObject(tag);
  return tags[0].id as string;
}

async function createPost(
  page: Page,
  fields: { title: string; slug: string; published_at?: string },
  author: string,
  tag?: string,
) {
  const response = await page.request.post(admin + "posts/", {
    data: {
      posts: [
        {
          ...fields,
          lexical,
          status: fields.published_at ? "published" : "draft",
          authors: [{ id: author }],
          tags: tag ? [{ id: tag }] : [],
        },
      ],
    },
  });
  expect(response.status(), "Create " + fields.title).toBe(201);
}

async function checkEmpty(page: Page, path: string) {
  const response = await page.goto(path);
  assert(response, "Read empty archive " + path);
  expect(response.status(), path + " has no public archive results").toBe(404);
  expect(await page.locator(feedSelector).count()).toBe(0);
  expect(await page.locator('link[rel="next"]').count()).toBe(0);
  const message = path.endsWith("/page/4/") ? "Page not found." : "Page not found";
  expect(await page.title()).toBe("404 — " + message);
  expect(await page.getByRole("heading", { level: 1 }).innerText()).toBe("404");
  expect(await page.getByRole("heading", { level: 2 }).innerText()).toBe(message);
  const home = page.getByRole("link", { name: "Go to the front page →" });
  expect(await home.evaluate((link: HTMLAnchorElement) => link.href)).toBe(
    new URL("/", page.url()).href,
  );
}

async function readCards(page: Page) {
  return page.locator(feedSelector).evaluateAll((cards) =>
    cards.map((card) => {
      const link = card.querySelector<HTMLAnchorElement>(".gh-card-title a");
      return {
        title: link?.textContent?.trim(),
        href: link?.href,
        date: card.querySelector(".gh-card-date")?.getAttribute("datetime"),
      };
    }),
  );
}

async function checkDocument(
  page: Page,
  response: Response | null,
  origin: string,
  archive: Archive,
  entries: Entry[],
  number: number,
) {
  const path = archivePath(archive.kind, archive.slug, number);
  const url = origin + path;
  assert(response, "Read " + path);
  expect(response.status(), path).toBe(200);
  expect(response.url()).toBe(url);

  // Check the HTTP response independently from the page that runs Source's
  // infinite scroll script. A direct read renders just that page of results.
  const html = await response.text();
  const raw = await page.evaluate(
    ({ html, selector, url }) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const headLink = (rel: string) =>
        doc.querySelector(`head link[rel="${rel}"]`)?.getAttribute("href") ?? null;
      return {
        canonical: headLink("canonical"),
        previous: headLink("prev"),
        next: headLink("next"),
        cards: Array.from(doc.querySelectorAll(selector), (card) => {
          const link = card.querySelector(".gh-card-title a");
          const href = link?.getAttribute("href");
          return {
            title: link?.textContent?.trim(),
            href: href && new URL(href, url).href,
            date: card.querySelector(".gh-card-date")?.getAttribute("datetime"),
          };
        }),
      };
    },
    { html, selector: feedSelector, url },
  );
  const start = (number - 1) * postsPerPage;
  const expected = cardsFor(origin, entries.slice(start, start + postsPerPage));
  expect(raw, path + " returns only its published archive entries and scoped head links").toEqual({
    canonical: url,
    previous: number > 1 ? origin + archivePath(archive.kind, archive.slug, number - 1) : null,
    next:
      start + postsPerPage < entries.length
        ? origin + archivePath(archive.kind, archive.slug, number + 1)
        : null,
    cards: expected,
  });
  const heading = page.locator(".gh-archive").getByRole("heading", {
    level: 1,
    name: archive.name,
    exact: true,
  });
  await heading.waitFor();
  expect(await page.locator(".gh-archive .gh-article-excerpt").innerText()).toBe(
    archive.description,
  );
  expect(await readCards(page)).toEqual(expected);
  expect(await page.locator("body").evaluate((body) => body.classList.contains("paged"))).toBe(
    number > 1,
  );
  const seeAll = page.locator(".gh-more a");
  expect(await seeAll.getAttribute("href")).toBe(origin + "/page/2/");
  expect(await seeAll.isVisible(), "Source hides the root See all link on archives").toBe(false);
  expect(await page.locator(".pagination:visible").count()).toBe(0);
  const box = await heading.boundingBox();
  const card = await page.locator(feedSelector).first().boundingBox();
  const viewport = page.viewportSize();
  assert(box && card && viewport);
  expect(box.y + box.height).toBeLessThan(card.y);
  for (const region of [box, card]) {
    expect(region.x).toBeGreaterThanOrEqual(0);
    expect(region.x + region.width).toBeLessThanOrEqual(viewport.width);
  }
}

async function capture(page: Page, scene: string, fullPage = false) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const portrait = page.locator(".gh-archive img.gh-article-image");
  if (await portrait.count()) await portrait.evaluate((image: HTMLImageElement) => image.decode());
  await page.screenshot({
    path: `test-results/archives/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

test("Read and scroll the Source tag and author archives across three pages", async () => {
  await withMemberPublication(
    async ({ origin, page: staff, openViewer, password, owner, mailUrl }) => {
      expect(
        (
          await staff.request.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
        "Sign in as the disposable Owner",
      ).toBe(201);
      await singlePostFixture(staff.request, origin);
      const writer = await inviteAuthor(staff, await openViewer(), mailUrl, origin);
      const tag = await createTag(staff, harborTag);
      await createTag(staff, unusedTag);
      await createPost(staff, draft, writer.id, tag);
      const reader = await openViewer();
      expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
      await checkEmpty(reader, archivePath("tag", unusedTag.slug));
      await checkEmpty(reader, archivePath("author", writer.slug));

      // Insert the newer half first so publication order differs from insert order.
      for (const entry of [...shared.slice(12), ...shared.slice(0, 12)]) {
        await createPost(staff, entry, writer.id, tag);
      }
      await createPost(staff, tagOnly, owner.id, tag);
      await createPost(staff, authorOnly, writer.id);
      await createPost(staff, unrelated, owner.id);

      const top = shared.at(-1)!;
      for (const viewport of viewports) {
        await reader.setViewportSize(viewport);
        for (const archive of archives) {
          const entries = [...archive.entries].sort((a, b) =>
            b.published_at.localeCompare(a.published_at),
          );
          const path = archivePath(archive.kind, archive.slug);
          expect((await reader.goto("/" + top.slug + "/"))?.status()).toBe(200);
          const link = reader.locator(archive.entryLink);
          expect((await link.textContent())?.trim()).toBe(archive.name);
          expect(await link.evaluate((anchor: HTMLAnchorElement) => anchor.href)).toBe(
            origin + path,
          );
          const [opened] = await Promise.all([
            reader.waitForResponse(
              (response) =>
                response.request().isNavigationRequest() && response.url() === origin + path,
            ),
            link.click(),
          ]);
          await checkDocument(reader, opened, origin, archive, entries, 1);
          await capture(reader, archive.kind + "-first-page");

          // Source observes the footer on archive pages. Bring it into view
          // twice to exercise the actual requests, DOM append and terminal state.
          for (const number of [2, 3]) {
            const next = origin + archivePath(archive.kind, archive.slug, number);
            const [loaded] = await Promise.all([
              reader.waitForResponse(
                (response) => !response.request().isNavigationRequest() && response.url() === next,
              ),
              reader.locator(".gh-footer").scrollIntoViewIfNeeded(),
            ]);
            expect(loaded.status(), "Load more from " + next).toBe(200);
            await expect
              .poll(() => reader.locator(feedSelector).count())
              .toBe(Math.min(number * postsPerPage, entries.length));
            const observed = await readCards(reader);
            // Negative control for the boundary assertion using only a copy of
            // the observation. Put the last card of page one back at page two.
            if (changed && number === 2) observed[postsPerPage] = observed[postsPerPage - 1];
            expect(
              observed,
              "Load more appends each archive entry in order without duplicates",
            ).toEqual(cardsFor(origin, entries.slice(0, number * postsPerPage)));
            expect(reader.url()).toBe(origin + path);
            const nextLink = reader.locator('head link[rel="next"]');
            if (number === 2) {
              expect(await nextLink.getAttribute("href")).toBe(
                origin + archivePath(archive.kind, archive.slug, 3),
              );
              const feed = reader.locator(feedSelector);
              const before = feed.nth(postsPerPage - 1);
              const after = feed.nth(postsPerPage);
              const lastBox = await before.boundingBox();
              const firstBox = await after.boundingBox();
              assert(lastBox && firstBox);
              expect(firstBox.y - lastBox.y - lastBox.height, "Source list gap").toBeCloseTo(42);
              await after.evaluate((card) =>
                card.scrollIntoView({ block: "center", behavior: "instant" }),
              );
              await capture(reader, archive.kind + "-page-boundary");
              await before.getByRole("link").focus();
              await reader.keyboard.press("Tab");
              expect(
                await after.getByRole("link").evaluate((link) => link === document.activeElement),
              ).toBe(true);
            } else {
              expect(await nextLink.count()).toBe(0);
            }
          }

          const last = entries.at(-1)!;
          await reader
            .locator(feedSelector)
            .getByRole("link", { name: last.title, exact: true })
            .click();
          await reader.getByRole("heading", { name: last.title, level: 1 }).waitFor();
          expect(reader.url()).toBe(origin + "/" + last.slug + "/");

          for (const number of [2, 3]) {
            const response = await reader.goto(archivePath(archive.kind, archive.slug, number));
            await checkDocument(reader, response, origin, archive, entries, number);
          }
          await capture(reader, archive.kind + "-last-page", true);
          await checkEmpty(reader, archivePath(archive.kind, archive.slug, 4));
          await capture(reader, archive.kind + "-out-of-range");
        }
      }
    },
    { port: 2460 },
  );
});
