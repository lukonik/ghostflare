import type { Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const stories = Array.from({ length: 22 }, (_, index) => {
  const rank = index + 1;
  return {
    title: "Crossing " + rank,
    slug: "crossing-" + rank,
    text: "Board at landing " + rank + ".",
    published_at: new Date(Date.UTC(2025, 0, 23 - rank, 12)).toISOString(),
    featured: [1, 3, 5, 8, 12, 17, 21].includes(rank),
    visibility: [3, 12].includes(rank) ? "members" : "public",
  };
});
const featured = stories.filter((story) => story.featured);
const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

async function seed(page: Page, origin: string, password: string) {
  const api = page.request;
  expect(
    (await api.post(admin + "session/", { data: { username: fixture.email, password } })).status(),
  ).toBe(201);
  await singlePostFixture(api, origin);
  let first: { id: string; updated_at: string } | undefined;
  // Create oldest first to distinguish publication order from insertion order.
  for (const { text, ...story } of [...stories].reverse()) {
    const result = await api.post(admin + "posts/", {
      data: {
        posts: [
          {
            ...story,
            tags: story.slug === "crossing-22" ? ["Notices", "#Private"] : [],
            status: "published",
            lexical: content(text).lexical,
          },
        ],
      },
    });
    expect(result.status(), story.title).toBe(201);
    const [saved] = (await result.json()).posts;
    expect(saved).toMatchObject({ featured: story.featured, title: story.title });
    first = saved;
  }
  if (!first) throw new Error("Missing lead post");
  return first;
}

async function customize(page: Page, header_style: string, show_featured_posts = false) {
  const values = {
    header_style,
    show_featured_posts,
    header_text: "Find a sailing",
    background_image: false,
    show_publication_info_sidebar: header_style === "Search",
  };
  const response = await page.request.put(admin + "custom_theme_settings/", {
    data: { custom_theme_settings: Object.entries(values).map(([key, value]) => ({ key, value })) },
  });
  expect(response.status(), header_style).toBe(200);
}

async function cards(reader: Page, region: string, expected: typeof stories) {
  const items = await reader.locator(region + " .gh-card").evaluateAll((nodes) =>
    nodes.map((node) => ({
      title: node.querySelector(".gh-card-title")?.textContent?.trim(),
      path: node.querySelector<HTMLAnchorElement>(".gh-card-title a")?.pathname,
      excerpt: node.querySelector(".gh-card-excerpt")?.textContent?.trim() ?? "",
    })),
  );
  if (import.meta.env.MODE === "changed" && region === ".gh-header-middle")
    [items[0], items[1]] = [items[1], items[0]];
  expect(items, region + " in publication order").toEqual(
    expected.map(({ title, slug, visibility, text }) => ({
      title,
      path: "/" + slug + "/",
      excerpt: visibility === "public" ? text : "",
    })),
  );
}

async function check(
  reader: Page,
  layout: "highlight" | "magazine" | "search",
  picks: typeof stories,
) {
  const magazine = layout === "magazine";
  const search = layout === "search";
  const offset = search ? 0 : magazine ? 7 : picks.length ? 4 : 10;
  for (const viewport of viewports) {
    await reader.setViewportSize(viewport);
    const response = await reader.goto("/");
    expect(response?.status()).toBe(200);
    const raw = await response!.text();
    for (const story of stories.filter((story) => story.visibility === "members"))
      expect(raw.includes(story.text), "Restricted body of " + story.title).toBe(false);

    const desktop = viewport.width === 1280;
    expect((await reader.locator(".gh-container-title").textContent())?.trim()).toBe("Latest");
    await cards(reader, ".gh-feed", stories.slice(offset, offset + 12));
    if (search) {
      expect(await reader.locator(".gh-header-title").innerText()).toBe("Find a sailing");
      const button = reader
        .locator(".gh-header")
        .getByRole("button", { name: "Search posts, tags and authors" });
      expect(await button.innerText()).toBe("Search posts, tags and authors");
      expect(await button.isVisible()).toBe(true);
      const sidebar = reader.locator(".gh-container.has-sidebar .gh-sidebar");
      expect(await sidebar.locator(".gh-about-title").textContent()).toBe(fixture.site);
      expect(await sidebar.isVisible()).toBe(desktop);
    } else {
      expect(await reader.locator(".gh-sidebar").count()).toBe(0);
      expect(await reader.locator(".gh-header.is-" + layout).isVisible()).toBe(true);
      if (magazine) {
        await cards(reader, ".gh-header", stories.slice(0, 7));
        await cards(reader, ".gh-header-left", stories.slice(1, 4));
        await cards(reader, ".gh-header-right", stories.slice(4, 7));
      } else {
        await cards(reader, ".gh-header-left", stories.slice(0, 1));
        await cards(reader, ".gh-header-middle", stories.slice(1, 4));
        await cards(reader, ".gh-header-right", picks.length ? picks : stories.slice(4, 10));
      }
    }
    if (picks.length) {
      expect(await reader.locator(".gh-featured-title").textContent()).toBe("Featured");
      await cards(reader, ".gh-featured", picks);
      expect(await reader.locator(".gh-featured .gh-card:visible").count()).toBe(
        magazine && !desktop ? 3 : picks.length,
      );
    } else expect(await reader.locator(".gh-featured").count()).toBe(0);
    if (import.meta.env.MODE !== "changed") {
      const name = layout + (picks.length ? "-" + picks[0].slug : "");
      await reader.screenshot({
        animations: "disabled",
        path: `test-results/source-layouts/${worker ? "worker" : "ghost"}-${name}-${viewport.width}.png`,
      });
    }
  }
}

test("Source divides the latest and featured cards across Highlight, Magazine and Search", async () => {
  await withMemberPublication(
    async ({ page, origin, password, openViewer }) => {
      const first = await seed(page, origin, password);
      const reader = await openViewer();
      await customize(page, "Highlight");
      await check(reader, "highlight", []);
      await customize(page, "Highlight", true);
      await check(reader, "highlight", featured.slice(0, 6));

      // The lead story remains newest but must leave the warm featured list.
      const update = await page.request.put(admin + "posts/" + first.id + "/", {
        data: { posts: [{ updated_at: first.updated_at, featured: false }] },
      });
      expect(update.status()).toBe(200);
      expect((await update.json()).posts[0].featured).toBe(false);
      await check(reader, "highlight", featured.slice(1));
      await customize(page, "Magazine", true);
      await check(reader, "magazine", featured.slice(1, 5));
      await customize(page, "Search");
      await check(reader, "search", []);
      // The isolated Ghost cannot load the external Sodo Search script.
      if (worker) {
        await reader.getByRole("button", { name: "Search posts, tags and authors" }).click();
        const field = reader.getByRole("searchbox");
        for (const [query, name, target] of [
          ["landing 22", "Crossing 22", "/crossing-22/"],
          ["notices", "Notices", "/tag/notices/"],
          [fixture.name, fixture.name, "/author/test/"],
        ]) {
          await field.fill(query);
          const result = reader.locator("#search").getByRole("link", { name, exact: true });
          expect(await result.getAttribute("href")).toBe(origin + target);
        }
        for (const query of ["Private", "landing 12"]) {
          await field.fill(query);
          await reader.getByText("No results found").waitFor();
          expect(await reader.locator("#search a").count()).toBe(0);
        }
      }
    },
    { port: 2496 },
  );
});
