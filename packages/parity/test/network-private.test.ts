import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { expect, test } from "vitest";
import { settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";

const reference = !worker || import.meta.env.MODE === "strict";
const changed = import.meta.env.MODE === "changed";
const changedApi = import.meta.env.MODE === "changed-api";
const warning = "Network is automatically disabled while your site is in private mode";
const hosting = "You need to configure a supported custom domain to use this feature.";

async function read(page: Page, grouped: boolean) {
  const response = await page.request.get(settings + (grouped ? "?group=social_web" : ""));
  expect(response.status()).toBe(200);
  const { settings: rows, meta }: { settings: { key: string; value: unknown }[]; meta: unknown } =
    await response.json();
  expect(meta).toEqual(grouped ? { filters: { group: "social_web" } } : {});
  const values = new Map(rows.map(({ key, value }) => [key, value]));
  const field = (key: string) => (values.has(key) ? values.get(key) : "absent");
  return {
    private: values.get("is_private"),
    choice: field("social_web"),
    enabled: field("social_web_enabled"),
  };
}

async function network(page: Page, scene: string) {
  const section = page.getByTestId("network");
  const visible = await section.isVisible();
  // A missing test ID alone does not establish that the controls are absent.
  const scope = visible ? section : page;
  const toggle = scope.getByRole("switch", { name: "Network", exact: true });
  const present = await toggle.isVisible();
  if (process.env.PARITY_NETWORK_SCREENSHOTS === "1" && !changed && !changedApi) {
    // With no Network section, show the saved visibility in the masked Access section.
    const region = visible ? section : page.getByTestId("access");
    await region.screenshot({
      path: `test-results/network-private/${worker ? "worker" : "ghost"}-${scene}.png`,
      animations: "disabled",
      mask: [
        page.getByTestId("access").getByRole("textbox"),
        page.getByRole("link", { name: "private RSS feed" }),
      ],
    });
  }
  return {
    section: visible,
    switch: present,
    checked: present ? await toggle.isChecked() : null,
    disabled: present ? await toggle.isDisabled() : null,
    privateWarning: await scope.getByText(warning, { exact: true }).isVisible(),
    privateButton: await scope
      .getByRole("button", { name: "private mode", exact: true })
      .isVisible(),
    hostingWarning: await scope.getByText(hosting).isVisible(),
  };
}

test("Network while the Owner makes the site private and restores public access", async () => {
  await withMemberPublication(
    async ({ page, password }) => {
      await staffLogin(page, fixture.email, password);
      if (!worker) {
        await page.route("https://fonts.bunny.net/css**", (route) =>
          route.fulfill({ contentType: "text/css", body: "" }),
        );
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      const access = page.getByTestId("access");
      const choice = access.getByTestId("site-visibility-select");
      const code = access.getByRole("textbox", { name: "Access code", exact: true });
      const disposable = randomUUID();
      const writes: string[][] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === settings && request.method() === "PUT") {
          const rows: { key: string }[] = request.postDataJSON().settings;
          writes.push(rows.map(({ key }) => key).sort());
        }
      });

      async function inspect(scene: string, isPrivate: boolean) {
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === settings && r.request().method() === "GET",
          ),
          page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" }),
        ]);
        expect(response.status()).toBe(200);
        await response.finished();
        await choice.waitFor();
        expect(await choice.innerText()).toContain(isPrivate ? "Private" : "Public");
        if (isPrivate)
          expect((await code.inputValue()) === disposable, "Saved code after reload").toBe(true);
        const full = await read(page, false);
        const group = await read(page, true);
        expect(full.private).toBe(isPrivate);
        expect(group.private).toBeUndefined();
        return { full, group, ui: await network(page, scene) };
      }

      async function save(visibility: "Private" | "Public") {
        await choice.click();
        await page.getByRole("option", { name: new RegExp("^" + visibility) }).click();
        if (visibility === "Private") await code.fill(disposable);
        else await code.waitFor({ state: "hidden" });
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === settings && r.request().method() === "PUT",
          ),
          access.getByRole("button", { name: "Save", exact: true }).click(),
        ]);
        expect(response.status()).toBe(200);
        await page.goto("about:blank");
      }

      const baseline = await inspect("public", false);
      await save("Private");
      const restricted = await inspect("private", true);
      await save("Public");
      const restored = await inspect("restored", false);
      expect(writes).toEqual([["is_private", "password"], ["is_private"]]);
      expect(restored).toEqual(baseline);

      for (const projection of ["full", "group"] as const) {
        expect
          .soft(baseline[projection].choice, projection + " public choice")
          .toBe(reference ? true : "absent");
        expect
          .soft(baseline[projection].enabled, projection + " public calculated value")
          .toBe(reference ? true : "absent");
      }
      expect.soft(baseline.ui.hostingWarning).toBe(reference);
      expect.soft(baseline.ui.checked).toBe(reference ? false : null);
      expect.soft(baseline.ui.disabled).toBe(reference ? true : null);
      const observed = structuredClone(restricted);
      if (changed) {
        observed.ui.section = !restricted.ui.section;
        observed.ui.privateWarning = !restricted.ui.privateWarning;
      }
      if (changedApi) {
        observed.full.enabled = restricted.full.enabled === false ? true : false;
        observed.group.enabled = restricted.group.enabled === "absent" ? false : "absent";
      }
      for (const projection of ["full", "group"] as const) {
        expect
          .soft(observed[projection].enabled, projection + " calculated value")
          .toBe(reference ? false : "absent");
        expect
          .soft(observed[projection].choice, projection + " saved choice")
          .toBe(baseline[projection].choice);
      }
      expect.soft(observed.ui.section, "Network section").toBe(reference);
      expect.soft(observed.ui.privateWarning, "Private warning").toBe(reference);
      expect.soft(observed.ui.switch, "Network switch").toBe(reference);
      expect.soft(observed.ui.disabled, "Disabled").toBe(reference ? true : null);
      expect.soft(observed.ui.checked, "Checked").toBe(reference ? false : null);
      expect.soft(observed.ui.privateButton, "Private mode button").toBe(reference);
      expect.soft(observed.ui.hostingWarning, "Hosting reason while private").toBe(false);
      expect.soft(baseline.ui.privateWarning).toBe(false);
      expect.soft(baseline.ui.privateButton).toBe(false);
      expect.soft(baseline.ui.section).toBe(reference);
      expect.soft(baseline.ui.switch).toBe(reference);
      console.info(JSON.stringify({ baseline, restricted }));
    },
    { port: 28266 },
  );
});
