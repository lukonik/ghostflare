import type { Locator, Page, Route } from "playwright";
import { expect, test } from "vitest";
import { json, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const refusal = "You do not have permission to edit settings.";
const visibility = "default_content_visibility";
const tierList = "default_content_visibility_tiers";
const options = [
  ["Public", "All site visitors to your site, no login required"],
  ["Members only", "All logged-in members"],
  ["Paid-members only", "Only logged-in members with an active Stripe subscription"],
  ["Specific tiers", "Members with any of the selected tiers"],
] as const;

function settingsPath(url: URL) {
  return url.pathname.replace(/\/$/, "") === settings.replace(/\/$/, "");
}

async function savedAccess(page: Page) {
  const body = await json(await page.request.get(settings), 200, "Reread post access");
  const rows = body.settings as { key: string; value: unknown }[];
  return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
}

async function submit(page: Page, save: Locator) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => settingsPath(new URL(r.url())) && r.request().method() === "PUT"),
    save.click(),
  ]);
  return response;
}

async function capture(page: Page, scene: string) {
  if (process.env.PARITY_PRIVATE_SCREENSHOTS !== "1" || changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/default-access/${worker ? "worker" : "ghost"}-${page.viewportSize()?.width}-${scene}.png`,
    animations: "disabled",
  });
}

async function createTier(page: Page, name: string, archived: boolean) {
  const created = await page.request.post(admin + "tiers/", {
    data: { tiers: [{ name, monthly_price: 800, yearly_price: 8000, currency: "usd" }] },
  });
  const [tier] = (await json(created, 201, "Create " + name)).tiers;
  expect(tier).toMatchObject({ name, active: true, type: "paid" });
  if (archived) {
    const response = await page.request.put(admin + "tiers/" + tier.id + "/", {
      data: { tiers: [{ active: false }] },
    });
    const [saved] = (await json(response, 200, "Archive " + name)).tiers;
    expect(saved).toMatchObject({ id: tier.id, active: false });
  }
  return tier.id as string;
}

// Ghost's membership/access.acceptance.test.tsx selects both active and archived tiers.
test("Owner sets the audience for new posts and reopens active and archived tiers", async () => {
  await withMemberPublication(
    async ({ page, password }) => {
      await staffLogin(page, fixture.email, password);
      const active = await createTier(page, "Harbor Pass", false);
      const archived = await createTier(page, "Channel Pass", true);
      if (!worker) {
        await page.route("https://fonts.bunny.net/css**", (route) =>
          route.fulfill({ contentType: "text/css", body: "" }),
        );
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
      const access = page.getByTestId("access");
      const selector = access.getByRole("combobox", {
        name: "Who should have access to new posts?",
        exact: true,
      });
      const tiers = access.getByTestId("tiers-select");
      const save = access.getByRole("button", { name: "Save", exact: true });
      const cancel = access.getByRole("button", { name: "Cancel", exact: true });
      const menu = page.getByRole("listbox");
      const option = (label: string) => menu.getByRole("option", { name: new RegExp("^" + label) });
      async function choose(label: string) {
        await selector.click();
        await option(label).click();
        await option(label).waitFor({ state: "hidden" });
        expect(await selector.innerText()).toBe(label);
      }
      const saved = async (value: string, ids: string[] = []) => {
        expect(await savedAccess(page)).toMatchObject({
          [visibility]: value,
          [tierList]: JSON.stringify(ids),
          members_signup_access: "all",
          is_private: false,
        });
      };
      const reload = async (label: string) => {
        await page.reload({ waitUntil: "domcontentloaded" });
        await selector.waitFor();
        expect(await selector.innerText(), "Reload shows the saved default").toBe(label);
      };

      await access.waitFor();
      expect(await selector.count(), "Default post access in the Access form").toBe(1);
      expect(await selector.innerText()).toBe("Public");
      await saved("public");
      const settingsUrl = page.url();
      const sizes = [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ];
      for (const size of sizes) {
        await page.setViewportSize(size);
        await access.evaluate((node) => node.scrollIntoView({ block: "start" }));
        await capture(page, "public");
        await selector.press("Enter");
        await option("Public").waitFor();
        expect(await menu.getByRole("option").count()).toBe(options.length);
        for (const [label, hint] of options) {
          const item = option(label);
          expect(await item.innerText()).toContain(hint);
          expect(await item.getAttribute("aria-selected"), label).toBe(String(label === "Public"));
        }
        await capture(page, "menu");
        await page.keyboard.press("Escape");
        await option("Public").waitFor({ state: "hidden" });
        expect(page.url(), "Escape leaves Settings open").toBe(settingsUrl);
        expect(await selector.evaluate((node) => node === document.activeElement)).toBe(true);
        expect(await selector.innerText()).toBe("Public");
        expect(await save.count()).toBe(0);

        await selector.press("Enter");
        const focused = (label: string) =>
          option(label).evaluate((node) => node === document.activeElement);
        await expect.poll(() => focused("Public")).toBe(true);
        await page.keyboard.press("ArrowDown");
        await expect.poll(() => focused("Members only")).toBe(true);
        await page.keyboard.press("Enter");
        await menu.waitFor({ state: "hidden" });
        expect(await selector.innerText()).toBe("Members only");
        await cancel.click();
        expect(await selector.innerText()).toBe("Public");
        await saved("public");

        await choose("Members only");
        const deny = (route: Route) => {
          if (route.request().method() !== "PUT") return route.fallback();
          return route.fulfill({
            status: 403,
            json: { errors: [{ message: refusal, type: "NoPermissionError" }] },
          });
        };
        await page.route(settingsPath, deny);
        try {
          expect((await submit(page, save)).status()).toBe(403);
          await page.getByText(refusal, { exact: true }).waitFor();
          expect(await selector.innerText(), "Failed save preserves the draft").toBe(
            "Members only",
          );
          await saved("public");
        } finally {
          await page.unroute(settingsPath, deny);
        }

        for (const [label, value] of [
          ["Members only", "members"],
          ["Paid-members only", "paid"],
          ["Public", "public"],
        ]) {
          if (value !== "members") await choose(label);
          const response = await submit(page, save);
          expect(response.status(), "Save " + label).toBe(200);
          expect(response.request().postDataJSON().settings).toEqual([{ key: visibility, value }]);
          await save.waitFor({ state: "hidden" });
          await saved(value);
          await reload(label);
        }
      }

      await choose("Specific tiers");
      const tierOption = (name: string) => menu.getByRole("option", { name, exact: true });
      for (const size of sizes) {
        await page.setViewportSize(size);
        await tiers.evaluate((node) => node.scrollIntoView({ block: "center" }));
        await tiers.click();
        await tierOption("Harbor Pass").waitFor();
        await tierOption("Channel Pass").waitFor();
        await menu.getByText("Active Tiers", { exact: true }).waitFor();
        await menu.getByText("Archived Tiers", { exact: true }).waitFor();
        await capture(page, "options");
        if (size.width === 1280) {
          await page.keyboard.press("Escape");
          await menu.waitFor({ state: "hidden" });
          expect(await cancel.isVisible()).toBe(true);
          expect(await save.isEnabled()).toBe(true);
        }
      }
      await tierOption("Harbor Pass").click();
      await tierOption("Channel Pass").click();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      expect(await tiers.innerText()).toBe("Harbor Pass, Channel Pass");
      const response = await submit(page, save);
      expect(response.status()).toBe(200);
      const ids = [active, archived];
      expect(response.request().postDataJSON().settings).toEqual([
        { key: visibility, value: "tiers" },
        { key: tierList, value: JSON.stringify(ids) },
      ]);
      await save.waitFor({ state: "hidden" });
      await saved("tiers", ids);
      await reload("Specific tiers");
      await expect.poll(() => tiers.innerText()).toBe("Harbor Pass, Channel Pass");
      for (const size of sizes) {
        await page.setViewportSize(size);
        await access.evaluate((node) => node.scrollIntoView({ block: "start" }));
        await capture(page, "tiers");
      }
      await tiers.click();
      await tierOption("Channel Pass").click();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      expect(await tiers.innerText()).toBe("Harbor Pass");
      const edit = await submit(page, save);
      expect(edit.status()).toBe(200);
      expect(edit.request().postDataJSON().settings).toEqual([
        { key: tierList, value: JSON.stringify([active]) },
      ]);
      await save.waitFor({ state: "hidden" });
      await saved("tiers", [active]);
      await reload("Specific tiers");
      await tiers.filter({ hasText: "Harbor Pass" }).waitFor();
      const label = await tiers.innerText();
      expect(changed ? "Channel Pass" : label, "Only the active tier remains after reload").toBe(
        "Harbor Pass",
      );
    },
    { port: 2572 },
  );
});
