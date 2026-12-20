import type { APIResponse, Locator, Page } from "playwright";
import { readFileSync } from "node:fs";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { archive, readUploadedTheme, themeApi } from "../theme-helpers";

const settingsPath = admin + "custom_theme_settings/";
const postPath = "/harbor-notes/";
const pagePath = "/port-timetable/";
const tagPath = "/tag/crossings/";
const restrictedPath = "/channel-soundings/";
const cover = "https://static.ghost.org/v5.0.0/images/publication-cover.jpg";
const posts = [
  { title: "Harbor notes", text: "The morning ferry leaves at seven." },
  { title: "Friday crossings", text: "Friday manifests list two spare launches." },
  { title: "Channel soundings", text: "Channel surveyors have completed their repairs." },
];
const pageTitle = "Port timetable";
const pageText = "Summer crossings start in June.";
const description = "Thoughts, stories and ideas.";
const tag = { name: "Crossings", description: "Updates from the ferry routes." };
const postHead = {
  meta_title: "Harbor notes SEO",
  meta_description: "Morning ferry information.",
  og_title: "Harbor notes on social",
  og_description: "Read our morning bulletin.",
  twitter_title: "Harbor notes on Twitter",
  twitter_description: "News from the jetty.",
};
const tagHead = {
  meta_title: "Harbor crossings archive",
  meta_description: "Find past crossings.",
  og_title: "Crossings on social",
  og_description: "Ferry routes for visitors.",
  twitter_title: "Crossings on Twitter",
  twitter_description: "Browse recent routes.",
};
const pageExcerpt = "Regular sailings every day.";
const menu = [
  { label: "Home", url: "/" },
  { label: tag.name, url: tagPath },
  { label: "Timetable", url: pagePath },
];
const secondaryMenu = [{ label: "Read Harbor notes", url: postPath }];
const defaults = {
  navigation_layout: "Logo in the middle",
  header_style: "Landing",
  header_text: null,
  background_image: true,
  post_feed_style: "List",
  show_author: true,
  show_publish_date: true,
  show_post_metadata: true,
  show_related_articles: true,
  signup_heading: null,
  signup_subheading: null,
};
const customized = {
  navigation_layout: "Logo on the left",
  header_style: "Landing",
  header_text: "Dispatches from the harbor",
  background_image: false,
  post_feed_style: "Grid",
  show_author: false,
  show_publish_date: false,
  show_post_metadata: false,
  show_related_articles: false,
  signup_heading: "Get the harbor bulletin",
  signup_subheading: "New sailing notes in your inbox.",
};
const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

async function seed(staff: Page, origin: string, password: string) {
  const api = staff.request;
  expect(
    (await api.post(admin + "session/", { data: { username: fixture.email, password } })).status(),
  ).toBe(201);
  await singlePostFixture(api, origin);
  const settings = await api.put(admin + "settings/", {
    data: {
      settings: [
        { key: "navigation", value: menu },
        { key: "secondary_navigation", value: secondaryMenu },
      ],
    },
  });
  expect(settings.status()).toBe(200);
  const createdTag = await api.post(admin + "tags/", {
    data: { tags: [{ ...tag, ...tagHead }] },
  });
  expect(createdTag.status()).toBe(201);
  let firstPostId: string | undefined;
  for (const [index, { title, text }] of posts.entries()) {
    const fields = index === 0 ? postHead : {};
    const created = await api.post(admin + "posts/", {
      data: {
        posts: [
          {
            ...fields,
            title,
            status: "published",
            visibility: index === 2 ? "members" : "public",
            published_at: new Date(Date.UTC(2025, 0, 3 - index, 12)).toISOString(),
            lexical: content(text).lexical,
            tags: [tag.name],
          },
        ],
      },
    });
    expect(created.status(), "Publish " + title).toBe(201);
    if (index === 0) {
      const { posts: published } = await created.json();
      firstPostId = published[0].id;
    }
  }
  const createdPage = await api.post(admin + "pages/", {
    data: {
      pages: [
        {
          title: pageTitle,
          status: "published",
          custom_excerpt: pageExcerpt,
          lexical: content(pageText).lexical,
        },
      ],
    },
  });
  expect(createdPage.status(), "Publish the timetable page").toBe(201);
  assert(firstPostId, "The first post has a public edit redirect");
  return firstPostId;
}

async function readSettings(response: APIResponse) {
  expect(response.status()).toBe(200);
  const { custom_theme_settings }: { custom_theme_settings: { key: string; value: unknown }[] } =
    await response.json();
  return Object.fromEntries(custom_theme_settings.map(({ key, value }) => [key, value]));
}

async function writeSettings(staff: Page, values: Record<string, unknown>) {
  const response = await staff.request.put(settingsPath, {
    data: { custom_theme_settings: Object.entries(values).map(([key, value]) => ({ key, value })) },
  });
  expect(response.headers()["x-cache-invalidate"]).toBe("/*");
  return readSettings(response);
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    animations: "disabled",
    path: `test-results/source-settings/${worker ? "worker" : "ghost"}-${name}-${page.viewportSize()?.width}.png`,
  });
}

async function visit(page: Page, path: string, status = 200) {
  const response = await page.goto(path);
  expect(response?.status(), "Open " + path).toBe(status);
  expect(response?.headers()["content-type"]).toContain("text/html");
}

async function checkFooter(page: Page, heading: string, subheading: string) {
  expect(await page.locator(".gh-footer-signup-header").innerText()).toBe(heading);
  expect(await page.locator(".gh-footer-signup-subhead").innerText()).toBe(subheading);
  expect(await page.locator(".gh-footer-signup input[type=email]").isVisible()).toBe(true);
}

async function checkLinks(nav: Locator, links: typeof menu, origin: string) {
  expect(
    await nav.getByRole("link").evaluateAll((nodes) =>
      nodes.map((node) => ({
        label: node.textContent?.trim(),
        url: (node as HTMLAnchorElement).href,
      })),
    ),
  ).toEqual(links.map(({ label, url }) => ({ label, url: origin + url })));
}

async function checkCards(page: Page, style: "list" | "grid", metadata: boolean) {
  const feed = page.locator(`.gh-container.is-${style} .gh-feed`);
  expect(await feed.isVisible(), "Source renders the selected " + style + " feed").toBe(true);
  expect(await feed.locator(".gh-card-title").allTextContents()).toEqual(
    posts.map(({ title }) => title),
  );
  expect(await feed.locator(".gh-card-author").count()).toBe(metadata ? posts.length : 0);
  expect(await feed.locator(".gh-card-date").count()).toBe(metadata ? posts.length : 0);
  if (style === "grid") {
    const boxes = await feed.locator(".gh-card").evaluateAll((nodes) =>
      nodes.map((node) => {
        const { left, top } = node.getBoundingClientRect();
        return { left, top };
      }),
    );
    expect(new Set(boxes.map(({ left }) => left)).size).toBe(
      page.viewportSize()?.width === 390 ? 1 : 3,
    );
  }
}

async function checkHead(
  page: Page,
  canonical: string,
  values: typeof postHead,
  type: "article" | "website",
  author = false,
) {
  expect(await page.title()).toBe(values.meta_title);
  expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(canonical);
  const tags = {
    'name="description"': values.meta_description,
    'property="og:site_name"': fixture.site,
    'property="og:type"': type,
    'property="og:title"': values.og_title,
    'property="og:description"': values.og_description,
    'property="og:url"': canonical,
    'property="og:image"': cover,
    'name="twitter:card"': "summary_large_image",
    'name="twitter:title"': values.twitter_title,
    'name="twitter:description"': values.twitter_description,
    'name="twitter:url"': canonical,
    'name="twitter:image"': cover,
    ...(author && {
      'name="twitter:label1"': "Written by",
      'name="twitter:data1"': fixture.name,
    }),
    ...(type === "article" && {
      'name="twitter:label2"': "Filed under",
      'name="twitter:data2"': tag.name,
    }),
  };
  for (const [attribute, expected] of Object.entries(tags)) {
    expect(await page.locator(`head meta[${attribute}]`).getAttribute("content"), attribute).toBe(
      expected,
    );
  }
}

async function checkShare(page: Page, canonical: string) {
  const share = page.locator(".gh-button-share");
  expect(await share.isVisible()).toBe(true);
  expect(await share.innerText()).toBe("Share");
  expect(await share.getAttribute("href")).toBe("#/share");
  const permalink = new URL(page.url());
  permalink.hash = "/share";
  await share.click();
  await page.waitForURL(permalink.href);
  // Ghost's actual dialog is supplied by the external Portal bundle.
  if (worker) {
    const input = page.getByLabel("Link to this post");
    await input.waitFor({ state: "visible" });
    expect(await input.inputValue()).toBe(canonical);
    const email = await page.getByRole("link", { name: "Email this post" }).getAttribute("href");
    expect(new URL(email!).searchParams.get("subject")).toBe(postHead.og_title);
    expect(new URL(email!).searchParams.get("body")).toBe(postHead.og_title + "\n\n" + canonical);
  }
}

async function checkRestricted(
  read: (path: string) => Promise<{ status: number; text: () => Promise<string> }>,
  metadata: boolean,
) {
  for (const path of ["/", tagPath, restrictedPath]) {
    const response = await read(path);
    expect(response.status, path).toBe(200);
    const raw = await response.text();
    expect(raw, "The members-only paragraph is withheld at " + path).not.toContain(
      "Channel surveyors have completed",
    );
    if (path === restrictedPath) {
      expect(raw).toContain("This post is for subscribers only");
      expect(
        /class="gh-meta-share(?:\s|")/.test(raw),
        "Members-only article metadata follows the setting",
      ).toBe(metadata);
    }
  }
}

test("Source preserves its custom layouts, navigation and sharing when reactivated", async () => {
  await withMemberPublication(
    async ({ origin, page: staff, password, openViewer, read }) => {
      const postId = await seed(staff, origin, password);
      const reader = await openViewer();
      // Use the same local image for the stock cover. All other external
      // requests, including Portal, remain blocked by the fixture.
      await reader.route(cover, (route) =>
        route.fulfill({
          contentType: "image/png",
          body: readFileSync(new URL("../ferry.png", import.meta.url)),
        }),
      );
      await reader.setViewportSize(viewports[0]);
      expect(await readSettings(await staff.request.get(settingsPath))).toMatchObject(defaults);
      await visit(reader, "/");
      expect(await reader.locator("#gh-navigation.is-middle-logo").isVisible()).toBe(true);
      expect(await reader.locator(".gh-header.is-classic h1").innerText()).toBe(description);
      const image = reader.locator(".gh-header-image");
      expect(await image.getAttribute("alt")).toBe(fixture.site);
      await image.evaluate((element: HTMLImageElement) => element.decode());
      await checkCards(reader, "list", true);
      await checkFooter(reader, fixture.site, description);
      await capture(reader, "default-home");
      await reader.setViewportSize(viewports[1]);
      await capture(reader, "default-home");
      await reader.setViewportSize(viewports[0]);

      await visit(reader, postPath + "?from=nav");
      expect(await reader.locator(".gh-article-meta").isVisible()).toBe(true);
      expect(await reader.getByRole("heading", { name: "Read more" }).isVisible()).toBe(true);
      await checkHead(reader, origin + postPath, postHead, "article", true);
      await checkShare(reader, origin + postPath);
      await checkRestricted(read, true);

      const edits =
        import.meta.env.MODE === "changed"
          ? { ...customized, post_feed_style: "List" }
          : customized;
      expect(await writeSettings(staff, edits)).toMatchObject(edits);
      await visit(reader, "/");
      await checkCards(reader, "grid", false);
      expect(await reader.locator(".gh-header-title").innerText()).toBe(customized.header_text);

      const off = { ...customized, header_style: "Off" };
      expect(await writeSettings(staff, { header_style: "Off" })).toMatchObject(off);
      await visit(reader, "/");
      expect(await reader.locator(".gh-header").count()).toBe(0);
      await checkCards(reader, "grid", false);
      await capture(reader, "off-home");
      expect(await writeSettings(staff, { header_style: "Landing" })).toMatchObject(customized);

      const { upload, activate } = themeApi(staff);
      const uploaded = await upload(archive("harbor", "Alternate theme"));
      expect(uploaded.status()).toBe(200);
      await activate("harbor");
      await readUploadedTheme(reader, origin + "/", "Alternate theme · " + fixture.site);
      await activate("source");
      expect(await readSettings(await staff.request.get(settingsPath))).toMatchObject(customized);
      await checkRestricted(read, false);

      for (const viewport of viewports) {
        await reader.setViewportSize(viewport);
        await visit(reader, "/");
        expect(await reader.locator("#gh-navigation.is-left-logo").isVisible()).toBe(true);
        expect(await reader.locator(".gh-header.is-classic h1").innerText()).toBe(
          customized.header_text,
        );
        expect(await reader.locator(".gh-header-image").count()).toBe(0);
        await checkCards(reader, "grid", false);
        await checkFooter(reader, customized.signup_heading, customized.signup_subheading);
        await capture(reader, "custom-home");
        await reader.locator(".gh-footer-signup").scrollIntoViewIfNeeded();
        await capture(reader, "custom-footer");
        await checkLinks(reader.locator(".gh-footer-menu"), secondaryMenu, origin);

        const primary = reader.locator(".gh-navigation-menu");
        const narrow = viewport.width === 390;
        if (narrow) {
          expect(await primary.isVisible()).toBe(false);
          await reader.getByRole("button", { name: "Menu", exact: true }).click();
          await capture(reader, "custom-menu");
        }
        expect(await primary.isVisible()).toBe(true);
        await checkLinks(primary, menu, origin);
        await primary.getByRole("link", { name: tag.name }).click();
        await reader.waitForURL(origin + tagPath);
        expect(await reader.getByRole("heading", { name: tag.name, level: 1 }).innerText()).toBe(
          tag.name,
        );
        expect(await reader.locator(".gh-article-excerpt").innerText()).toBe(tag.description);
        await checkHead(reader, origin + tagPath, tagHead, "website");
        await checkCards(reader, "grid", false);
        await capture(reader, "custom-tag");

        await reader.getByRole("link", { name: posts[0].title, exact: true }).click();
        await reader.waitForURL(origin + postPath);
        expect(await reader.getByRole("heading", { level: 1 }).innerText()).toBe(posts[0].title);
        expect(await reader.locator(".gh-content").innerText()).toBe(posts[0].text);
        expect(await reader.locator(".gh-meta-share, .gh-button-share").count()).toBe(0);
        expect(await reader.getByRole("heading", { name: "Read more" }).count()).toBe(0);
        await checkHead(reader, origin + postPath, postHead, "article", true);
        await capture(reader, "custom-post");

        await visit(reader, pagePath);
        expect(await reader.getByRole("heading", { level: 1 }).innerText()).toBe(pageTitle);
        expect(await reader.locator(".gh-content").innerText()).toBe(pageText);
        await checkHead(
          reader,
          origin + pagePath,
          {
            meta_title: pageTitle,
            meta_description: pageExcerpt,
            og_title: pageTitle,
            og_description: pageExcerpt,
            twitter_title: pageTitle,
            twitter_description: pageExcerpt,
          },
          "website",
          true,
        );
        await capture(reader, "custom-page");
      }

      for (const [from, to] of [
        ["/harbor-notes?from=nav", postPath + "?from=nav"],
        ["/HARBOR-NOTES/?from=Nav", postPath + "?from=Nav"],
        [tagPath + "page/1/?from=nav", tagPath + "?from=nav"],
        ["/page/1/?from=nav", "/?from=nav"],
        [postPath + "amp/?from=nav", postPath + "?from=nav"],
        ["/feed/", "/rss/"],
        [tagPath + "feed/?from=nav", tagPath + "rss/"],
        ["/author/test/feed/", "/author/test/rss/"],
      ]) {
        const response = await read(from);
        expect(response.status, from).toBe(301);
        expect(new URL(response.headers.get("location")!, origin).href).toBe(origin + to);
      }
      for (const [from, to] of [
        [postPath + "edit/?from=nav", "/ghost/#/editor/post/" + postId + "/"],
        [tagPath + "edit/", "/ghost/#/tags/crossings/"],
        ["/author/test/edit/", "/ghost/#/settings/staff/test/"],
      ]) {
        const editor = await read(from);
        expect(editor.status, from).toBe(302);
        expect(new URL(editor.headers.get("location")!, origin).href).toBe(origin + to);
      }
      for (const path of [
        "/page/0/",
        pagePath + "page/2/",
        "/tag/unknown-crossings/",
        "/not-a-harbor-page/",
      ]) {
        const response = await read(path);
        expect(response.status, path).toBe(404);
        expect(response.headers.get("location")).toBeNull();
        expect(response.headers.get("content-type")).toContain("text/html");
      }
      await visit(reader, "/not-a-harbor-page/", 404);
      expect(await reader.getByRole("heading", { level: 1 }).innerText()).toBe("404");
      await reader.getByRole("link", { name: "Go to the front page" }).click();
      await reader.waitForURL(origin + "/");
      expect(await reader.locator(".gh-header-title").innerText()).toBe(customized.header_text);
    },
    { port: 2382, secondReader: true, useStructuredData: true },
  );
});
