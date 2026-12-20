import { chromium, type APIRequestContext, type Browser } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createDraft, publish, readArticle } from "../browser";
import { fixture } from "../fixture";
import { publication } from "../target";

const target = publication(process.env.PARITY_TARGET);
const { origin } = target;
const permalink = `/${fixture.slug}/`;
const contentPath = `/ghost/api/content/posts/slug${permalink}`;

beforeAll(() => target.start?.());
afterAll(() => target.stop?.());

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
    const key = await checkDraft(id);
    const publishedAt = await publish(staff, id);
    expect(await staffRead(staff.request, id, publishedAt)).toMatchObject(paragraph);
    await readArticle(reader, origin);
    await contentRead(key, id, publishedAt);
  } finally {
    await browser.close();
  }
});
