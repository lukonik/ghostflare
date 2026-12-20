import { chromium, type Browser, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { createDraft, publish, readArticle } from "../browser";
import { fixture } from "../fixture";
import { publication } from "../target";
import { unpublish } from "../withdrawal";

const worker = process.env.PARITY_WORKER === "1";
const adminPosts = "/ghost/api/admin/posts/";
const permalink = `/${fixture.slug}/`;
const contentPosts = "/ghost/api/content/posts/";
const controlTitle = "Tide chart";

async function viewer(browser: Browser, origin: string) {
  const page = await browser.newPage({
    baseURL: origin,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(12_000);
  await page
    .context()
    .route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
  return page;
}

async function readPost(page: Page, id: string) {
  const response = await page.request.get(`${adminPosts}${id}/?formats=lexical,html`);
  expect(response.status(), "Read the saved post in the Admin API").toBe(200);
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  return posts[0];
}

async function publishControl(page: Page) {
  const created = await page.request.post(adminPosts, {
    data: { posts: [{ title: controlTitle, status: "draft" }] },
  });
  expect(created.status(), "Create the unaffected control post").toBe(201);
  const [draft] = (await created.json()).posts;
  const published = await page.request.put(`${adminPosts}${draft.id}/`, {
    data: { posts: [{ status: "published", updated_at: draft.updated_at }] },
  });
  expect(published.status(), "Publish the unaffected control post").toBe(200);
}

// Raw anonymous requests omit both cookies and conditional headers. Keep the
// publication-specific API key and raw documents out of assertion output.
function anonymousRead(origin: string, path: string, key?: string) {
  const url = new URL(path, origin);
  if (key) url.searchParams.set("key", key);
  return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
}

async function publicReads(
  origin: string,
  key: string,
  phase: "published" | "warm" | "withdrawn",
  id: string,
) {
  const withdrawn = phase === "withdrawn";
  const surfaces = [
    ["listing", "/", 200],
    ["permalink", permalink, withdrawn ? 404 : 200],
    ["Content API browse", contentPosts, 200],
    ["Content API slug", `${contentPosts}slug${permalink}`, withdrawn ? 404 : 200],
  ] as const;
  for (const [surface, path, status] of surfaces) {
    const api = path.startsWith(contentPosts);
    const response = await anonymousRead(origin, path, api ? key : undefined);
    expect(response.status, `${surface} HTTP status after ${phase}`).toBe(status);
    expect(response.headers.get("content-type"), `${surface} Content-Type`).toMatch(
      api ? /^application\/json\b/ : /^text\/html\b/,
    );
    if (worker && phase === "warm") {
      expect(response.headers.get("x-ghostflare-cache"), `${surface} shared cache status`).toBe(
        "HIT",
      );
    }

    const body = await response.text();
    // Prove the comparison detects content left in a successful listing after withdrawal.
    const exposed =
      withdrawn && surface === "listing" && import.meta.env.MODE === "changed"
        ? body + fixture.title
        : body;
    expect(
      exposed.includes(fixture.title),
      `${surface} contains the article title after ${phase}`,
    ).toBe(!withdrawn);
    if (withdrawn) {
      expect(body.includes(fixture.body), `${surface} exposes the withdrawn article body`).toBe(
        false,
      );
    }

    if (path === "/") {
      expect(body.includes(controlTitle), "The public listing retains the control post").toBe(true);
      expect(body.includes(permalink), "The public listing links to the article").toBe(!withdrawn);
    } else if (!withdrawn && !api) {
      expect(body.includes(fixture.html), "The raw article includes the rendered paragraph").toBe(
        true,
      );
    }

    if (api) {
      const data = JSON.parse(body);
      if (status === 404) {
        expect(data.errors[0].type).toBe("NotFoundError");
      } else {
        const posts: { id: string; slug: string; title: string }[] = data.posts;
        if (path === contentPosts)
          expect(posts.some(({ title }) => title === controlTitle)).toBe(true);
        const found = posts.filter((post) => post.id === id || post.slug === fixture.slug);
        expect(found).toHaveLength(withdrawn ? 0 : 1);
        if (!withdrawn) {
          expect(found[0]).toMatchObject({
            id,
            slug: fixture.slug,
            title: fixture.title,
            html: fixture.html,
            url: origin + permalink,
          });
        }
      }
    }
  }
}

test("Withdraw a warm public post and keep editing it as a private draft", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2377);
  try {
    if ("start" in target) target.start?.();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const { origin } = target;
      const staff = await viewer(browser, origin);
      const reader = await viewer(browser, origin);
      const id = await createDraft(staff, origin);
      await expect
        .poll(async () => (await readPost(staff, id)).html, { timeout: 15_000 })
        .toBe(fixture.html);
      await publishControl(staff);
      const publishedAt = await publish(staff, id);
      const published = await readPost(staff, id);
      expect(published.published_at).toBe(publishedAt);

      const home = await anonymousRead(origin, "/");
      expect(home.status).toBe(200);
      const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a public Content API key on the homepage");
      await publicReads(origin, key, "published", id);
      await publicReads(origin, key, "warm", id);
      await readArticle(reader, origin);

      await unpublish(staff, id, publishedAt, published.updated_at);
      await publicReads(origin, key, "withdrawn", id);
      expect((await reader.reload())?.status(), "Reader reloads the withdrawn permalink").toBe(404);
      expect(await reader.getByRole("heading", { name: fixture.title, exact: true }).count()).toBe(
        0,
      );
      expect((await reader.goto("/"))?.status(), "Reader revisits the listing").toBe(200);
      await reader.getByRole("heading", { name: controlTitle, exact: true }).waitFor();
      expect(await reader.getByRole("heading", { name: fixture.title, exact: true }).count()).toBe(
        0,
      );

      await staff.goto("/ghost/#/posts/");
      await staff
        .getByTestId("post-list-item-link")
        .filter({ hasText: fixture.title })
        .first()
        .click();
      await staff.waitForURL((url) => url.hash.replace(/\/$/, "") === `#/editor/post/${id}`);
      await staff.reload();
      await staff.getByTestId("editor-status").filter({ hasText: "Draft" }).waitFor();
      await staff.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
      const title = staff.getByTestId("editor-title-input");
      expect(await title.inputValue()).toBe(fixture.title);
      const draft = await readPost(staff, id);
      expect(draft).toMatchObject({
        id,
        status: "draft",
        html: fixture.html,
        published_at: publishedAt,
      });
      expect(JSON.parse(draft.lexical)).toEqual(JSON.parse(published.lexical));

      // Import a plain Lexical text node that Koenig normalizes on opening.
      const imported = JSON.parse(draft.lexical);
      expect(imported.root.children[0].children[0].type).toBe("extended-text");
      imported.root.children[0].children[0].type = "text";
      const updated = await staff.request.put(`${adminPosts}${id}/`, {
        data: { posts: [{ lexical: JSON.stringify(imported), updated_at: draft.updated_at }] },
      });
      expect(updated.status()).toBe(200);
      const before = await readPost(staff, id);
      expect(JSON.parse(before.lexical)).toEqual(imported);
      await staff.reload();
      const body = staff.getByTestId("editor-body");
      await body.getByText(fixture.body, { exact: true }).waitFor();
      const waitForSave = () =>
        staff.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === `${adminPosts}${id}/` &&
            res.request().method() === "PUT",
        );
      const revised = fixture.title + " revised";
      await title.fill(revised);
      const [rename] = await Promise.all([waitForSave(), title.press("ControlOrMeta+s")]);
      expect(rename.status()).toBe(200);
      await expect
        .poll(async () => (await readPost(staff, id)).title, { timeout: 10_000 })
        .toBe(revised);
      const saved = await readPost(staff, id);
      // A title save persists Koenig's extended-text representation on Ghost.
      // Check the entire original document so no other field can change.
      expect(JSON.parse(saved.lexical)).toEqual(JSON.parse(draft.lexical));
      expect(saved).toMatchObject({
        id,
        title: revised,
        status: "draft",
        html: fixture.html,
        published_at: publishedAt,
      });
      await staff.reload();
      await title.waitFor();
      expect(await title.inputValue()).toBe(revised);
      await body.getByText(fixture.body, { exact: true }).click();
      await staff.keyboard.press("End");
      await staff.keyboard.type(" New crossing.");
      const [edit] = await Promise.all([waitForSave(), staff.keyboard.press("ControlOrMeta+s")]);
      expect(edit.status()).toBe(200);
      expect(await readPost(staff, id)).toMatchObject({
        title: revised,
        html: fixture.html.replace("</p>", " New crossing.</p>"),
        status: "draft",
      });
      await publicReads(origin, key, "withdrawn", id);
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});
