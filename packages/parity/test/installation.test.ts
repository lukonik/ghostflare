import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { createDraft, publish, readArticle } from "../browser";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

const admin = "/ghost/api/admin/";
const posts = admin + "posts/";
const content = "/ghost/api/content/posts/slug/";
const privateBody = "Keep the overnight berth off the timetable.";
const privateDraft = {
  title: "Unannounced crossing",
  slug: "unannounced-crossing",
  status: "draft",
  html: `<p>${privateBody}</p>`,
};
const otherOwner = {
  blogTitle: "Breakwater dispatch",
  name: "Test Publisher",
  email: "publisher@example.test",
};
const otherDraft = {
  title: "Breakwater inspection",
  slug: "breakwater-inspection",
  status: "draft",
  html: "<p>Inspect the south breakwater at dawn.</p>",
};
const image = {
  name: "Installation ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};

type Installation = { origin: string; restart: () => void | Promise<void> };

async function withInstallation(port: number, run: (target: Installation) => Promise<void>) {
  const target =
    process.env.PARITY_WORKER === "1"
      ? await (await import("../installation-target")).installedWorker()
      : disposableGhost(port);
  try {
    assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(target.origin), "Use a disposable loopback origin");
    if ("start" in target) target.start();
    await checkSetup(target.origin, false);
    await run(target);
  } finally {
    await target.stop();
  }
}

async function checkSetup(origin: string, configured: boolean) {
  const response = await publicRead(origin, admin + "authentication/setup/");
  expect(response.status, "Read publication setup status").toBe(200);
  expect((await response.json()).setup[0].status).toBe(configured);
}

async function viewer(browser: Browser, origin: string) {
  // Each new page has its own context and cookie jar. Loopback cookies can span ports.
  const page = await browser.newPage({
    baseURL: origin,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 800 },
    extraHTTPHeaders: { Origin: origin },
  });
  page.setDefaultTimeout(12_000);
  await page
    .context()
    .route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
  return page;
}

async function setupOther(staff: Page) {
  const password = randomUUID();
  const setup = await adminClientCall("Set up the second owner", () =>
    staff.request.post(admin + "authentication/setup/", {
      data: { setup: [{ ...otherOwner, password }] },
      maxRedirects: 0,
    }),
  );
  expect(setup.status(), "Set up the second owner").toBe(201);
  const session = await adminClientCall("Sign in the second owner", () =>
    staff.request.post(admin + "session/", {
      data: { username: otherOwner.email, password },
      maxRedirects: 0,
    }),
  );
  expect(session.status(), "Sign in the second owner").toBe(201);
}

async function checkOwner(staff: Page, name: string, email: string, title: string) {
  const { users } = await checkedAdminJson<{ users: { name: string; email: string }[] }>(
    "Read the signed-in owner",
    200,
    () => staff.request.get(admin + "users/me/", { maxRedirects: 0 }),
  );
  expect(users.map((user) => ({ name: user.name, email: user.email }))).toEqual([{ name, email }]);
  const { settings } = await checkedAdminJson<{ settings: { key: string; value: string }[] }>(
    "Read the owner's publication settings",
    200,
    () => staff.request.get(admin + "settings/?group=site", { maxRedirects: 0 }),
  );
  expect(settings.find(({ key }) => key === "title")?.value).toBe(title);
}

async function saveDraft(staff: Page, draft: typeof privateDraft) {
  const saved = await checkedAdminJson<{ posts: AdminPost[] }>("Save draft", 201, () =>
    staff.request.post(posts + "?source=html&formats=html", {
      data: { posts: [draft] },
      maxRedirects: 0,
    }),
  );
  expect(saved.posts).toHaveLength(1);
  expect(saved.posts[0]).toMatchObject(draft);
  expect(saved.posts[0].id).toMatch(/^[A-Za-z0-9_-]+$/);
  return saved.posts[0].id;
}

function readAdminPost(staff: Page, id: string) {
  return staff.request.get(`${posts}${id}/?formats=html`, { maxRedirects: 0 });
}

async function checkDraftIsolation(owner: Page, other: Page, privateId: string, otherId: string) {
  const saved = await checkedAdminJson<{ posts: AdminPost[] }>(
    "First owner reads the saved draft",
    200,
    () => readAdminPost(owner, privateId),
  );
  expect(saved.posts).toHaveLength(1);
  expect(saved.posts[0]).toMatchObject({ id: privateId, ...privateDraft });
  const own = await checkedAdminJson<{ posts: AdminPost[] }>(
    "Second owner reads their own draft",
    200,
    () => readAdminPost(other, otherId),
  );
  expect(own.posts).toHaveLength(1);
  expect(own.posts[0]).toMatchObject({ id: otherId, ...otherDraft });
  const absent = await checkedAdminJson<{ errors: { type: string }[] }>(
    "Second owner reads first draft ID",
    404,
    () => readAdminPost(other, privateId),
  );
  expect(absent.errors[0].type).toBe("NotFoundError");
  checkNoDraft(JSON.stringify(absent));

  const listing = await checkedAdminJson<{ posts: AdminPost[] }>(
    "Second owner browses drafts",
    200,
    () =>
      other.request.get(posts + "?filter=status:draft&formats=html&limit=all", { maxRedirects: 0 }),
  );
  expect(
    listing.posts.some(({ id }) => id === otherId),
    "Second listing includes its own draft",
  ).toBe(true);
  const observed =
    import.meta.env.MODE === "changed" ? [...listing.posts, saved.posts[0]] : listing.posts;
  const raw = JSON.stringify(observed);
  expect(raw.includes(privateId), "Second listing exposes the first draft").toBe(false);
  expect(raw.includes(privateDraft.slug)).toBe(false);
  checkNoDraft(raw);
}

function checkNoDraft(raw: string) {
  for (const value of [privateDraft.title, privateBody]) {
    expect(raw.includes(value), "Response exposes the private draft").toBe(false);
  }
}

function publicRead(origin: string, path: string, key?: string) {
  const url = new URL(path, origin);
  if (key) url.searchParams.set("key", key);
  return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
}

async function checkPublic(origin: string, title: string, publishedId?: string) {
  const home = await publicRead(origin, "/");
  expect(home.status, "Publication homepage").toBe(200);
  const html = await home.text();
  expect(html.includes(title), "Homepage contains its publication title").toBe(true);
  checkNoDraft(html);
  const key = html.match(/data-key="([a-f0-9]+)"/)?.[1];
  assert(key, "Expected the publication's public Content API key");
  const published = await publicRead(origin, content + fixture.slug + "/", key);
  expect(published.status, "Content API reads the first published post").toBe(
    publishedId ? 200 : 404,
  );
  if (publishedId) {
    expect((await published.json()).posts[0]).toMatchObject({
      id: publishedId,
      title: fixture.title,
      html: fixture.html,
    });
  }
  for (const response of [
    await publicRead(origin, content + privateDraft.slug + "/", key),
    await publicRead(origin, `/${privateDraft.slug}/`),
  ]) {
    expect(response.status, "Public read of the unpublished draft").toBe(404);
    checkNoDraft(await response.text());
  }
}

async function uploadMedia(owner: Page, origin: string) {
  const { images } = await checkedAdminJson<{ images: { url: string }[] }>(
    "Upload to first publication",
    201,
    () =>
      owner.request.post(admin + "images/upload/", { multipart: { file: image }, maxRedirects: 0 }),
  );
  expect(images).toHaveLength(1);
  const uploaded = new URL(images[0].url);
  expect(uploaded.origin).toBe(origin);
  expect(uploaded.pathname).toMatch(/^\/content\/images\//);
  return uploaded.pathname;
}

async function checkMedia(first: string, second: string, path: string) {
  const original = await publicRead(first, path);
  expect(original.status, "First publication serves its uploaded image").toBe(200);
  expect(original.headers.get("content-type")).toMatch(/^image\/png\b/);
  expect(Buffer.from(await original.arrayBuffer()).equals(image.buffer)).toBe(true);
  const absent = await publicRead(second, path);
  expect(absent.status, "Second publication does not serve the first upload").toBe(404);
  expect(Buffer.from(await absent.arrayBuffer()).equals(image.buffer)).toBe(false);
}

test("Install independently, publish through Admin, and isolate drafts, settings and uploads", async () => {
  assert(
    process.env.PARITY_TARGET === undefined,
    "Installation parity provisions both targets itself",
  );
  await withInstallation(2590, async (primary) => {
    await withInstallation(2591, async ({ origin: second }) => {
      const { origin: first } = primary;
      expect(second).not.toBe(first);
      const browser = await chromium.launch({ channel: "chrome" });
      try {
        const owner = await viewer(browser, first);
        const other = await viewer(browser, second);
        const reader = await viewer(browser, first);
        const publishedId = await createDraft(owner, first);
        const privateId = await saveDraft(owner, privateDraft);
        await setupOther(other);
        const otherId = await saveDraft(other, otherDraft);
        await publish(owner, publishedId);
        const uploaded = await uploadMedia(owner, first);
        await primary.restart();
        await checkSetup(first, true);
        await checkSetup(second, true);
        await readArticle(reader, first);
        expect(
          (await publicRead(second, `/${fixture.slug}/`)).status,
          "Second public permalink",
        ).toBe(404);
        await checkOwner(owner, fixture.name, fixture.email, fixture.site);
        await checkOwner(other, otherOwner.name, otherOwner.email, otherOwner.blogTitle);
        await checkDraftIsolation(owner, other, privateId, otherId);
        await checkPublic(first, fixture.site, publishedId);
        await checkPublic(second, otherOwner.blogTitle);
        await checkMedia(first, second, uploaded);
      } finally {
        await browser.close();
      }
    });
  });
}, 180_000);
