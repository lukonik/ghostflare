import { chromium, type APIRequestContext, type Browser, type Page } from "playwright";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createDraft, publish, readArticle } from "../browser";
import { fixture } from "../fixture";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const side = worker ? "worker" : "ghost";
let origin: string;
let stop: (() => void | Promise<void>) | undefined;
const permalink = `/${fixture.slug}/`;
const contentPath = `/ghost/api/content/posts/slug${permalink}`;

beforeAll(async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(process.env.PARITY_TARGET);
  stop = target.stop;
  if ("start" in target) target.start?.();
  origin = target.origin;
});
afterAll(() => stop?.());

async function singlePostFixture(staff: APIRequestContext) {
  if (worker || process.env.PARITY_TARGET !== undefined) return;
  const result = await staff.get("/ghost/api/admin/posts/?filter=slug:coming-soon");
  expect(result.status()).toBe(200);
  const { posts } = await result.json();
  expect(posts).toHaveLength(1);
  expect(posts[0].slug).toBe("coming-soon");
  const removed = await staff.delete("/ghost/api/admin/posts/" + posts[0].id + "/", {
    headers: { Origin: origin },
  });
  expect(removed.status()).toBe(204);
}

async function checkPagination(staff: APIRequestContext) {
  if (process.env.PARITY_TARGET !== undefined) return;
  const admin = "/ghost/api/admin/posts/";
  // Publish twelve newer articles so the original moves to page two in Source 1.7.7.
  await new Promise((resolve) => setTimeout(resolve, 1050));
  for (let i = 1; i <= 12; i++) {
    const created = await staff.post(admin, {
      data: { posts: [{ title: i === 1 ? "Ghost" : "Crossing " + i, status: "draft" }] },
    });
    expect(created.status()).toBe(201);
    const [draft] = (await created.json()).posts;
    if (i === 1) {
      expect(draft.slug).toBe("ghost-post");
      if (worker) {
        for (const flags of [
          { email_only: true },
          { posts_meta: { email_only: true } },
          { visibility: "paid" },
        ]) {
          const blocked = await staff.put(admin + draft.id + "/", {
            data: { posts: [{ ...flags, updated_at: draft.updated_at, status: "published" }] },
          });
          expect(blocked.status()).toBe(422);
          await read("/ghost-post/", 404);
        }
      }
    }
    const published = await staff.put(admin + draft.id + "/", {
      data: { posts: [{ updated_at: draft.updated_at, status: "published" }] },
    });
    expect(published.status()).toBe(200);
  }
  await read("/ghost-post/", 200);
  const first = await (await read("/", 200)).text();
  expect(first.includes("/page/2/")).toBe(true);
  expect(first.includes(fixture.title)).toBe(false);
  const second = await (await read("/page/2/", 200)).text();
  expect(second.includes(fixture.title)).toBe(true);
  await read("/page/3/", 404);
}

async function clientRead(key: string, id: string) {
  const GhostContentAPI = createRequire(import.meta.url)("@tryghost/content-api");
  const api = new GhostContentAPI({ url: origin, key, version: "v6.0" });
  const [post, listing] = await Promise.all([
    api.posts.read({ slug: fixture.slug }, { include: "authors" }),
    api.posts.browse({ include: "authors" }),
  ]).catch(() => {
    throw new Error("Ghost Content API client could not read the article and listing");
  });
  for (const item of [post, listing[0]]) {
    expect(item.id).toBe(id);
    expect(item.primary_author.name).toBe(fixture.name);
    expect(item.authors.map((a: { name: string }) => a.name)).toEqual([fixture.name]);
    expect(item.url).toBe(origin + permalink);
    expect(item.html).toBe(fixture.html);
  }
}

async function comparePages(reader: Page) {
  await mkdir("test-results/source", { recursive: true });
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await reader.setViewportSize(viewport);
    for (const [name, path] of [
      ["home", "/"],
      ["post", permalink],
    ] as const) {
      const page = await reader.goto(origin + path);
      expect(page?.status()).toBe(200);
      await reader.evaluate(() => document.fonts.ready.then(() => true));
      const link = reader.locator('link[rel="canonical"]');
      expect(await link.getAttribute("href")).toBe(origin + path);
      const title = reader.getByRole("heading", { name: fixture.title, exact: true }).first();
      await title.waitFor({ timeout: 6000 });
      if (name === "home") {
        const href = await reader.locator('a[href$="/harbor-notes/"]').first().getAttribute("href");
        expect(new URL(href!, origin).href).toBe(origin + permalink);
      } else {
        await reader.getByText(fixture.body, { exact: true }).first().waitFor();
        await reader.getByText(fixture.name, { exact: true }).first().waitFor({ timeout: 5000 });
      }
      const metrics = await reader.evaluate(() => ({
        title: document.title,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        description: document.querySelector('meta[name="description"]')?.getAttribute("content"),
        ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute("content"),
        type: document.querySelector('meta[property="og:type"]')?.getAttribute("content"),
      }));
      expect(metrics).toEqual({
        title: name === "post" ? fixture.title : fixture.site,
        description: name === "post" ? undefined : "Thoughts, stories and ideas.",
        ogTitle: undefined,
        type: undefined,
        overflow: 0,
      });
      if (name === "post") {
        expect(
          await reader.locator(".gh-article-author-name a").first().getAttribute("href"),
        ).toMatch(/\/author\/test\/$/);
        const bounds = await title.boundingBox();
        expect(bounds).not.toBeNull();
        const [x, y, width] = viewport.width === 1280 ? [280, 172, 720] : [24.6, 104, 340.8];
        expect(Math.abs(bounds!.x - x)).toBeLessThan(2);
        expect(Math.abs(bounds!.y - y)).toBeLessThan(3);
        expect(Math.abs(bounds!.width - width)).toBeLessThan(2);
      }
      await reader.screenshot({
        path: "test-results/source/" + side + "-" + name + "-" + viewport.width + ".png",
        animations: "disabled",
      });
    }
  }
}

async function viewer(browser: Browser) {
  const page = await browser.newPage({
    baseURL: origin,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 800 },
  });
  await page
    .context()
    .route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
  return page;
}

async function staffRead(staff: APIRequestContext, id: string, publishedAt: string | null) {
  const response = await staff.get(
    `/ghost/api/admin/posts/${id}/?formats=lexical&include=email,newsletter`,
    {
      maxRedirects: 0,
    },
  );
  const status = publishedAt === null ? "draft" : "published";
  expect(response.status(), `Staff read of ${status} post`).toBe(200);
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  const [post] = posts;
  expect(post.id).toBe(id);
  expect(post.title).toBe(fixture.title);
  expect(post.slug).toBe(fixture.slug);
  expect(post.status).toBe(status);
  expect(post.email, "Web-only publication").toBeNull();
  expect(post.published_at).toBe(publishedAt);
  return JSON.parse(post.lexical).root.children;
}

// Anonymous HTTP reads use no browser cookies. Keep the key out of assertion messages.
async function read(path: string, status: number, params?: Record<string, string>) {
  const url = new URL(path, origin);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  expect(response.status, `Anonymous GET ${path}`).toBe(status);
  return response;
}

async function checkDraft(id: string) {
  const home = await (await read("/", 200)).text();
  const key = home.match(/data-key="([a-f0-9]+)"/)?.[1];
  if (!key) throw new Error("Expected a public Content API key on the homepage");
  const denied = await (await read(`/ghost/api/admin/posts/${id}/`, 403)).text();
  expect(JSON.parse(denied).errors[0].type).toBe("NoPermissionError");
  const hidden = await (await read(contentPath, 404, { key })).text();
  expect(JSON.parse(hidden).errors[0].type).toBe("NotFoundError");
  const page = await (await read(permalink, 404)).text();
  for (const [surface, raw] of Object.entries({ admin: denied, content: hidden, page })) {
    expect(raw.includes(fixture.body), `Draft paragraph leaked in ${surface} response`).toBe(false);
    expect(raw.includes(fixture.title), `Draft title leaked in ${surface} response`).toBe(false);
  }
  return key;
}

async function contentRead(key: string, id: string, publishedAt: string) {
  const { posts } = await (await read(contentPath, 200, { key })).json();
  expect(posts).toHaveLength(1);
  const [post] = posts;
  expect(post.id).toBe(id);
  expect(post.title).toBe(fixture.title);
  expect(post.slug).toBe(fixture.slug);
  expect(post.visibility).toBe("public");
  expect(post.url).toBe(origin + permalink);
  expect(post.html).toBe(fixture.html);
  expect(post).not.toHaveProperty("lexical");
  expect(post).not.toHaveProperty("mobiledoc");
  expect(publishedAt).toMatch(/Z$/);
  expect(post.published_at).toMatch(/\+00:00$/);
  expect(Date.parse(post.published_at)).toBe(Date.parse(publishedAt));

  // Reproduce the upstream regression where a fields projection lost the ID for URL lookup.
  const fields = "title,url";
  const summary = await (await read(contentPath, 200, { key, fields })).json();
  expect(summary.posts).toHaveLength(1);
  const sample = { ...summary.posts[0] };
  if (import.meta.env.MODE === "changed") sample.url = origin + "/404/";
  expect(sample, `GET ${contentPath}?fields=${fields} · Content API permalink`).toStrictEqual({
    slug: fixture.slug,
    title: fixture.title,
    url: origin + permalink,
  });
}

test("Staff publish a private draft for an anonymous reader and a Content API client", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const staff = await viewer(browser);
    const reader = await viewer(browser);
    const id = await createDraft(staff, origin);
    // Creation may fire on the first keystroke. Wait for the complete draft before testing denials.
    const paragraph = [
      { type: "paragraph", children: [{ type: "extended-text", text: fixture.body }] },
    ];
    await expect
      .poll(() => staffRead(staff.request, id, null), { interval: 500, timeout: 15_000 })
      .toMatchObject(paragraph);
    await singlePostFixture(staff.request);
    const key = await checkDraft(id);
    const publishedAt = await publish(staff, id);
    expect(await staffRead(staff.request, id, publishedAt)).toMatchObject(paragraph);
    await readArticle(reader, origin);
    await contentRead(key, id, publishedAt);
    await clientRead(key, id);
    await comparePages(reader);
    await checkPagination(staff.request);
  } finally {
    await browser.close();
  }
});
