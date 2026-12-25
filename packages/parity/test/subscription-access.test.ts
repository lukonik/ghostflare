import type { Locator, Page, Route } from "playwright";
import { expect, test } from "vitest";
import { settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const refusal = "You do not have permission to edit settings.";
const key = "members_signup_access";
const options = [
  ["Public", "Anyone can sign up and log in"],
  ["Paid-members only", "A paid Stripe subscription is required to sign up"],
  ["Invite-only", "People can sign in but won't be able to sign up"],
  ["Nobody", "Disable all member features, including newsletters"],
] as const;

function settingsPath(url: URL) {
  return url.pathname.replace(/\/$/, "") === settings.replace(/\/$/, "");
}

async function savedPolicy(page: Page) {
  const response = await page.request.get(settings);
  expect(response.status()).toBe(200);
  const body: { settings: { key: string; value: unknown }[] } = await response.json();
  return body.settings.find((entry) => entry.key === key)?.value;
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
    path: `test-results/subscription-access/${worker ? "worker" : "ghost"}-${page.viewportSize()?.width}-${scene}.png`,
    animations: "disabled",
  });
}

test("Owner edits subscription access independently of site visibility and comments", async () => {
  await withMemberPublication(
    async ({ page, password }) => {
      await staffLogin(page, fixture.email, password);
      if (!worker) {
        await page.route("https://fonts.bunny.net/css**", (route) =>
          route.fulfill({ contentType: "text/css", body: "" }),
        );
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
      const access = page.getByTestId("access");
      const selector = access.getByRole("combobox", {
        name: "Who should be able to subscribe to your site?",
        exact: true,
      });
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

      await access.waitFor();
      expect(await selector.count(), "Subscription access in the Access form").toBe(1);
      expect(await selector.innerText()).toBe("Public");
      expect(await savedPolicy(page)).toBe("all");
      const settingsUrl = page.url();
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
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
      }

      await selector.press("Enter");
      const focused = (label: string) =>
        option(label).evaluate((node) => node === document.activeElement);
      await expect.poll(() => focused("Public")).toBe(true);
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => focused("Paid-members only")).toBe(true);
      await page.keyboard.press("Enter");
      await menu.waitFor({ state: "hidden" });
      expect(await selector.innerText(), "Keyboard selects the next policy").toBe(
        "Paid-members only",
      );
      await cancel.click();
      expect(await selector.innerText(), "Cancel restores the saved policy").toBe("Public");
      expect(await savedPolicy(page)).toBe("all");

      await choose("Invite-only");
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
        expect(await selector.innerText(), "Failed save preserves the draft").toBe("Invite-only");
        expect(await savedPolicy(page), "Failed save keeps self-signup enabled").toBe("all");
      } finally {
        await page.unroute(settingsPath, deny);
      }

      for (const [label, value] of [
        ["Invite-only", "invite"],
        ["Paid-members only", "paid"],
        ["Nobody", "none"],
        ["Public", "all"],
      ]) {
        if (value !== "invite") await choose(label);
        const response = await submit(page, save);
        expect(response.status(), `Save ${label}`).toBe(200);
        const edits = response.request().postDataJSON().settings as {
          key: string;
          value: string;
        }[];
        expect(
          edits.map((edit) => edit.key),
          "Only subscription access is edited",
        ).toEqual([key]);
        expect(edits[0].value).toBe(value);
        await save.waitFor({ state: "hidden" });
        expect(await savedPolicy(page)).toBe(value);
        await page.reload({ waitUntil: "domcontentloaded" });
        await selector.waitFor();
        const observed = await selector.innerText();
        expect(changed ? "Public" : observed, "Reload shows the saved subscription policy").toBe(
          label,
        );
        if (value !== "all") {
          await access.evaluate((node) => node.scrollIntoView({ block: "start" }));
          await capture(page, value);
        }
      }
    },
    { port: 2520 },
  );
});
