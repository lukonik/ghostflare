import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { worker } from "./member-helpers";

const cover = "https://static.ghost.org/v5.0.0/images/publication-cover.jpg";

export async function routeAssets(page: Page, portalBundle?: string) {
  await page.route(cover, (route) =>
    route.fulfill({
      contentType: "image/png",
      body: readFileSync(new URL("./ferry.png", import.meta.url)),
    }),
  );
  if (!worker) {
    await page.route("https://cdn.jsdelivr.net/ghost/portal@~2.72/umd/portal.min.js", (route) =>
      route.fulfill({
        path:
          portalBundle ?? fileURLToPath(import.meta.resolve("@tryghost/portal/umd/portal.min.js")),
        contentType: "application/javascript",
        headers: { "access-control-allow-origin": "*" },
      }),
    );
  }
}

export function portalRoot(page: Page): Locator {
  return worker
    ? page.getByRole("dialog")
    : page.frameLocator('iframe[title="portal-popup"]').locator("body");
}

export async function helpSupportFits(support: Locator) {
  // The desktop popup moves by 30px during entrance. Wait only for Portal's
  // own entrance, without scrolling the link or polling for a favorable box.
  expect(await support.count(), "One help support link").toBe(1);
  const visible = await support.evaluate(async (link) => {
    const popup = link.closest(".gh-portal-popup-container");
    for (const animation of popup?.getAnimations() ?? []) {
      if (
        animation instanceof CSSAnimation &&
        ["popup", "popup-mobile"].includes(animation.animationName)
      ) {
        if (
          !Number.isFinite(animation.effect?.getComputedTiming().endTime) ||
          animation.playState === "paused"
        ) {
          throw new Error("Expected a finite, running help entrance");
        }
        await animation.finished;
      }
    }
    return link.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  });
  if (!visible) throw new Error("Hidden help support link");
  // Playwright includes the frame offset. A missing box cannot establish
  // that the link starts below the fold.
  const viewport = support.page().viewportSize();
  const box = await support.boundingBox();
  if (!viewport || !box || box.width <= 0 || box.height <= 0) {
    throw new Error("Expected a measurable help support link and viewport");
  }
  return (
    box.x >= 0 &&
    box.x + box.width <= viewport.width &&
    box.y >= 0 &&
    box.y + box.height <= viewport.height
  );
}

export async function freshOpen(page: Page, path: string, waitForGhostPortal = false) {
  await page.goto("about:blank");
  const response = await page.goto(path, { waitUntil: "load" });
  expect(response?.status(), "Open " + path).toBe(200);
  if (waitForGhostPortal && !worker) {
    // Portal 2.72 ignores data-portal clicks until it has read the member and
    // all three Content API responses. Allow the resulting render before clicking.
    await page.waitForFunction(() => {
      const completed = performance
        .getEntriesByType("resource")
        .filter(
          (r) => r instanceof PerformanceResourceTiming && [200, 204].includes(r.responseStatus),
        )
        .map((r) => new URL(r.name).pathname);
      return [
        "/members/api/member/",
        "/ghost/api/content/settings/",
        "/ghost/api/content/tiers/",
        "/ghost/api/content/newsletters/",
      ].every((endpoint) => completed.includes(endpoint));
    });
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
  }
}
