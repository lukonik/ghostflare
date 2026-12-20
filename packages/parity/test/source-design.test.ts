import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

// The public outcomes and settings contract are also checked against Ghost.
test.runIf(worker)("Preview, save and reopen Source without publishing unsaved edits", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, read }) => {
      const reader = await openViewer();
      const preview = admin + "themes/source/preview/";
      const settings = admin + "custom_theme_settings/";
      expect((await reader.request.post(preview, { data: {} })).status()).toBe(403);
      const session = await page.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      expect(
        (await page.request.post(preview, { data: { site_background_color: "red" } })).status(),
      ).toBe(422);
      await page.goto("/ghost/#/settings/design/change-theme");
      await page.getByRole("link", { name: "Customize" }).click();
      const heading = page.getByLabel("Header text", { exact: true });
      const layout = page.getByRole("combobox", { name: "Header style", exact: true });
      const text = "Tracks & tides <coast>";
      await heading.fill(text);
      await layout.selectOption("Off");
      expect(await heading.count()).toBe(0);
      await layout.selectOption("Landing");
      expect(await heading.inputValue()).toBe(text);
      await page.getByLabel("Background image", { exact: true }).uncheck();
      await page.getByLabel("Navigation layout").selectOption("Stacked");
      await page.getByLabel("Post feed style").selectOption("Grid");
      expect(await page.getByLabel("Show images in feed").count()).toBe(0);
      await page.getByRole("button", { name: "Mobile" }).click();
      const frame = page.frameLocator("iframe");
      await frame.locator(".gh-header-title").filter({ hasText: text }).waitFor();
      expect(await frame.locator(".gh-header-image").count()).toBe(0);
      expect(await frame.locator("html").evaluate((node) => node.clientWidth)).toBe(390);
      expect(await frame.locator("body").getAttribute("inert")).not.toBeNull();
      await page.locator("iframe").hover();
      await page.mouse.wheel(0, 500);
      await expect
        .poll(() => frame.locator("html").evaluate((node) => node.scrollTop))
        .toBeGreaterThan(0);
      expect(await (await read("/")).text()).not.toContain("Tracks &amp; tides");
      await page.route(
        "**/custom_theme_settings/",
        (route) =>
          route.fulfill({
            status: 503,
            json: { errors: [{ message: "Unable to save." }] },
          }),
        { times: 1 },
      );
      await page.getByRole("button", { name: "Save" }).click();
      await page.getByText("Unable to save.").waitFor();
      expect(await heading.inputValue()).toBe(text);
      expect((await read("/")).headers.get("x-ghostflare-cache")).toBe("HIT");
      const saved = page.waitForResponse(
        (response) => response.url().endsWith(settings) && response.request().method() === "PUT",
      );
      await page.keyboard.press("Control+s");
      expect((await saved).status()).toBe(200);
      await page.getByText("Saved", { exact: true }).waitFor();
      const refreshed = await read("/");
      expect(refreshed.headers.get("x-ghostflare-cache")).toBe("MISS");
      expect(await refreshed.text()).toContain("Tracks &amp; tides &lt;coast&gt;");
      await page.reload();
      await heading.waitFor();
      expect(await heading.inputValue()).toBe(text);
      await reader.goto("/");
      expect(await reader.locator(".gh-header-title").innerText()).toBe(text);
      expect(await reader.locator(".gh-navigation.is-stacked").count()).toBe(1);
    },
    { secondReader: true },
  );
});
