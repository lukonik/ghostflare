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
