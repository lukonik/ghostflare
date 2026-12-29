import { randomUUID } from "node:crypto";
import type { ElementHandle, Page } from "playwright";
import { expect, test } from "vitest";
import { setupDiscussion } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { securePublication } from "../secure-publication";

const separateTab = worker && import.meta.env.MODE !== "site-history";
const changedTabs = import.meta.env.MODE === "changed-tabs";
const changedHistory = import.meta.env.MODE === "changed-history";
const preview = 'iframe[title="Site preview"]';
const viewSite = (page: Page) => page.getByRole("link", { name: "View site", exact: true });
const postRow = (page: Page) =>
  page.getByTestId("post-list-item-link").getByText(fixture.title, { exact: true });

async function checkHome(owner: Page, origin: string, opened: Page[]) {
  if (worker) {
    await expect.poll(() => opened.length).toBe(1);
    const viewport = owner.viewportSize();
    if (!viewport) throw new Error("Missing controlled Admin viewport");
    // The new tab inherits the context default, not the original tab's resized viewport.
    await opened[0].setViewportSize(viewport);
    await opened[0].waitForURL(origin + "/");
    await opened[0].getByText(fixture.title, { exact: true }).first().waitFor();
    console.log("Public headline in new tab", opened[0].url(), fixture.title);
    return;
  }
  // Ghost view-site.acceptance.test.tsx checks the real homepage with the toolbar suppressed.
  await owner.frameLocator(preview).getByText(fixture.title, { exact: true }).first().waitFor();
  const url = new URL(
    await owner
      .locator(preview)
      .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.location.href),
  );
  expect(url.origin + url.pathname).toBe(origin + "/");
  expect(url.searchParams.get("admin")).toBe("1");
  expect(url.searchParams.get("admin_toolbar")).toBe("0");
  expect(url.searchParams.get("v")).toMatch(/^\d+$/);
  console.log("Public headline in Site preview", url.href, fixture.title);
}

async function observe(page: Page, scene: string, toggle: ElementHandle | null) {
  const tabs = page.context().pages();
  const state = await page.evaluate(() => {
    const focus = document.activeElement;
    return {
      route: location.hash,
      focus: [focus?.tagName, focus?.getAttribute("aria-label"), focus?.getAttribute("href")],
      scroll: [scrollX, scrollY],
      regions: Array.from(document.querySelectorAll("*"))
        .filter(
          (node) =>
            node.clientHeight &&
            node.scrollHeight > node.clientHeight &&
            /auto|scroll/.test(getComputedStyle(node).overflowY),
        )
        .map((node) => ({
          tag: node.tagName,
          slot: node.getAttribute("data-slot"),
          top: node.scrollTop,
          range: node.scrollHeight - node.clientHeight,
        })),
      current: Array.from(document.querySelectorAll('a[aria-current="page"]'), (a) =>
        a.textContent?.trim(),
      ),
    };
  });
  const visible = await viewSite(page).isVisible();
  const result = {
    ...state,
    tabs: tabs.map((tab) => tab.url()),
    sizes: tabs.map((tab) => tab.viewportSize()),
    visible,
    drawer: (await toggle?.getAttribute("aria-expanded")) === "true",
    frame: await page.locator(preview).isVisible(),
    posts: await postRow(page).isVisible(),
  };
  console.log(scene, JSON.stringify(result));
  for (const tab of tabs) expect(tab.viewportSize()).toEqual(page.viewportSize());
  if (!changedTabs && !changedHistory) {
    for (const tab of tabs) {
      await tab.screenshot({
        path: `test-results/admin-site-history/${worker ? "worker" : "ghost"}-${page.viewportSize()?.width}-${scene}${tab === page ? "" : "-new"}.png`,
        animations: "disabled",
      });
    }
  }
  return result;
}

type Scene = Awaited<ReturnType<typeof observe>>;

function checkScene(scene: Scene, origin: string, route: string, drawer: boolean, popup: boolean) {
  const urls = [origin + "/ghost/" + route];
  if (popup) urls.push(origin + "/");
  expect.soft(scene.tabs, route + " open tabs").toEqual(urls);
  expect.soft(scene.route, route + " active Admin route").toBe(route);
  expect.soft(scene.drawer, route + " phone drawer").toBe(drawer);
  expect.soft(scene.frame, route + " preview").toBe(route === "#/site");
  expect.soft(scene.posts, route + " rendered Posts").toBe(route === "#/posts");
  expect.soft(scene.scroll, route + " viewport scroll").toEqual([0, 0]);
  expect
    .soft(
      scene.regions.filter((region) => region.top !== 0),
      route + " scrolled regions",
    )
    .toEqual([]);
}

test.each([
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
])("Owner View site, Back and Forward at $width", async (viewport) => {
  await using site = await securePublication(28613);
  const owner = await site.viewer();
  await owner.setViewportSize(viewport);
  const password = randomUUID();
  const setup = await owner.request.post(admin + "authentication/setup/", {
    data: {
      setup: [{ email: fixture.email, name: fixture.name, password, blogTitle: fixture.site }],
    },
  });
  expect(setup.status()).toBe(201);
  await setupDiscussion(owner, site.origin, password);
  const phone = viewport.width === 390;
  const posts = postRow(owner);
  const trigger = owner.getByRole("button", { name: "Toggle Sidebar", exact: true });
  const view = viewSite(owner);
  await owner.goto("/ghost/#/tags");
  await owner.locator('a[href="#/tags/new"]:visible').first().waitFor();
  await owner.goto("/ghost/#/posts");
  await posts.waitFor();
  if (phone) await view.waitFor({ state: "hidden" });
  const toggle = phone ? await trigger.elementHandle() : null;
  const initial = await observe(owner, "posts", toggle);
  checkScene(initial, site.origin, "#/posts", false, false);
  expect(initial.visible).toBe(!phone);
  if (phone) await trigger.click();
  await view.waitFor();
  const ready = await observe(owner, "available", toggle);
  checkScene(ready, site.origin, "#/posts", phone, false);
  expect(ready.visible).toBe(true);
  const opened: Page[] = [];
  owner.context().on("page", (tab) => opened.push(tab));
  try {
    await view.click();
    await checkHome(owner, site.origin, opened);
    if (phone && !worker) await view.waitFor({ state: "hidden" });
    const action = await observe(owner, "view", toggle);
    await owner.goBack();
    if (worker) await owner.locator('a[href="#/tags/new"]:visible').first().waitFor();
    else await posts.waitFor();
    if (phone) await view.waitFor({ state: "hidden" });
    const back = await observe(owner, "back", toggle);
    await owner.goForward();
    if (worker) await posts.waitFor();
    await checkHome(owner, site.origin, opened);
    if (phone) await view.waitFor({ state: "hidden" });
    const forward = await observe(owner, "forward", toggle);
    const destination = separateTab ? "#/posts" : "#/site";
    const earlier = separateTab ? "#/tags" : "#/posts";
    checkScene(action, site.origin, destination, phone && separateTab, separateTab);
    checkScene(back, site.origin, earlier, false, separateTab);
    checkScene(forward, site.origin, destination, false, separateTab);
    const siteLink = ["A", null, separateTab ? site.origin + "/" : "#/site"];
    const restored = phone
      ? separateTab
        ? ["BUTTON", "Toggle Sidebar", null]
        : ["BODY", null, null]
      : siteLink;
    expect
      .soft(action.focus, "View site focus")
      .toEqual(phone && !separateTab ? ["BODY", null, null] : siteLink);
    expect.soft(back.focus, "Back focus").toEqual(restored);
    expect.soft(forward.focus, "Forward focus").toEqual(restored);
    expect
      .soft(changedTabs ? action.tabs.length + 1 : action.tabs.length, "View site tab count")
      .toBe(separateTab ? 2 : 1);
    expect.soft(changedHistory ? "#/other" : back.route, "Back destination").toBe(earlier);
  } finally {
    for (const tab of opened) await tab.close();
  }
});
