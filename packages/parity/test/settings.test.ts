import { randomUUID } from "node:crypto";
import {
  chromium,
  type APIResponse,
  type Browser,
  type Locator,
  type Page,
  type Response,
} from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { singlePostFixture } from "../publication";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const admin = "/ghost/api/admin/";
const settingsPath = admin + "settings/";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };

interface NavigationLink {
  label: string;
  url: string;
}

const original = {
  title: fixture.site,
  description: "Field notes from the harbor.",
  navigation: [
    { label: "Home", url: "/" },
    { label: "About", url: "/about/" },
  ],
  secondary_navigation: [
    { label: "History", url: "/history/" },
    { label: "Archive", url: "/archive/" },
  ],
};
const updated = {
  title: "Harbor & Ferry Journal",
  description: "Routes, schedules and stories from the waterfront.",
  navigation: [
    { label: "Timetable", url: "/timetable/" },
    { label: "Harbor", url: "/harbor/" },
  ],
  secondary_navigation: [
    { label: "Contact", url: "/contact/" },
    { label: "Crew", url: "/crew/" },
  ],
};

async function openPage(browser: Browser, origin: string, staff = false) {
  const page = await browser.newPage({
    baseURL: origin,
    viewport: desktop,
    serviceWorkers: "block",
    extraHTTPHeaders: staff ? { Origin: origin } : undefined,
  });
  page.setDefaultTimeout(10_000);
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    // Ghost's lazy settings module waits for this stylesheet to load.
    if (url.origin === "https://fonts.bunny.net" && url.pathname === "/css") {
      return route.fulfill({ contentType: "text/css", body: "" });
    }
    return route.abort();
  });
  return page;
}

async function seed(page: Page) {
  const password = randomUUID();
  const { email, name, site } = fixture;
  const setup = await page.request.post(admin + "authentication/setup/", {
    data: { setup: [{ email, name, password, blogTitle: site }] },
  });
  expect(setup.status(), "Set up temporary publication").toBe(201);
  const session = await page.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(session.status(), "Sign in as fixture owner").toBe(201);
  await singlePostFixture(page.request, new URL(setup.url()).origin);
  const seeded = await page.request.put(settingsPath, {
    data: {
      settings: [
        { key: "description", value: original.description },
        { key: "navigation", value: JSON.stringify(original.navigation) },
        { key: "secondary_navigation", value: JSON.stringify(original.secondary_navigation) },
      ],
    },
  });
  expect(seeded.status(), "Seed both navigation lists and original description").toBe(200);
}

async function save(page: Page, section: Locator): Promise<Response> {
  const [result] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === settingsPath && response.request().method() === "PUT",
    ),
    section.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  expect(result.status(), "Save settings from Admin").toBe(200);
  return result;
}

async function values(response: Response | APIResponse) {
  const { settings } = (await response.json()) as { settings: { key: string; value: string }[] };
  const byKey = new Map(settings.map(({ key, value }) => [key, value]));
  const links = (key: string): NavigationLink[] => JSON.parse(byKey.get(key) ?? "null");
  return {
    title: byKey.get("title"),
    description: byKey.get("description"),
    navigation: links("navigation"),
    secondary_navigation: links("secondary_navigation"),
  };
}

async function capture(page: Page, name: string, fullPage = false) {
  if (import.meta.env.MODE === "changed") return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/settings/${worker ? "worker" : "ghost"}-${name}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

async function showNavigation(page: Page) {
  const navigation = page.getByTestId("navigation");
  await navigation.getByRole("button", { name: "Customize", exact: true }).click();
  const dialog = page.getByTestId("navigation-modal");
  await dialog.waitFor({ state: "visible" });
  return dialog;
}

async function navigationPanel(dialog: Locator, tab: "Primary" | "Secondary") {
  await dialog.getByRole("tab", { name: tab, exact: true }).click();
  return dialog.getByRole("tabpanel");
}

async function editLinks(page: Page, panel: Locator, [first, second]: NavigationLink[]) {
  const rows = panel.getByTestId("navigation-item-editor");
  await rows.nth(1).getByRole("button", { name: "Delete navigation item" }).click();
  await rows.first().getByLabel("Label", { exact: true }).fill(second.label);
  await rows.first().getByLabel("URL", { exact: true }).fill(second.url);

  const blank = panel.getByTestId("new-navigation-item");
  await blank.getByLabel("Label", { exact: true }).fill(first.label);
  await blank.getByLabel("URL", { exact: true }).fill(first.url);
  await blank.getByLabel("URL", { exact: true }).press("Tab");
  await blank.getByRole("button", { name: "Add navigation item" }).click();
  expect(await rows.getByLabel("Label", { exact: true }).evaluateAll(inputValues)).toEqual([
    second.label,
    first.label,
  ]);

  await panel.getByRole("button", { name: "Reorder " + first.label, exact: true }).focus();
  await page.keyboard.press("Space");
  await page.getByText(`Picked up ${first.label}, position 2 of 2.`, { exact: true }).waitFor();
  // The keyboard sensor needs the layout for the lifted row and its drop targets.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.keyboard.press("ArrowUp");
  await page.getByText(`${first.label} moved to position 1 of 2.`, { exact: true }).waitFor();
  await page.keyboard.press("Space");
  await expect
    .poll(() => rows.getByLabel("Label", { exact: true }).evaluateAll(inputValues))
    .toEqual([first.label, second.label]);
}

function inputValues(elements: Element[]) {
  return elements.map((element) => (element as HTMLInputElement).value);
}

async function checkReopenedLinks(panel: Locator, expected: NavigationLink[], origin: string) {
  const rows = panel.getByTestId("navigation-item-editor");
  expect(await rows.getByLabel("Label", { exact: true }).evaluateAll(inputValues)).toEqual(
    expected.map(({ label }) => label),
  );
  // The link labels can appear before the URL fields finish populating.
  await expect
    .poll(() => rows.getByLabel("URL", { exact: true }).evaluateAll(inputValues))
    .toEqual(expected.map(({ url }) => origin + url));
}

async function checkSourceLinks(nav: Locator, expected: NavigationLink[], origin: string) {
  const links = nav.getByRole("link");
  await links.first().waitFor({ state: "visible" });
  expect(
    await links.evaluateAll((elements) =>
      elements.map((element) => ({
        label: element.textContent?.trim(),
        url: (element as HTMLAnchorElement).href,
      })),
    ),
    "Ordered Source links",
  ).toEqual(expected.map(({ label, url }) => ({ label, url: origin + url })));
}

async function checkSource(page: Page, expected: typeof updated, origin: string, narrow = false) {
  const response = await page.goto("/");
  expect(response?.status(), "GET Source homepage").toBe(200);
  expect(await page.title()).toBe(expected.title);
  expect(await page.locator('meta[name="description"]').getAttribute("content")).toBe(
    expected.description,
  );
  expect(await page.locator(".gh-navigation-logo").innerText()).toBe(expected.title);
  expect(await page.locator(".gh-header-title").innerText()).toBe(expected.description);
  expect(await page.locator(".gh-footer-logo").innerText()).toBe(expected.title);
  const primary = page.locator(".gh-navigation-menu");
  if (narrow) {
    expect(await primary.isVisible(), "Mobile navigation starts closed").toBe(false);
    await page.locator(".gh-burger").click();
  }
  await checkSourceLinks(primary, expected.navigation, origin);
  if (narrow) {
    await capture(page, "source-menu");
    await page.locator(".gh-burger").click();
  }
  await checkSourceLinks(page.locator(".gh-footer-menu"), expected.secondary_navigation, origin);
}

// Regression checks for the Worker editor and local Portal.
async function checkWorkerMenu(staff: Page, reader: Page, dialog: Locator, origin: string) {
  const panel = await navigationPanel(dialog, "Primary");
  const inputs = panel.getByTestId("navigation-item-editor").getByLabel("URL", { exact: true });
  for (const [index, path] of ["/https://", "/https://other.test"].entries()) {
    const input = inputs.nth(index);
    await input.fill(path);
    await input.press("Tab");
    expect(await input.inputValue()).toBe(origin + path);
  }
  const blank = panel.getByTestId("new-navigation-item");
  await blank.getByLabel("Label", { exact: true }).fill("Join for free");
  const url = blank.getByLabel("URL", { exact: true });
  await url.fill("Free signup");
  await panel.getByRole("option").filter({ hasText: "Free signup" }).waitFor();
  await url.press("ArrowDown");
  await url.press("Enter");
  const result = await values(await save(staff, dialog));
  expect(result.navigation.map((link) => link.url)).toEqual([
    "/https://",
    "/https://other.test",
    "#/portal/signup/free",
  ]);
  await dialog.waitFor({ state: "hidden" });
  await reader.goto("/");
  await reader.locator(".gh-burger").click();
  await reader.getByRole("link", { name: "Join for free" }).click();
  await reader
    .getByRole("dialog", { name: updated.title, exact: true })
    .getByRole("button", { name: "Sign up", exact: true })
    .waitFor();

  // A session lost in another tab must not discard the pending edit.
  const reopened = await showNavigation(staff);
  const primary = await navigationPanel(reopened, "Primary");
  expect(await primary.getByLabel("URL", { exact: true }).first().inputValue()).toBe(
    origin + "/https://",
  );
  const label = primary.getByLabel("Label", { exact: true }).first();
  await label.fill("Pending change");
  expect((await staff.request.delete(admin + "session/")).status()).toBe(204);
  await staff.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  const [refused] = await Promise.all([
    staff.waitForResponse(
      (r) => new URL(r.url()).pathname === settingsPath && r.request().method() === "PUT",
    ),
    reopened.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  expect(refused.status()).toBe(403);
  await reopened.getByRole("alert").filter({ hasText: "Authorization failed" }).waitFor();
  expect(await label.inputValue()).toBe("Pending change");
}

test("Save publication details and reorder both navigation menus from Admin through Source", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2379);
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    const { origin } = target;
    browser = await chromium.launch({ channel: "chrome" });
    const staff = await openPage(browser, origin, true);
    const reader = await openPage(browser, origin);
    await seed(staff);
    await checkSource(reader, original, origin);

    await staff.goto("/ghost/#/settings/general");
    const details = staff.getByTestId("title-and-description");
    const edit = details.getByRole("button", { name: "Edit", exact: true });
    const title = details.getByLabel("Site title", { exact: true });
    const description = details.getByLabel("Site description", { exact: true });
    await edit.click();
    await title.fill(updated.title);
    await description.fill(updated.description);
    const saved = await save(staff, details);
    expect(await values(saved)).toMatchObject({
      title: updated.title,
      description: updated.description,
    });
    await edit.waitFor({ state: "visible" });

    let dialog = await showNavigation(staff);
    await editLinks(staff, await navigationPanel(dialog, "Primary"), updated.navigation);
    await editLinks(
      staff,
      await navigationPanel(dialog, "Secondary"),
      updated.secondary_navigation,
    );
    const navigationSave = await save(staff, dialog);
    expect(await values(navigationSave)).toMatchObject({
      navigation: updated.navigation,
      secondary_navigation: updated.secondary_navigation,
    });
    await dialog.waitFor({ state: "hidden" });

    const fresh = await staff.request.get(settingsPath);
    expect(fresh.status(), "Read persisted Admin settings").toBe(200);
    const stored = await values(fresh);
    if (import.meta.env.MODE === "changed") {
      stored.secondary_navigation = [...stored.secondary_navigation].reverse();
    }
    expect(stored, "Persisted details and ordered navigation").toEqual(updated);

    await staff.reload();
    await details.getByText(updated.title, { exact: true }).waitFor({ state: "visible" });
    await details.getByText(updated.description, { exact: true }).waitFor({ state: "visible" });
    await edit.click();
    expect(await title.inputValue()).toBe(updated.title);
    expect(await description.inputValue()).toBe(updated.description);
    await capture(staff, "admin-publication");
    await details.getByRole("button", { name: "Cancel", exact: true }).click();
    dialog = await showNavigation(staff);
    await checkReopenedLinks(await navigationPanel(dialog, "Primary"), updated.navigation, origin);
    await capture(staff, "admin-navigation-primary");
    await checkReopenedLinks(
      await navigationPanel(dialog, "Secondary"),
      updated.secondary_navigation,
      origin,
    );
    await capture(staff, "admin-navigation-secondary");

    await checkSource(reader, updated, origin);
    await capture(reader, "source", true);
    await reader.setViewportSize(mobile);
    await checkSource(reader, updated, origin, true);
    await capture(reader, "source", true);
    if (worker) await checkWorkerMenu(staff, reader, dialog, origin);
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
