import type { Locator, Page, Route } from "playwright";
import { expect, test } from "vitest";
import { settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const refusal = "You do not have permission to edit settings.";
const policy = "members_signup_access";
const recipients = "editor_default_email_recipients";
const filter = "editor_default_email_recipients_filter";

function settingsPath(url: URL) {
  return url.pathname.replace(/\/$/, "") === settings.replace(/\/$/, "");
}

async function readSettings(page: Page) {
  const response = await page.request.get(settings);
  expect(response.status()).toBe(200);
  const body: { settings: { key: string; value: unknown }[] } = await response.json();
  return Object.fromEntries(body.settings.map(({ key, value }) => [key, value]));
}

async function submit(page: Page, control: Locator, status = 200) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => settingsPath(new URL(r.url())) && r.request().method() === "PUT"),
    control.click(),
  ]);
  expect(response.status()).toBe(status);
  return response.request().postDataJSON().settings as { key: string; value: unknown }[];
}

async function capture(panel: Locator, scene: string) {
  if (process.env.PARITY_PRIVATE_SCREENSHOTS !== "1" || changed) return;
  const page = panel.page();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await panel.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await panel.screenshot({
    path: `test-results/subscription-controls/${worker ? "worker" : "ghost"}-${page.viewportSize()?.width}-${scene}.png`,
    animations: "disabled",
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`Owner controls signup and newsletter sending at ${viewport.width}px`, async () => {
    await withMemberPublication(
      async ({ page, password }) => {
        await staffLogin(page, fixture.email, password);
        if (!worker)
          await page.route("https://fonts.bunny.net/css**", (route) =>
            route.fulfill({ contentType: "text/css", body: "" }),
          );
        await page.setViewportSize(viewport);
        await page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
        const access = page.getByTestId("access");
        const selector = access.getByRole("combobox", {
          name: "Who should be able to subscribe to your site?",
          exact: true,
        });
        const save = access.getByRole("button", { name: "Save", exact: true });
        const portal = page.getByTestId("portal");
        const newsletter = page.getByTestId("enable-newsletters");
        const customize = portal.getByRole("button", { name: "Customize", exact: true });
        const toggle = newsletter.getByRole("switch", { name: "Newsletters", exact: true });
        const action = (panel: Locator) =>
          panel.getByRole("button", { name: "Subscription access", exact: true });
        const warnings = [
          [
            portal,
            "Your Subscription access is set to ‘Nobody’, which disables the signup portal and member sign-ins. Change to ‘Invite-only’ or another option to customize Portal.",
          ],
          [
            newsletter,
            "Your Subscription access is set to ‘Nobody’, which disables all newsletter sending. Change to ‘Invite-only’ to send newsletters to existing members without allowing new signups.",
          ],
        ] as const;
        async function choose(label: string) {
          await selector.click();
          const menu = page.getByRole("listbox");
          await menu.getByRole("option", { name: new RegExp("^" + label) }).click();
          await menu.waitFor({ state: "hidden" });
          expect(await selector.innerText()).toBe(label);
        }
        async function check(accessValue: "all" | "none", sending: boolean, scene?: string) {
          const nobody = accessValue === "none";
          const enabled = sending && !nobody;
          const stored = await readSettings(page);
          expect(stored).toMatchObject({
            [policy]: accessValue,
            [recipients]: sending ? "visibility" : "disabled",
            portal_name: true,
          });
          await portal.getByText("Signup portal", { exact: true }).waitFor();
          await newsletter.getByText("Newsletter sending", { exact: true }).waitFor();
          expect(await customize.isDisabled()).toBe(nobody);
          const disabled = await toggle.isDisabled();
          expect(
            changed && scene === "nobody" ? false : disabled,
            "Nobody disables newsletter sending after reload",
          ).toBe(nobody);
          expect(await toggle.isChecked()).toBe(enabled);
          await newsletter.getByText(enabled ? "Enabled" : "Disabled", { exact: true }).waitFor();
          for (const [panel, warning] of warnings) {
            expect(await action(panel).count()).toBe(Number(nobody));
            expect(await panel.getByText(warning, { exact: true }).count()).toBe(Number(nobody));
          }
          if (scene) {
            await capture(portal, scene + "-portal");
            await capture(newsletter, scene + "-newsletter");
          }
        }
        async function persist(value: "all" | "none", sending: boolean, scene?: string) {
          const edits = await submit(page, save);
          expect(edits.map(({ key, value }) => ({ key, value }))).toEqual([{ key: policy, value }]);
          await save.waitFor({ state: "hidden" });
          await check(value, sending);
          await page.reload({ waitUntil: "domcontentloaded" });
          await selector.waitFor();
          expect(await selector.innerText()).toBe(value === "none" ? "Nobody" : "Public");
          await check(value, sending, scene);
        }

        await selector.waitFor();
        expect(await selector.innerText()).toBe("Public");
        await check("all", true, "public");
        await choose("Nobody");
        await check("all", true);
        await access.getByRole("button", { name: "Cancel", exact: true }).click();
        expect(await selector.innerText()).toBe("Public");
        await check("all", true);
        await choose("Nobody");
        const deny = (route: Route) =>
          route.request().method() === "PUT"
            ? route.fulfill({
                status: 403,
                json: { errors: [{ message: refusal, type: "NoPermissionError" }] },
              })
            : route.fallback();
        await page.route(settingsPath, deny);
        try {
          await submit(page, save, 403);
          await page.getByText(refusal, { exact: true }).waitFor();
          expect(await selector.innerText()).toBe("Nobody");
          await check("all", true);
        } finally {
          await page.unroute(settingsPath, deny);
        }
        await persist("none", true, "nobody");
        for (const [panel] of warnings) {
          await action(panel).click();
          await page.waitForURL(/\/settings\/members\/?$/);
          await expect
            .poll(
              () =>
                selector.evaluate((el) => {
                  const rect = el.getBoundingClientRect();
                  return rect.top >= 0 && rect.bottom <= window.innerHeight;
                }),
              { timeout: 5000 },
            )
            .toBe(true);
          expect(await selector.innerText()).toBe("Nobody");
          await page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
        }
        await choose("Public");
        await persist("all", true, "restored");

        // A refused newsletter edit must not submit, reset or mark an unrelated
        // Access draft as failed. The retry below acts on the saved preference.
        await choose("Nobody");
        await page.route(settingsPath, deny);
        try {
          const refused = await submit(page, toggle, 403);
          expect(refused.map(({ key }) => key)).toEqual([recipients, filter]);
          await page.getByText(refusal, { exact: true }).waitFor();
          expect(await access.getByText(refusal, { exact: true }).count()).toBe(0);
          expect(await selector.innerText()).toBe("Nobody");
          await check("all", true);
        } finally {
          await page.unroute(settingsPath, deny);
        }
        await access.getByRole("button", { name: "Cancel", exact: true }).click();
        for (const on of [false, true]) {
          const edits = await submit(page, toggle);
          const expected: { key: string; value: string | null }[] = [
            { key: recipients, value: on ? "visibility" : "disabled" },
          ];
          if (!on) expected.push({ key: filter, value: null });
          expect(edits.map(({ key, value }) => ({ key, value }))).toEqual(expected);
          await expect.poll(() => toggle.isChecked()).toBe(on);
          await page.reload({ waitUntil: "domcontentloaded" });
          await check("all", on);
          expect((await readSettings(page))[filter]).toBeNull();
          if (!on) {
            await choose("Nobody");
            await persist("none", false);
            await choose("Public");
            await persist("all", false);
          }
        }
        const modal = page.getByTestId("portal-modal");
        const display = modal.getByLabel("Display name in signup form");
        await customize.click();
        await display.waitFor();
        expect(await display.isChecked()).toBe(true);
        await display.click();
        const edits = await submit(page, modal.getByRole("button", { name: "Save", exact: true }));
        expect(edits).toContainEqual(expect.objectContaining({ key: "portal_name", value: false }));
        await modal.getByRole("button", { name: "Saved", exact: true }).waitFor();
        expect(await readSettings(page)).toMatchObject({
          portal_name: false,
          [policy]: "all",
          [recipients]: "visibility",
        });
        await page.reload({ waitUntil: "domcontentloaded" });
        await display.waitFor();
        const checked = await display.isChecked();
        expect(checked, "Saved signup name option after reload").toBe(false);
      },
      { port: viewport.width === 1280 ? 2594 : 2598 },
    );
  });
}
