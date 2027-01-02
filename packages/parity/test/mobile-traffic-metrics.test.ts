import type { Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, type MemberFixture, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const mode = import.meta.env.MODE;
const visitors = "Unique visitors";
const views = "Total views";
const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 900 };

async function prepare({ page, password, origin, openViewer }: MemberFixture) {
  const login = await page.request.post(admin + "session/", {
    data: { username: fixture.email, password },
  });
  expect(login.status()).toBe(201);
  await page.route("https://fonts.bunny.net/css?**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.clock.setFixedTime(new Date("2026-11-18T18:00:00Z"));
  await singlePostFixture(page.request, origin);
  const post = await page.request.post(admin + "posts/", {
    data: {
      posts: [
        {
          title: "Ferry timetable",
          slug: "ferry-timetable",
          lexical: content(fixture.body).lexical,
          status: "published",
          published_at: "2026-09-30T12:00:00Z",
        },
      ],
    },
  });
  expect(post.status()).toBe(201);
  const path = new URL((await post.json()).posts[0].url).pathname;
  // Keep the publication replay's 3/7 control, with a 1/3 point on November 16.
  for (const [day, paths] of [
    ["11-16", [path, path, "/"]],
    ["11-15", [path, "/"]],
    ["11-06", [path, "/"]],
    ["10-01", ["/"]],
  ] as const) {
    const reader = await openViewer({
      timezoneId: "UTC",
      userAgent: `Mozilla/5.0 Chrome/144.0.0.0 Safari/537.36 ParityVisit-${day}`,
    });
    await reader.addInitScript("window.__GHOST_SYNTHETIC_MONITORING__ = true");
    await reader.clock.setFixedTime(new Date(`2026-${day}T12:00:00Z`));
    for (const url of paths) {
      const event = reader.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/v0/events" &&
          response.request().method() === "POST",
      );
      const [loaded, recorded] = await Promise.all([reader.goto(url), event]);
      expect(loaded?.status()).toBe(200);
      expect(recorded.status()).toBe(202);
    }
  }
}

async function focused(item: Locator) {
  await expect.poll(() => item.evaluate((node) => node === document.activeElement)).toBe(true);
}

async function capture(page: Page, scene: string) {
  await page.screenshot({
    animations: "disabled",
    path: `${process.env.PARITY_CAPTURE ?? "test-results/mobile-traffic-metrics"}/${worker ? "worker" : "ghost"}-${scene}.png`,
  });
}

async function checkMetric(
  page: Page,
  scene: string,
  name: string,
  dropdown: boolean,
  series = name,
) {
  const graph = page.getByTestId("web-graph");
  const selected = dropdown
    ? graph.getByRole("button", { name: new RegExp(name) })
    : graph.getByRole("tab", { name: new RegExp(name), selected: true });
  await selected.waitFor();
  if (!scene.startsWith("resize-") && (scene !== "initial" || !dropdown)) await focused(selected);
  expect(await page.getByRole("menu").count()).toBe(0);
  if (dropdown) expect(await selected.getAttribute("aria-expanded")).toBe("false");
  const period = page
    .getByRole("button", { name: /^Date range/ })
    .or(page.getByRole("combobox", { name: "Date range" }));
  await period.waitFor();
  expect((await period.getAttribute("aria-label")) + " " + (await period.textContent())).toContain(
    "Last 30 days",
  );
  const total = name === visitors ? "3" : "7";
  await expect.poll(async () => (await selected.innerText()).match(/\b\d+\b/)?.[0]).toBe(total);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);

  // Hover the 28th of 30 daily buckets, reading only the displayed tooltip.
  const plot = worker
    ? graph.getByRole("figure").locator("svg").locator("..")
    : graph.locator(".recharts-surface").first();
  await plot.scrollIntoViewIfNeeded();
  const bounds = await plot.boundingBox();
  assert(bounds);
  await page.mouse.move(bounds.x + (bounds.width * 27) / 29, bounds.y + bounds.height / 2);
  const tooltip = worker
    ? graph.locator("figure span").filter({ hasText: /16 Nov ·/ })
    : graph.locator(".recharts-tooltip-wrapper");
  await tooltip.waitFor({ state: "visible" });
  await expect.poll(() => tooltip.innerText()).toMatch(/16 Nov/);
  const point = (await tooltip.innerText()).trim().match(/\d+$/)?.[0];
  const size = page.viewportSize()?.width === 390 ? "phone" : "desktop";
  expect
    .soft(
      mode === "changed-chart" && scene === "views" ? "9" : point,
      size + " " + scene + " visible Nov 16 value",
    )
    .toBe(series === visitors ? "1" : "3");
  await capture(page, size + "-" + scene);
  await page.mouse.move(0, 0);
}

async function tabs(page: Page) {
  const graph = page.getByTestId("web-graph");
  const first = graph.getByRole("tab", { name: /Unique visitors/ });
  const second = graph.getByRole("tab", { name: /Total views/ });
  await first.focus();
  await focused(first);
  await checkMetric(page, "initial", visitors, false);
  await first.press("ArrowRight");
  await focused(second);
  // The pinned tabs update their own selection on arrows, while Web KPIs
  // changes its series on click. Observe the two states independently.
  const immediate = worker && mode !== "strict";
  await checkMetric(page, "arrow", views, false, immediate ? views : visitors);
  await second.press("Enter");
  await checkMetric(page, "views", views, false);
  await second.press("ArrowLeft");
  await focused(first);
  await first.press("Enter");
  await checkMetric(page, "returned", visitors, false);
}

async function selector(page: Page) {
  const trigger = page.getByTestId("web-graph").locator('button[aria-haspopup="menu"]:visible');
  const open = async (name: string) => {
    await trigger.focus();
    await focused(trigger);
    await page.keyboard.press("Enter");
    await page.getByRole("menu").waitFor();
    await page.keyboard.press(name === views ? "End" : "Home");
    await focused(page.getByRole("menuitem", { name, exact: true }));
    expect(await trigger.getAttribute("aria-expanded")).toBe("true");
  };
  await checkMetric(page, "initial", visitors, true);
  await open(views);
  const menu = page.getByRole("menu");
  expect(await menu.getByRole("menuitem").allTextContents()).toEqual([visitors, views]);
  const button = await trigger.boundingBox();
  assert(button);
  const popup = await menu.boundingBox();
  assert(popup);
  expect(Math.abs(button.x + button.width - popup.x - popup.width)).toBeLessThan(12);
  expect(Math.abs(popup.y - button.y - button.height)).toBeLessThan(12);
  await capture(page, "phone-menu");
  await page.keyboard.press("Escape");
  await checkMetric(page, "cancelled", visitors, true);
  await open(views);
  await page.keyboard.press("Enter");
  await checkMetric(page, "views", views, true);
  await resize(page);
  await open(visitors);
  await page.keyboard.press("Enter");
  await checkMetric(page, "returned", visitors, true);
}

async function resize(page: Page) {
  const graph = page.getByTestId("web-graph");
  for (const width of [639, 640, desktop.width, phone.width]) {
    const compact = width < 640;
    await page.setViewportSize({
      width,
      height: width === desktop.width ? desktop.height : phone.height,
    });
    await expect
      .poll(async () => ({
        buttons: await graph.getByRole("button").count(),
        tabs: await graph.getByRole("tab").count(),
      }))
      .toEqual(compact ? { buttons: 1, tabs: 0 } : { buttons: 0, tabs: 2 });
    // Ghost's tablist retains its own initial selection when the phone menu
    // changes the series. Keep the Worker label in sync with the displayed series.
    const selected = compact || worker ? views : visitors;
    await checkMetric(page, "resize-" + width, selected, compact, views);
    if (!compact && mode === "strict") {
      const tab = graph.getByRole("tab", { selected: true });
      expect.soft(await tab.innerText(), "Selected tab at " + width).toContain(visitors);
    }
  }
}

test("switches Web traffic metrics by keyboard on phone and desktop", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, analyticsOrigin } = publication;
      assert(analyticsOrigin);
      await prepare(publication);
      page.setDefaultTimeout(5000);
      const graph = page.getByTestId("web-graph");
      for (const viewport of [phone, desktop]) {
        await page.setViewportSize(viewport);
        await page.goto("/ghost/#/analytics/web");
        await graph
          .getByText(visitors, { exact: true })
          .filter({ visible: true })
          .first()
          .waitFor();
        const controls = {
          buttons: await graph.getByRole("button").count(),
          tabs: await graph.getByRole("tab").count(),
        };
        if (viewport === phone) {
          const observed =
            mode === "changed" ? { ...controls, buttons: 1 - controls.buttons } : controls;
          expect.soft(observed, "phone metric controls").toEqual({ buttons: 1, tabs: 0 });
          await selector(page);
        } else {
          expect(controls).toEqual({ buttons: 0, tabs: 2 });
          await tabs(page);
        }
      }
      const response = await fetch(analyticsOrigin + "/fixture");
      expect(response.status).toBe(200);
      const { reads } = await response.json();
      expect(reads).toContainEqual(
        expect.objectContaining({
          pipe: "api_kpis",
          status: 200,
          params: expect.objectContaining({
            date_from: "2026-10-20",
            date_to: "2026-11-18",
            timezone: "UTC",
          }),
        }),
      );
    },
    { port: 28360, analytics: true },
  );
});
