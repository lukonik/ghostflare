import { fileURLToPath } from "node:url";
import type { Page } from "playwright";
import { expect } from "vitest";
import { worker } from "./member-helpers";

export async function checkBillingViews(
  staff: Page,
  reader: Page,
  memberId: string,
  phase: "active" | "canceling" | "ended",
) {
  if (import.meta.env.MODE === "changed") return;
  const tier = phase === "active" ? "Harbor Pass" : "Channel Pass";
  if (!worker && phase === "active") {
    await reader.route("https://cdn.jsdelivr.net/ghost/portal@~2.72/umd/portal.min.js", (route) =>
      route.fulfill({
        path: fileURLToPath(import.meta.resolve("@tryghost/portal/umd/portal.min.js")),
        contentType: "application/javascript",
        headers: { "access-control-allow-origin": "*" },
      }),
    );
    await staff.route("https://fonts.bunny.net/css?**", (route) =>
      route.fulfill({ contentType: "text/css", body: "" }),
    );
    // The test connects the Stripe service directly. Ghost derives this UI
    // flag separately from saved credentials. Leave all member reads intact.
    await staff.route("**/ghost/api/admin/settings/**", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch({ maxRedirects: 0 });
      const data = await response.json();
      const enabled = data.settings.find(
        (row: { key: string }) => row.key === "paid_members_enabled",
      );
      if (enabled) enabled.value = true;
      else data.settings.push({ key: "paid_members_enabled", value: true });
      await route.fulfill({ response, json: data });
    });
  }
  for (const [page, path] of [
    [staff, "/ghost/#/members/" + memberId + "/"],
    [reader, "/#/portal/account"],
  ] as const) {
    const view = page === staff ? "admin" : "account";
    await page.setViewportSize({ width: 1280, height: 800 });
    // Reopen both views from scratch with the same session cookies.
    await page.goto("about:blank");
    await page.goto(path);
    if (page === staff) {
      const row = staff.getByTestId("member-subscription");
      await row.waitFor();
      expect(await row.getByTestId("member-subscription-tier").innerText()).toBe(
        phase === "ended" ? "Subscription" : tier,
      );
      expect(await row.getByTestId("member-subscription-status").innerText()).toBe(
        phase === "active" ? "Active" : "Canceled",
      );
      if (phase === "active") expect(await row.innerText()).toContain("Renews");
      if (phase === "canceling") expect(await row.innerText()).toContain("Has access until");
      await row.scrollIntoViewIfNeeded();
    } else {
      const portal = worker
        ? reader.getByRole("dialog")
        : reader.frameLocator('iframe[title="portal-popup"]');
      await portal.getByText("Your account", { exact: true }).waitFor();
      const label = portal.getByText(tier, { exact: false }).first();
      if (phase === "ended") {
        expect(await label.isVisible()).toBe(false);
      } else {
        await label.waitFor();
        await portal.getByText(phase === "active" ? "$8.00/month" : "$12.00/month").waitFor();
        if (phase === "canceling") {
          await portal.getByText("Canceled", { exact: true }).waitFor();
          await portal
            .getByText(/Your subscription has been canceled and will expire on/)
            .waitFor();
        }
      }
    }
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({
      path: `test-results/billing/${worker ? "worker" : "ghost"}-${view}-${phase}.png`,
      animations: "disabled",
    });
    if (page === reader) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: `test-results/billing/${worker ? "worker" : "ghost"}-${view}-${phase}-390.png`,
        animations: "disabled",
      });
    }
  }
}
