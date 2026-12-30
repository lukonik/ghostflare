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
const stem = "Lantern Quay";
const published = stem + " Guide";
const draft = stem + " Draft";
const post = "Ferry Dispatch";
const path = "/pier-guide/";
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
  for (const [resource, title, slug, status] of [
    ["pages", published, "pier-guide", "published"],
    ["pages", draft, "pier-draft", "draft"],
    ["posts", post, "dispatch", "published"],
  ] as const) {
    const response = await owner.request.post(admin + resource + "/", {
      data: { [resource]: [{ title, slug, status, ...content(title + " body") }] },
    });
    expect(response.status(), title).toBe(201);
    expect((await response.json())[resource][0]).toMatchObject({ title, slug, status });
  }
  await resetMenu(owner);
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
) {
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
  if (label === "Manual guide" && import.meta.env.MODE === "changed-destination")
    copy.at(-1)!.url = "/pier-draft/";
  expect
    .soft(copy, label + " persisted primary destination")
    .toEqual([...initial, { label, url: path }]);
  await guest.goto("/");
  const link = guest.locator(".gh-navigation-menu").getByRole("link", { name: label, exact: true });
  await link.waitFor();
  expect(await link.evaluate((el) => (el as HTMLAnchorElement).href)).toBe(
    new URL(path, guest.url()).href,
  );
  await link.click();
  expect(guest.url()).toBe(new URL(path, owner.url()).href);
  await guest.getByRole("heading", { name: published, exact: true }).waitFor();
}

test("Owner finds only the published page and links it in primary Source navigation", async () => {
  const site = worker ? await workerPublication() : disposableGhost(28439);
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
    for (const [url, status] of [
      [path, 200],
      ["/pier-draft/", 404],
      ["/dispatch/", 200],
    ] as const) {
      const response = await guest.request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(status);
      const html = await response.text();
      expect(html.includes(draft + " body")).toBe(false);
      if (status === 200)
        expect(html.includes((url === path ? published : post) + " body")).toBe(true);
    }
    expect(await navigation(owner)).toEqual(initial);
    const form = await editor(owner);
    await form.label.fill("Visit the pier");
    const list = owner.getByRole("listbox", { name: "URL suggestions" });
    const options = list.getByRole("option");
    const source = admin + (worker ? "" : "search-index/");
    const pages = (url: URL) => url.origin === origin && url.pathname === source + "pages/";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await owner.route(pages, async (route) => {
      await gate;
      await route.continue();
    });
    try {
      // Both titles contain "er". A late page must not replace a highlighted post.
      const [, posts] = await Promise.all([
        owner.waitForRequest(origin + source + "pages/**"),
        owner.waitForResponse(origin + source + "posts/**"),
        form.url.fill("er"),
      ]);
      expect(posts.status()).toBe(200);
      await posts.finished();
      await form.url.press("ArrowDown");
      expect(await options.filter({ hasText: post }).count(), "Posts wait for Pages").toBe(0);
    } finally {
      release();
    }
    await options.filter({ hasText: post }).waitFor();
    await options.filter({ hasText: published }).waitFor();
    await owner.unroute(pages);
    expect(await form.url.getAttribute("aria-activedescendant")).toBeNull();
    await form.url.fill(post);
    await options.filter({ hasText: published }).waitFor({ state: "hidden" });
    await options.filter({ hasText: post }).waitFor();
    const pageOption = list.getByRole("group", { name: "Pages" }).getByRole("option");
    await form.url.clear();
    await options.filter({ hasText: "Homepage" }).waitFor();
    await pageOption.filter({ hasText: published }).waitFor();
    expect(
      await list
        .getByRole("group")
        .evaluateAll((groups) => groups.map((group) => group.getAttribute("aria-label"))),
    ).toEqual(["Links", "Pages", "Posts"]);
    await form.url.fill("PIER-GUI");
    await options.filter({ hasText: post }).waitFor({ state: "hidden" });
    await pageOption.filter({ hasText: published }).waitFor();
    expect(await options.count()).toBe(1);
    await form.url.fill(post);
    await options.filter({ hasText: post }).waitFor();
    await form.url.fill(stem);
    await pageOption.filter({ hasText: published }).waitFor();
    expect(await form.url.inputValue()).toBe(stem);
    const rows = await options.evaluateAll((nodes) =>
      nodes.map((node) => Array.from(node.children, (child) => child.textContent)),
    );
    if (!import.meta.env.MODE.startsWith("changed")) {
      await form.dialog.screenshot({
        path: "test-results/navigation-page/" + (worker ? "worker" : "ghost") + ".png",
        animations: "disabled",
      });
    }
    const available = rows.some(([title]) => title === published);
    const observed = import.meta.env.MODE === "changed-availability" ? !available : available;
    expect.soft(observed, "Published page suggestion available").toBe(true);
    expect.soft(rows.flat(), "Draft page excluded").not.toContain(draft);

    expect(rows, "Page label and relative URL").toEqual([[published, path]]);
    await form.url.press("ArrowDown");
    const optionId = await options.first().getAttribute("id");
    expect(optionId).toBeTruthy();
    expect(await form.url.getAttribute("aria-activedescendant")).toBe(optionId);
    await form.url.press("Enter");
    expect(await form.url.inputValue()).toBe(origin + path);
    await save(owner, guest, form, "Visit the pier");

    await owner.goto("about:blank");
    await resetMenu(owner);
    expect(await navigation(owner)).toEqual(initial);
    const manual = await editor(owner);
    await manual.label.fill("Manual guide");
    await manual.url.fill(path);
    await manual.url.press("Tab");
    await save(owner, guest, manual, "Manual guide");

    // Each search index may fail independently. Reopen with a fresh modal cache.
    for (const missing of ["pages", "posts"]) {
      await owner.goto("about:blank");
      const pattern = (url: URL) =>
        url.origin === origin && url.pathname === source + missing + "/";
      let failures = 0;
      await owner.route(pattern, (route) => {
        failures++;
        return route.fulfill({ status: 500, body: "" });
      });
      const isolated = await editor(owner);
      await isolated.url.focus();
      const remaining = missing === "pages" ? post : published;
      await options.filter({ hasText: remaining }).waitFor();
      expect(failures).toBeGreaterThan(0);
      await options.filter({ hasText: "Homepage" }).waitFor();
      expect(
        await options.filter({ hasText: missing === "pages" ? published : post }).count(),
      ).toBe(0);
      await owner.unroute(pattern);
    }
    expect(await navigation(owner)).toEqual([...initial, { label: "Manual guide", url: path }]);
  } finally {
    try {
      await browser?.close();
    } finally {
      await site.stop();
    }
  }
});
