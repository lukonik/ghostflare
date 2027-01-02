import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const worker = process.env.PARITY_WORKER === "1";
const admin = "/ghost/api/admin/";
const settings = admin + "settings/";
const target = { title: "Amber Lantern", slug: "quayside-beacon" };
const control = { title: "River Compass", slug: "harbour-needle" };
const draft = { title: "Amber Lantern Draft", slug: "quayside-beacon-draft" };
const browse = admin + "posts/?filter=status:published&limit=100";
const initial = [{ label: "Home", url: "/" }];

async function seed(owner: Page) {
  const password = randomUUID();
  const { name, email, site: blogTitle } = fixture;
  const setup = await owner.request.post(admin + "authentication/setup/", {
    data: { setup: [{ name, email, password, blogTitle }] },
  });
  expect(setup.status()).toBe(201);
  const session = await owner.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(session.status()).toBe(201);
  // Create oldest first and give every published post its own past day.
  const fillers = Array.from({ length: 99 }, (_, index) => ({
    title: "Buoy " + index,
    slug: "buoy-" + index,
  }));
  for (const [index, post] of [target, ...fillers, control, draft].entries()) {
    const { title, slug } = post;
    const status = post === draft ? "draft" : "published";
    const published_at = new Date(Date.UTC(2020, 0, 1 + index)).toISOString();
    const response = await owner.request.post(admin + "posts/", {
      data: {
        posts: [
          {
            title,
            slug,
            status,
            lexical: content(title + " body").lexical,
            ...(status === "published" ? { published_at } : {}),
          },
        ],
      },
    });
    expect(response.status(), title).toBe(201);
    const [saved] = (await response.json()).posts;
    expect(saved).toMatchObject({ title, slug, status });
    if (status === "published")
      expect(Date.parse(saved.published_at)).toBe(Date.parse(published_at));
  }
  await resetMenu(owner);
}

async function listing(owner: Page, page: number) {
  const response = await owner.request.get(browse + "&page=" + page);
  expect(response.status()).toBe(200);
  const { posts, meta } = await response.json();
  expect(meta.pagination).toMatchObject({ page, limit: 100 });
  return posts.map((post: { title: string }) => post.title) as string[];
}

async function resetMenu(owner: Page) {
  const result = await owner.request.put(settings, {
    data: { settings: [{ key: "navigation", value: JSON.stringify(initial) }] },
  });
  expect(result.status()).toBe(200);
}

async function navigation(owner: Page) {
  const response = await owner.request.get(settings);
  expect(response.status()).toBe(200);
  const { settings: rows } = await response.json();
  return JSON.parse(rows.find((row: { key: string }) => row.key === "navigation").value) as {
    label: string;
    url: string;
  }[];
}

async function editor(owner: Page) {
  await owner.goto("/ghost/#/settings/general");
  await owner
    .getByTestId("navigation")
    .getByRole("button", { name: "Customize", exact: true })
    .click();
  const dialog = owner.getByTestId("navigation-modal");
  await dialog.getByRole("tab", { name: "Primary", exact: true }).click();
  const row = dialog.getByRole("tabpanel").getByTestId("new-navigation-item");
  return {
    dialog,
    label: row.getByLabel("Label", { exact: true }),
    url: row.getByLabel("URL", { exact: true }),
  };
}

async function save(
  owner: Page,
  guest: Page,
  form: Awaited<ReturnType<typeof editor>>,
  label: string,
  post: typeof target,
) {
  const path = "/" + post.slug + "/";
  const [saved] = await Promise.all([
    owner.waitForResponse(
      (r) => new URL(r.url()).pathname === settings && r.request().method() === "PUT",
    ),
    form.dialog.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  expect(saved.status()).toBe(200);
  await form.dialog.waitFor({ state: "hidden" });
  const stored = await navigation(owner);
  const copy = structuredClone(stored);
  if (label === "Manual" && import.meta.env.MODE === "changed-destination")
    copy.at(-1)!.url = "/quayside-beacon-draft/";
  expect
    .soft(copy, label + " persisted primary destination")
    .toEqual([...initial, { label, url: path }]);
  expect((await guest.goto("/"))?.status()).toBe(200);
  const link = guest.locator(".gh-navigation-menu").getByRole("link", { name: label, exact: true });
  await link.waitFor();
  expect(await link.evaluate((el) => (el as HTMLAnchorElement).href)).toBe(
    new URL(path, guest.url()).href,
  );
  const [response] = await Promise.all([
    guest.waitForResponse((r) => r.request().isNavigationRequest()),
    link.click(),
  ]);
  expect(response.status()).toBe(200);
  expect(guest.url()).toBe(new URL(path, owner.url()).href);
  await guest.getByRole("heading", { name: post.title, exact: true }).waitFor();
}

test("Owner links posts on either side of the first hundred in primary navigation", async () => {
  const site = worker ? await workerPublication() : disposableGhost(28468);
  let browser: Browser | undefined;
  try {
    if ("start" in site) site.start();
    const { origin } = site;
    browser = await chromium.launch({ channel: "chrome" });
    const open = async (staff: boolean) => {
      const page = await browser!.newPage({
        baseURL: origin,
        viewport: { width: 1280, height: 800 },
        serviceWorkers: "block",
        extraHTTPHeaders: staff ? { Origin: origin } : undefined,
      });
      page.setDefaultTimeout(10000);
      await page.context().route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.origin === "https://fonts.bunny.net" && url.pathname === "/css")
          return route.fulfill({ contentType: "text/css", body: "" });
        return route.abort();
      });
      return page;
    };
    const owner = await open(true);
    const guest = await open(false);
    await seed(owner);
    // Prove the boundary via the published listing even on Ghost, where navigation uses a different source.
    const first = await listing(owner, 1);
    expect(first).toHaveLength(100);
    expect(first).toContain(control.title);
    expect(first).not.toContain(target.title);
    expect(first).not.toContain(draft.title);
    const second = await listing(owner, 2);
    expect(second).toContain(target.title);
    expect(second).not.toContain(control.title);
    expect(second).not.toContain(draft.title);
    expect((await guest.request.get("/" + draft.slug + "/", { maxRedirects: 0 })).status()).toBe(
      404,
    );

    for (const [post, label] of [
      [control, "Compass"],
      [target, "Lantern"],
    ] as const) {
      await owner.goto("about:blank");
      await resetMenu(owner);
      expect(await navigation(owner)).toEqual(initial);
      const form = await editor(owner);
      await form.label.fill(label);
      const list = owner.getByRole("listbox", { name: "URL suggestions" });
      const options = list.getByRole("option");
      const source = admin + (worker ? "" : "search-index/") + "posts/";
      const [response] = await Promise.all([
        owner.waitForResponse((r) => {
          const url = new URL(r.url());
          return (
            url.origin === origin &&
            url.pathname === source &&
            (!worker || url.searchParams.get("limit") === "100")
          );
        }),
        form.url.fill(control.title),
      ]);
      expect(response.status()).toBe(200);
      const { posts } = await response.json();
      const titles = posts.map((item: { title: string }) => item.title);
      if (worker) {
        expect(new URL(response.url()).searchParams.get("filter")).toBe("status:published");
        expect(titles).toEqual(first);
      } else
        expect(titles).toEqual(expect.arrayContaining([target.title, draft.title, control.title]));
      await options.filter({ hasText: control.title }).waitFor();
      const path = "/" + post.slug + "/";
      // The Worker receives the absolute post URL from browse. Its existing
      // renderer keeps the origin in the row, even though saving strips it.
      const reference = [[post.title, path]];
      const measured = worker ? (post === control ? [[post.title, origin + path]] : []) : reference;
      for (const query of [post.slug.toUpperCase(), post.title]) {
        if (post === target) {
          // Every negative probe starts with a rendered match from this same request.
          await form.url.fill(control.title);
          await options.filter({ hasText: control.title }).waitFor();
        }
        await form.url.fill(query);
        if (post === target)
          await options.filter({ hasText: control.title }).waitFor({ state: "hidden" });

        await expect
          .poll(() =>
            options.evaluateAll((nodes) =>
              nodes.map((node) => Array.from(node.children, (child) => child.textContent)),
            ),
          )
          .toEqual(measured);
        if (post === control && import.meta.env.MODE === "strict") {
          const displayed = await options.first().locator("span").allTextContents();
          expect.soft(displayed, "Inside hundred suggestion " + query).toEqual(reference[0]);
        }
        expect(await form.url.inputValue()).toBe(query);
        if (!import.meta.env.MODE.startsWith("changed")) {
          await form.dialog.screenshot({
            path:
              "test-results/navigation-post-limit/" +
              (worker ? "worker" : "ghost") +
              "-" +
              label +
              "-" +
              (query === post.title ? "title" : "path") +
              ".png",
            animations: "disabled",
          });
        }
      }
      const available = (await options.count()) === 1;
      if (post === target) {
        const observed = import.meta.env.MODE === "changed-availability" ? !available : available;
        expect
          .soft(observed, "Outside hundred suggestion")
          .toBe(import.meta.env.MODE === "strict" || !worker);
      }
      if (available) {
        expect(await list.getByRole("group", { name: "Posts" }).getByRole("option").count()).toBe(
          1,
        );
        await form.url.press("ArrowDown");
        const optionId = await options.first().getAttribute("id");
        expect(optionId).toBeTruthy();
        expect(await form.url.getAttribute("aria-activedescendant")).toBe(optionId);
        await form.url.press("Enter");
        expect(await form.url.inputValue()).toBe(origin + path);
        await save(owner, guest, form, label, post);
      } else {
        await form.url.fill(control.slug);
        await options.filter({ hasText: control.title }).waitFor();
        await owner.goto("about:blank");
        expect(await navigation(owner)).toEqual(initial);
      }
    }
    await owner.goto("about:blank");
    await resetMenu(owner);
    expect(await navigation(owner)).toEqual(initial);
    const manual = await editor(owner);
    await manual.label.fill("Manual");
    await manual.url.fill("/" + target.slug + "/");
    await manual.url.press("Tab");
    await save(owner, guest, manual, "Manual", target);
  } finally {
    try {
      await browser?.close();
    } finally {
      await site.stop();
    }
  }
});
