import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import { worker } from "./member-helpers";

const cover = "https://static.ghost.org/v5.0.0/images/publication-cover.jpg";

export async function routeAssets(page: Page) {
  await page.route(cover, (route) =>
    route.fulfill({
      contentType: "image/png",
      body: readFileSync(new URL("./ferry.png", import.meta.url)),
    }),
  );
  if (!worker) {
    await page.route("https://cdn.jsdelivr.net/ghost/portal@~2.72/umd/portal.min.js", (route) =>
      route.fulfill({
        path: fileURLToPath(import.meta.resolve("@tryghost/portal/umd/portal.min.js")),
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
