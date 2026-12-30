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
const privateDraft = {
  title: "Unannounced crossing",
  slug: "unannounced-crossing",
  body: "Keep the overnight berth off the timetable.",
};
const otherOwner = {
  blogTitle: "Breakwater dispatch",
  name: "Test Publisher",
  email: "publisher@example.test",
};
const otherDraft = {
  title: "Breakwater inspection",
  slug: "breakwater-inspection",
  body: "Inspect the south breakwater at dawn.",
};
const image = {
  name: "Installation ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};
const otherImage = {
  name: "Installation breakwater.png",
  mimeType: "image/png",
  // A 1×1 blue PNG small enough to retain its original bytes after processing.
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQKN0KAAIDAUviM2sYAAAAAElFTkSuQmCC",
    "base64",
  ),
};

type Installation = { origin: string; restart: () => void | Promise<void> };
type Publication = "First" | "Second";
type Draft = typeof privateDraft;
type SavedDraft = { post: AdminPost; draft: Draft };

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

async function setupOwner(staff: Page, owner: typeof otherOwner) {
  const password = randomUUID();
  const setup = await adminClientCall("Set up the owner", () =>
    staff.request.post(admin + "authentication/setup/", {
      data: { setup: [{ ...owner, password }] },
      maxRedirects: 0,
    }),
  );
  expect(setup.status(), "Set up the owner").toBe(201);
  const session = await adminClientCall("Sign in the owner", () =>
    staff.request.post(admin + "session/", {
      data: { username: owner.email, password },
      maxRedirects: 0,
    }),
  );
  expect(session.status(), "Sign in the owner").toBe(201);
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

function draftInput({ title, slug, body }: Draft) {
  return { title, slug, status: "draft", html: `<p>${body}</p>` };
}

async function saveDraft(staff: Page, draft: Draft) {
  const input = draftInput(draft);
  const saved = await checkedAdminJson<{ posts: AdminPost[] }>("Save draft", 201, () =>
    staff.request.post(posts + "?source=html&formats=html", {
      data: { posts: [input] },
      maxRedirects: 0,
    }),
  );
  expect(saved.posts).toHaveLength(1);
  expect(saved.posts[0]).toMatchObject(input);
  expect(saved.posts[0].id).toMatch(/^[A-Za-z0-9_-]+$/);
  return saved.posts[0].id;
}

function readAdminPost(staff: Page, id: string) {
  return staff.request.get(`${posts}${id}/?formats=html`, { maxRedirects: 0 });
}

async function readSavedDraft(
  staff: Page,
  publication: Publication,
  id: string,
  draft: Draft,
): Promise<SavedDraft> {
  const saved = await checkedAdminJson<{ posts: AdminPost[] }>(
    `${publication} owner reads their own draft`,
    200,
    () => readAdminPost(staff, id),
  );
  expect(saved.posts).toHaveLength(1);
  expect(saved.posts[0]).toMatchObject({ id, ...draftInput(draft) });
  return { post: saved.posts[0], draft };
}

async function checkDraftIsolation(
  staff: Page,
  publication: Publication,
  ownId: string,
  { post, draft }: SavedDraft,
) {
  const foreign = publication === "First" ? "second" : "first";
  const absent = await checkedAdminJson<{ errors: { type: string }[] }>(
    `${publication} owner reads ${foreign} draft ID`,
    404,
    () => readAdminPost(staff, post.id),
  );
  expect(absent.errors[0].type).toBe("NotFoundError");
  checkNoDraft(JSON.stringify(absent), draft);

  const listing = await checkedAdminJson<{ posts: AdminPost[] }>(
    `${publication} owner browses drafts`,
    200,
    () =>
      staff.request.get(posts + "?filter=status:draft&formats=html&limit=all", { maxRedirects: 0 }),
  );
  expect(
    listing.posts.some(({ id }) => id === ownId),
    `${publication} listing includes its own draft`,
  ).toBe(true);
  const changedMode = publication === "First" ? "changed-reverse" : "changed";
  const observed = import.meta.env.MODE === changedMode ? [...listing.posts, post] : listing.posts;
  const raw = JSON.stringify(observed);
  expect(raw.includes(post.id), `${publication} listing exposes the ${foreign} draft`).toBe(false);
  expect(raw.includes(draft.slug)).toBe(false);
  checkNoDraft(raw, draft);
}

function checkNoDraft(raw: string, draft: Draft) {
  for (const value of [draft.title, draft.body]) {
    expect(raw.includes(value), "Response exposes the private draft").toBe(false);
  }
}

function publicRead(origin: string, path: string, key?: string) {
  const url = new URL(path, origin);
  if (key) url.searchParams.set("key", key);
  return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
}

async function checkPublic(
  origin: string,
  title: string,
  otherTitle: string,
  publishedId?: string,
) {
  const home = await publicRead(origin, "/");
  expect(home.status, "Publication homepage").toBe(200);
  const html = await home.text();
  expect(html.includes(title), "Homepage contains its publication title").toBe(true);
  expect(html.includes(otherTitle), "Homepage exposes the other publication title").toBe(false);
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
  for (const draft of [privateDraft, otherDraft]) {
    checkNoDraft(html, draft);
    for (const response of [
      await publicRead(origin, content + draft.slug + "/", key),
      await publicRead(origin, `/${draft.slug}/`),
    ]) {
      expect(response.status, "Public read of the unpublished draft").toBe(404);
      checkNoDraft(await response.text(), draft);
    }
  }
}

async function uploadMedia(owner: Page, origin: string, file: typeof image) {
  const { images } = await checkedAdminJson<{ images: { url: string }[] }>(
    `Upload ${file.name}`,
    201,
    () => owner.request.post(admin + "images/upload/", { multipart: { file }, maxRedirects: 0 }),
  );
  expect(images).toHaveLength(1);
  const uploaded = new URL(images[0].url);
  expect(uploaded.origin).toBe(origin);
  expect(uploaded.pathname).toMatch(/^\/content\/images\//);
  return uploaded.pathname;
}

async function checkMedia(origin: string, otherOrigin: string, path: string, file: typeof image) {
  const original = await publicRead(origin, path);
  expect(original.status, `Publication serves ${file.name}`).toBe(200);
  expect(original.headers.get("content-type")).toMatch(/^image\/png\b/);
  expect(Buffer.from(await original.arrayBuffer()).equals(file.buffer), file.name).toBe(true);
  const absent = await publicRead(otherOrigin, path);
  expect(absent.status, `Other publication does not serve ${file.name}`).toBe(404);
  expect(Buffer.from(await absent.arrayBuffer()).equals(file.buffer), file.name).toBe(false);
}

test("Install independently, publish through Admin, and isolate drafts, settings and uploads", async () => {
  assert(
    process.env.PARITY_TARGET === undefined,
    "Installation parity provisions both targets itself",
  );
  await withInstallation(2590, async (primary) => {
    await withInstallation(2591, async (secondary) => {
      const { origin: first } = primary;
      const { origin: second } = secondary;
      expect(second).not.toBe(first);
      const browser = await chromium.launch({ channel: "chrome" });
      try {
        const owner = await viewer(browser, first);
        const other = await viewer(browser, second);
        const reader = await viewer(browser, first);
        const publishedId = await createDraft(owner, first);
        const privateId = await saveDraft(owner, privateDraft);
        await setupOwner(other, otherOwner);
        const otherId = await saveDraft(other, otherDraft);
        await publish(owner, publishedId);
        const uploaded = await uploadMedia(owner, first, image);
        const otherUploaded = await uploadMedia(other, second, otherImage);
        expect(otherUploaded, "Uploads use distinct paths").not.toBe(uploaded);
        await primary.restart();
        await secondary.restart();
        await checkSetup(first, true);
        await checkSetup(second, true);
        await readArticle(reader, first);
        expect(
          (await publicRead(second, `/${fixture.slug}/`)).status,
          "Second public permalink",
        ).toBe(404);
        await checkOwner(owner, fixture.name, fixture.email, fixture.site);
        await checkOwner(other, otherOwner.name, otherOwner.email, otherOwner.blogTitle);
        const saved = await readSavedDraft(owner, "First", privateId, privateDraft);
        const otherSaved = await readSavedDraft(other, "Second", otherId, otherDraft);
        await checkDraftIsolation(other, "Second", otherId, saved);
        await checkDraftIsolation(owner, "First", privateId, otherSaved);
        await checkPublic(first, fixture.site, otherOwner.blogTitle, publishedId);
        await checkPublic(second, otherOwner.blogTitle, fixture.site);
        await checkMedia(first, second, uploaded, image);
        await checkMedia(second, first, otherUploaded, otherImage);
      } finally {
        await browser.close();
      }
    });
  });
}, 180_000);

async function checkSharedPath(
  site: Publication,
  origin: string,
  path: string,
  own: Buffer,
  peer: Buffer,
) {
  const response = await publicRead(origin, path);
  expect(response.status, `${site} publication serves the shared path`).toBe(200);
  expect(response.headers.get("content-type")).toMatch(/^image\/png\b/);
  const bytes = Buffer.from(await response.arrayBuffer());
  const changedMode = site === "First" ? "changed-media-first" : "changed-media-second";
  const observed = import.meta.env.MODE === changedMode ? Buffer.from(peer) : bytes;
  expect(observed.equals(own), `${site} publication serves its own PNG bytes`).toBe(true);
  expect(observed.equals(peer), `${site} publication exposes peer PNG bytes`).toBe(false);
}

for (const starts of ["Second", "First"] as const) {
  test(`Isolate same-name uploads when the ${starts} publication uploads first`, async () => {
    assert(process.env.PARITY_TARGET === undefined, "Use disposable installations");
    await withInstallation(28300, async (primary) => {
      await withInstallation(28301, async (secondary) => {
        const { origin: first } = primary;
        const { origin: second } = secondary;
        expect(second).not.toBe(first);
        const browser = await chromium.launch({ channel: "chrome" });
        try {
          const owner = await viewer(browser, first);
          const other = await viewer(browser, second);
          await setupOwner(owner, {
            name: fixture.name,
            email: fixture.email,
            blogTitle: fixture.site,
          });
          await setupOwner(other, otherOwner);
          const name = "collision.png";
          const uploadFirst = () => uploadMedia(owner, first, { ...image, name });
          const uploadSecond = () => uploadMedia(other, second, { ...otherImage, name });
          const month = new Date().toISOString().slice(0, 7);
          const path = starts === "Second" ? await uploadSecond() : await uploadFirst();
          const nextPath = starts === "Second" ? await uploadFirst() : await uploadSecond();
          expect(
            new Date().toISOString().slice(0, 7),
            "UTC month changed, rerun on fresh sites",
          ).toBe(month);
          expect(nextPath, "Independent uploads share the same pathname").toBe(path);
          const checkBoth = async () => {
            await checkSharedPath("First", first, path, image.buffer, otherImage.buffer);
            await checkSharedPath("Second", second, path, otherImage.buffer, image.buffer);
          };
          await checkBoth();
          await primary.restart();
          await secondary.restart();
          await checkOwner(owner, fixture.name, fixture.email, fixture.site);
          await checkOwner(other, otherOwner.name, otherOwner.email, otherOwner.blogTitle);
          await checkBoth();
        } finally {
          await browser.close();
        }
      });
    });
  }, 180_000);
}
