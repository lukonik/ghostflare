import { randomUUID } from "node:crypto";
import type { Locator, Page, Route } from "playwright";
import { expect, test } from "vitest";
import { settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";

const regenerate = settings + "access_code/regenerate/";
const changed = import.meta.env.MODE === "changed";
const capture = process.env.PARITY_PRIVATE_SCREENSHOTS === "1";
const refusal = "You do not have permission to edit settings.";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };
const matches = (url: string, path: string) =>
  new URL(url).pathname.replace(/\/$/, "") === path.replace(/\/$/, "");

async function savedSettings(page: Page) {
  const response = await page.request.get(settings);
  expect(response.status()).toBe(200);
  const body: { settings: { key: string; value: unknown }[] } = await response.json();
  return new Map(body.settings.map(({ key, value }) => [key, value]));
}

async function chooseVisibility(page: Page, choice: Locator, visibility: "Public" | "Private") {
  await choice.click();
  await page.getByRole("option", { name: new RegExp("^" + visibility) }).click();
}

async function write(page: Page, button: Locator, path: string, method: "PUT" | "POST") {
  const [response] = await Promise.all([
    page.waitForResponse((r) => matches(r.url(), path) && r.request().method() === method),
    button.click(),
  ]);
  return response;
}

async function refuseWrite(page: Page, button: Locator, path: string, method: "PUT" | "POST") {
  const matcher = (url: URL) => matches(url.href, path);
  const deny = (route: Route) => {
    if (route.request().method() !== method) return route.fallback();
    return route.fulfill({
      status: 403,
      json: { errors: [{ message: refusal, type: "NoPermissionError" }] },
    });
  };
  await page.route(matcher, deny);
  try {
    expect((await write(page, button, path, method)).status()).toBe(403);
  } finally {
    await page.unroute(matcher, deny);
  }
}

async function screenshot(page: Page, section: Locator, scene?: string) {
  if (!capture || changed) return;
  await section.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/private-settings/${worker ? "worker" : "ghost"}-${page.viewportSize()?.width}${scene ? "-" + scene : ""}.png`,
    animations: "disabled",
    style:
      scene === "empty-code"
        ? undefined
        : `
      input[data-testid="site-access-code"] {
        color: transparent !important;
        text-shadow: none !important;
        caret-color: transparent !important;
      }
      input[data-testid="site-access-code"]::selection { color: transparent !important; }
    `,
  });
}

test("Owner manages private publication settings, access code, and RSS link", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer }) => {
      await staffLogin(page, fixture.email, password);
      if (!worker) {
        await page.route("https://fonts.bunny.net/css**", (route) =>
          route.fulfill({ contentType: "text/css", body: "" }),
        );
      }
      await page.setViewportSize(desktop);
      await page.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
      const section = page.getByTestId("access");
      const choice = section.getByTestId("site-visibility-select");
      const code = section.getByRole("textbox", { name: "Access code", exact: true });
      const feed = section.getByRole("link", { name: "private RSS feed" });
      const generate = section.getByTestId("regenerate-access-code");
      const save = section.getByRole("button", { name: "Save", exact: true });
      const cancel = section.getByRole("button", { name: "Cancel", exact: true });
      await section.waitFor({ state: "visible" });
      await choice.waitFor({ state: "visible" });
      expect(await choice.innerText(), "New publication is public").toContain("Public");
      expect(await code.count()).toBe(0);
      expect(await feed.count()).toBe(0);
      const initial = await savedSettings(page);
      const nextCode = randomUUID();

      await chooseVisibility(page, choice, "Private");
      await code.fill("");
      await save.click();
      await section.getByText("Enter an access code", { exact: true }).waitFor();
      expect(await save.isDisabled(), "Save is disabled after empty code validation").toBe(true);
      expect((await code.inputValue()) === "", "Validation capture has no code to redact").toBe(
        true,
      );
      await screenshot(page, section, "empty-code");
      expect((await savedSettings(page)).get("is_private")).toBe(false);
      await code.fill(nextCode);
      await expect
        .poll(() => save.isEnabled(), { message: "Editing the code enables Save" })
        .toBe(true);
      await cancel.click();
      await code.waitFor({ state: "hidden" });
      expect(await choice.innerText()).toContain("Public");

      await chooseVisibility(page, choice, "Private");
      await code.fill(nextCode);
      expect(await feed.count(), "Unsaved private setting does not expose the feed").toBe(0);
      await refuseWrite(page, save, settings, "PUT");
      await page.getByText(refusal, { exact: true }).waitFor();
      expect((await code.inputValue()) === nextCode, "Refused save preserves the draft").toBe(true);
      expect(await feed.count(), "Refused change keeps the feed link hidden").toBe(0);
      expect(
        (await savedSettings(page)).get("is_private"),
        "Refused save keeps the site public",
      ).toBe(false);
      const enabled = await write(page, save, settings, "PUT");
      expect(enabled.status(), "Save private settings from Admin").toBe(200);
      const submitted = enabled.request().postDataJSON().settings as {
        key: string;
        value: unknown;
      }[];
      expect(submitted.map(({ key }) => key).sort(), "Only privacy settings are edited").toEqual([
        "is_private",
        "password",
      ]);
      await feed.waitFor();
      const stored = await savedSettings(page);
      expect(stored.get("is_private")).toBe(true);
      expect(stored.get("password") === nextCode, "Access code persists").toBe(true);
      const hash = stored.get("public_hash");
      expect(typeof hash === "string" && /^[a-f0-9]{30}$/.test(hash)).toBe(true);
      if (changed) await feed.evaluate((link) => link.setAttribute("href", "/invalid/rss"));
      const href = await feed.getAttribute("href");
      const link = new URL(href ?? "", page.url());
      expect(link.origin).toBe(new URL(page.url()).origin);
      expect(
        link.pathname.replace(/\/$/, "") === `/${hash}/rss`,
        "Private feed link uses saved feed identifier",
      ).toBe(true);
      const reader = await openViewer();
      const rss = await reader.request.get(link.href);
      expect(rss.status(), "Private RSS link opens without a site cookie").toBe(200);
      expect(rss.headers()["content-type"]).toMatch(/xml/i);
      expect((await rss.text()).includes("<rss"), "Feed returns an RSS document").toBe(true);

      await page.reload({ waitUntil: "domcontentloaded" });
      await feed.waitFor();
      expect(await choice.innerText()).toContain("Private");
      expect((await code.inputValue()) === nextCode, "Saved code opens after reload").toBe(true);
      await screenshot(page, section);
      await page.setViewportSize(mobile);

      await refuseWrite(page, generate, regenerate, "POST");
      const rotationError = page.getByText("Could not regenerate access code", { exact: true });
      await rotationError.waitFor();
      await screenshot(page, section, "regeneration-error");
      await page.getByRole("button", { name: /^(Close toast|Dismiss notification)$/i }).click();
      await rotationError.waitFor({ state: "hidden" });
      expect(
        (await code.inputValue()) === nextCode,
        "Failed rotation keeps the displayed code",
      ).toBe(true);
      expect(
        (await savedSettings(page)).get("password") === nextCode,
        "Failed rotation preserves the stored code",
      ).toBe(true);
      const rotated = await write(page, generate, regenerate, "POST");
      expect(rotated.status(), "Regenerate code from Admin").toBe(200);
      expect(rotated.request().postData() === null, "Regeneration sends no request body").toBe(
        true,
      );
      const afterRotation = await savedSettings(page);
      const rotatedCode = afterRotation.get("password");
      expect(
        typeof rotatedCode === "string" && rotatedCode !== nextCode && rotatedCode.length > 0,
        "A fresh code was saved by the server",
      ).toBe(true);
      await expect.poll(async () => (await code.inputValue()) === rotatedCode).toBe(true);
      expect(afterRotation.get("public_hash") === hash, "Feed identifier survives rotation").toBe(
        true,
      );
      expect((await feed.getAttribute("href")) === href).toBe(true);
      await rotationError.waitFor({ state: "hidden" });
      await screenshot(page, section);

      const settingsUrl = page.url();
      await choice.focus();
      await choice.press("Enter");
      const publicOption = page.getByRole("option", { name: /^Public/ });
      await publicOption.waitFor();
      await screenshot(page, section, "visibility-menu");
      await page.keyboard.press("Escape");
      await publicOption.waitFor({ state: "hidden" });
      expect(page.url(), "Escape dismisses the menu and keeps Settings open").toBe(settingsUrl);
      expect(await choice.innerText()).toContain("Private");
      await chooseVisibility(page, choice, "Public");
      await code.waitFor({ state: "hidden" });
      expect(await feed.count()).toBe(0);
      const restored = await write(page, save, settings, "PUT");
      expect(restored.status()).toBe(200);
      const publicSettings = restored.request().postDataJSON().settings as {
        key: string;
        value: unknown;
      }[];
      expect(
        publicSettings.map(({ key }) => key),
        "Only visibility is edited",
      ).toEqual(["is_private"]);
      expect(publicSettings[0].value === false, "Public save disables privacy").toBe(true);
      const final = await savedSettings(page);
      expect(final.get("is_private")).toBe(false);
      expect(
        final.get("password") === rotatedCode,
        "Making the site public preserves the code",
      ).toBe(true);
      for (const key of ["title", "description", "navigation", "comments_enabled"]) {
        expect(final.get(key), `Unrelated setting ${key} is unchanged`).toEqual(initial.get(key));
      }
      await page.reload({ waitUntil: "domcontentloaded" });
      await choice.waitFor();
      expect(await choice.innerText()).toContain("Public");
      expect(await code.count()).toBe(0);
      expect(await feed.count()).toBe(0);
    },
    { port: 2610 },
  );
});
