import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
import { settings, staffLogin, json } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const newsletters = admin + "newsletters/";

async function readSettings(page: Page) {
  const body: { settings: { key: string; value: unknown }[] } = await json(
    await page.request.get(settings),
    200,
    "Read settings",
  );
  return Object.fromEntries(body.settings.map(({ key, value }) => [key, value]));
}

for (const beta of [false, true]) {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const layout = beta ? "beta" : "default";
    test(`Owner newsletter directory ${layout} at ${viewport.width}px`, async () => {
      await withMemberPublication(
        async ({ page, password }) => {
          await staffLogin(page, fixture.email, password);
          await page.setViewportSize(viewport);
          if (!worker)
            await page.route("https://fonts.bunny.net/css**", (route) =>
              route.fulfill({ contentType: "text/css", body: "" }),
            );
          const initial = await readSettings(page);
          if (!worker && beta) {
            const value = JSON.stringify({
              ...JSON.parse(String(initial.labs)),
              automations: true,
            });
            await json(
              await page.request.put(settings, { data: { settings: [{ key: "labs", value }] } }),
              200,
              "Enable Automations",
            );
            expect(JSON.parse(String((await readSettings(page)).labs)).automations).toBe(true);
          }
          await page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
          const panel = page.getByTestId(beta ? "emails" : "newsletters");
          const toggle = page
            .getByTestId("enable-newsletters")
            .getByRole("switch", { name: "Newsletters", exact: true });
          const add = panel.getByRole("button", { name: "Add newsletter", exact: true });
          const newsletterTab = panel.getByRole("tab", { name: "Newsletters", exact: true });
          const automationTab = panel.getByRole("tab", { name: "Automation emails", exact: true });
          const active = panel.getByRole("tab", { name: "Active", exact: true });
          const archived = panel.getByRole("tab", { name: "Archived", exact: true });
          const filter = panel.getByRole("combobox");
          const empty = panel.getByText("No newsletters found.", { exact: true });
          const row = panel.getByText(fixture.site, { exact: true });
          const design = panel.getByText("Email design", { exact: true });
          const access = page.getByTestId("access");
          const selector = access.getByRole("combobox", {
            name: "Who should be able to subscribe to your site?",
            exact: true,
          });
          const save = access.getByRole("button", { name: "Save", exact: true });
          const sending = page.getByTestId("enable-newsletters");
          const modal = page.getByTestId("add-newsletter-modal");
          const directory = async () =>
            (await json(await page.request.get(newsletters), 200, "Read newsletters")).newsletters;
          const original = await directory();
          expect(original).toMatchObject([
            { name: fixture.site, status: "active", description: null },
          ]);
          expect(JSON.parse(String(initial.labs || "{}")).automations).not.toBe(true);
          const writes: string[] = [];
          page.on("request", (request) => {
            if (
              new URL(request.url()).pathname.startsWith(newsletters) &&
              request.method() !== "GET"
            )
              writes.push(request.method());
          });
          async function capture(control: Locator, scene: string) {
            if (process.env.PARITY_PRIVATE_SCREENSHOTS !== "1" || changed) return;
            await page.evaluate(() => document.fonts.ready.then(() => true));
            await control.evaluate((node) =>
              node.scrollIntoView({ block: "center", behavior: "instant" }),
            );
            await control.screenshot({
              path: `test-results/newsletter-directory/${worker ? "worker" : "ghost"}-${viewport.width}-${layout}-${scene}.png`,
              animations: "disabled",
            });
          }
          async function selected(tab: Locator) {
            await expect.poll(() => tab.getAttribute("aria-selected")).toBe("true");
          }
          async function checkRow() {
            await row.waitFor({ timeout: 3000 });
            await selected(beta ? newsletterTab : active);
            await add.waitFor();
            expect(await panel.getByText("No description", { exact: true }).count()).toBe(1);
            expect(await panel.getByRole("button", { name: "Edit", exact: true }).count()).toBe(1);
            for (const label of ["Subscribers", "Delivered"]) {
              expect(await panel.getByText(label, { exact: true }).isVisible()).toBe(
                viewport.width === 1280,
              );
            }
            if (beta) expect(await filter.innerText()).toBe("Active");
            expect(await empty.count()).toBe(0);
            expect(await panel.getByText("0", { exact: true }).count()).toBe(2);
          }
          async function checkDesign() {
            await design.waitFor();
            await selected(automationTab);
            expect(await add.count()).toBe(0);
            expect(await filter.count()).toBe(0);
            expect(await row.count()).toBe(0);
          }
          async function check(accessValue: string, enabled: boolean, scene?: string) {
            await sending
              .getByText(accessValue === "none" || !enabled ? "Disabled" : "Enabled", {
                exact: true,
              })
              .waitFor();
            const stored = await readSettings(page);
            expect(stored).toMatchObject({
              members_signup_access: accessValue,
              editor_default_email_recipients: enabled ? "visibility" : "disabled",
            });
            expect(await toggle.isDisabled()).toBe(accessValue === "none");
            expect(await toggle.isChecked()).toBe(accessValue === "all" && enabled);
            if (enabled) await checkRow();
            else if (beta) {
              await checkDesign();
              expect(await newsletterTab.count()).toBe(0);
            } else {
              await panel.waitFor({ state: "detached" });
            }
            if (scene) {
              await capture(enabled || beta ? panel : sending, scene);
              if (scene === "nobody") {
                const visible = await add.isVisible();
                expect(changed ? !visible : visible, "Add newsletter under Nobody").toBe(true);
              }
            }
          }
          async function saveAndReload(
            button: Locator,
            accessValue: string,
            enabled: boolean,
            scene: string,
          ) {
            const [response] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  r.request().method() === "PUT" &&
                  new URL(r.url()).pathname.replace(/\/$/, "") === settings.replace(/\/$/, ""),
              ),
              button.click(),
            ]);
            expect(response.status()).toBe(200);
            if (button === save) await save.waitFor({ state: "hidden" });
            if (beta && scene === "on") {
              await newsletterTab.waitFor();
              await checkDesign();
              await capture(panel, "on-immediate");
              await newsletterTab.click();
            }
            await check(accessValue, enabled);
            await page.reload({ waitUntil: "domcontentloaded" });
            await check(accessValue, enabled, scene);
          }
          async function checkFilters(takePictures: boolean) {
            if (beta) {
              await filter.click();
              const menu = page.getByRole("listbox");
              await menu.getByRole("option", { name: "Archived" }).waitFor();
              await page.keyboard.press("Escape");
              await menu.waitFor({ state: "hidden" });
              expect(await filter.innerText()).toBe("Active");
              await filter.click();
              await menu.getByRole("option", { name: "Archived" }).click();
            } else await active.press("ArrowRight");
            await empty.waitFor();
            expect(await row.count()).toBe(0);
            if (beta) expect(await filter.innerText()).toBe("Archived");
            else await selected(archived);
            if (takePictures) await capture(panel, "archived");
            if (beta) {
              await newsletterTab.press("ArrowRight");
              await checkDesign();
              if (takePictures) await capture(panel, "automation");
              await automationTab.press("ArrowLeft");
              await empty.waitFor();
              await filter.click();
              await page.getByRole("option", { name: "Active", exact: true }).click();
            } else await archived.press("ArrowLeft");
            await checkRow();
          }
          await check("all", true, "public");
          await checkFilters(true);
          async function cancelAdd(scene: string) {
            expect(await add.isEnabled()).toBe(true);
            await add.press("Enter");
            await modal.getByText("Create newsletter", { exact: true }).waitFor();
            await page.waitForURL(/settings\/newsletters\/new\/?$/);
            const name = modal.getByRole("textbox", { name: "Name", exact: true });
            await name.waitFor();
            expect(await modal.getByRole("switch").isChecked()).toBe(true);
            await expect
              .poll(() => name.evaluate((node) => document.activeElement === node))
              .toBe(true);
            await modal.getByText(/0 existing subscribers/).waitFor();
            await capture(modal, scene);
            await modal.getByRole("button", { name: "Cancel", exact: true }).click();
            await modal.waitFor({ state: "hidden" });
            await checkRow();
          }
          await cancelAdd("add-public");
          for (const [label, value] of [
            ["Nobody", "none"],
            ["Public", "all"],
          ] as const) {
            await selector.click();
            const menu = page.getByRole("listbox");
            await menu.getByRole("option", { name: new RegExp("^" + label) }).click();
            await menu.waitFor({ state: "hidden" });
            await saveAndReload(save, value, true, value === "none" ? "nobody" : "restored");
            if (value === "none") {
              await checkFilters(false);
              await cancelAdd("add-nobody");
            }
          }
          if (beta) {
            await filter.click();
            await page.getByRole("option", { name: "Archived", exact: true }).click();
          } else await archived.click();
          await empty.waitFor();
          await saveAndReload(toggle, "all", false, "off");
          await saveAndReload(toggle, "all", true, "on");
          expect(await directory()).toEqual(original);
          expect(writes).toEqual([]);
        },
        { port: 2621 + (beta ? 8 : 0) + (viewport.width === 390 ? 4 : 0), automations: beta },
      );
    });
  }
}

test.runIf(worker && !changed)(
  "Directory failures preserve drafts and late creation respects Back",
  async () => {
    await withMemberPublication(
      async ({ page, password }) => {
        await staffLogin(page, fixture.email, password);
        const staff = page.request;
        const ordinary = await json(await staff.get(newsletters), 200, "Ordinary newsletter list");
        const [list] = ordinary.newsletters;
        expect(list).not.toHaveProperty("count");
        const {
          members: [reader],
        } = await json(
          await staff.post(admin + "members/", {
            data: {
              members: [
                { name: "Harbor", email: "harbor@example.test", newsletters: [{ id: list.id }] },
              ],
            },
          }),
          201,
          "Subscribe a synthetic reader",
        );
        await page.goto("/ghost/#/settings/emails", { waitUntil: "domcontentloaded" });
        const panel = page.getByTestId("emails");
        const title = page.getByTestId("title-and-description");
        const field = title.getByLabel("Site title", { exact: true });
        const modal = page.getByTestId("add-newsletter-modal");
        const add = panel.getByRole("button", { name: "Add newsletter" });
        await panel.getByText(fixture.site, { exact: true }).waitFor();
        await panel.getByText("1", { exact: true }).waitFor();
        await title.getByRole("button", { name: "Edit" }).click();
        await field.fill("Unsaved harbor title");

        // A demoted staff member can still receive the ordinary, uncounted directory.
        await panel.getByRole("tab", { name: "Automation emails" }).click();
        await page.route(
          (url) => url.pathname === newsletters && url.searchParams.has("include"),
          (route) => route.fulfill({ json: ordinary }),
          { times: 1 },
        );
        await panel.getByRole("tab", { name: "Newsletters", exact: true }).click();
        await panel.getByRole("alert").getByText("Retry").click();
        await panel.getByText("1", { exact: true }).waitFor();
        expect(await field.inputValue()).toBe("Unsaved harbor title");
        await title.getByRole("button", { name: "Cancel" }).click();
        await add.click();
        await modal.getByText(/1 existing subscriber /).waitFor();
        const name = modal.getByRole("textbox", { name: "Name", exact: true });
        await name.fill("Evening dispatch");
        const create = modal.getByRole("button", { name: "Create", exact: true });
        await create.click();
        await modal
          .getByRole("alert")
          .getByText(/unavailable/)
          .waitFor();
        expect(
          (await json(await staff.get(newsletters), 200, "No implicit enrollment")).newsletters,
        ).toEqual(ordinary.newsletters);
        await modal.getByRole("switch").click();
        let release!: () => void;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        const started = page.waitForRequest(
          (request) =>
            new URL(request.url()).pathname === newsletters && request.method() === "POST",
        );
        await page.route(
          (url) => url.pathname === newsletters,
          async (route) => {
            if (route.request().method() !== "POST") return route.fallback();
            await held;
            await route.continue();
          },
        );
        const response = page.waitForResponse(
          (r) => new URL(r.url()).pathname === newsletters && r.request().method() === "POST",
        );
        try {
          await create.click();
          await started;
          await page.goBack();
          await modal.waitFor({ state: "hidden" });
          await page.goto("/ghost/#/settings/general", { waitUntil: "domcontentloaded" });
          await title.getByRole("button", { name: "Edit" }).click();
          await field.fill("New unsaved draft");
        } finally {
          release();
        }
        await json(await response, 201, "Create after explicitly excluding existing subscribers");
        await panel.getByText("Evening dispatch", { exact: true }).waitFor();
        expect(new URL(page.url()).hash).toBe("#/settings/general");
        expect(await field.inputValue()).toBe("New unsaved draft");
        expect(await page.getByTestId("confirmation-modal").count()).toBe(0);
        const saved = await json(
          await staff.get(admin + "members/" + reader.id + "/"),
          200,
          "Original reader",
        );
        expect(saved.members[0].newsletters).toMatchObject([{ id: list.id }]);
        await title.getByRole("button", { name: "Cancel" }).click();
        await page.goto("/ghost/#/settings/newsletters/new?from=directory");
        await name.fill("Morning dispatch");
        await modal.getByRole("switch").click();
        await create.click();
        await modal.waitFor({ state: "hidden" });
        await panel.getByText("Morning dispatch", { exact: true }).waitFor();
        expect(new URL(page.url()).hash).toBe("#/settings/emails");
      },
      { automations: true },
    );
  },
);
