import { assert, expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { directSignIn } from "../direct-signin";
import { identity, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { submitSignInCode } from "../portal-code";
import { guestLinks } from "../portal-email";
import { freshOpen, routeAssets } from "../portal-fixture";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const sendPath = "/members/api/send-magic-link/";
// The tag, quote and ampersand must survive as literal text. Use distinct
// markers so even a partial or HTML-escaped name is detectable on a guest read.
const first = 'Niala<b>&"';
const savedName = first + " Keelwood";
const containsName = (text: string) => text.includes("Niala") || text.includes("Keelwood");
const cases = viewports.flatMap((viewport) =>
  [null, savedName].flatMap((name) =>
    ["close", "expire"].map((via) => ({
      viewport,
      via,
      name,
      scene: (name ? "named-" : "") + via + "-" + viewport.width,
    })),
  ),
);

test.each(cases)("Direct sign-in on Source / $scene", async ({ viewport, via, scene, name }) => {
  await withMemberPublication(
    async (publication) => {
      const { mailUrl, origin } = publication;
      const visit = await directSignIn(
        publication,
        viewport,
        name ? { name, firstname: first } : undefined,
      );
      const { reader, portal, check, notice, close, profiles, requests } = visit;

      async function capture(step: string) {
        if (!changed)
          await reader.screenshot({
            animations: step === "welcome" ? "allow" : "disabled",
            path: "test-results/source-welcome/" + client + "-" + step + "-" + scene + ".png",
          });
      }
      const sent = await visit.requestCode();
      const exchange = await submitSignInCode(reader, mailUrl, readerEmail, sent, "/", {
        beforeEntry: () => check("Before entry", false, 1),
      });
      assert(exchange);
      const home = await exchange.request().redirectedTo()?.response();
      assert(home && home.status() === 200);
      if (worker) {
        expect(home.headers()["cache-control"]).toBe("private, no-store");
        expect(home.headers()["x-ghostflare-cache"]).toBe("BYPASS");
        expect((await home.text()).includes("Keelwood"), "No surname in Source").toBe(false);
      }
      const result = new URL(exchange.headers().location, origin);
      expect
        .soft(
          !changed &&
            result.href === reader.url() &&
            result.origin === origin &&
            result.pathname === "/" &&
            !result.hash &&
            result.searchParams.size === 2 &&
            result.searchParams.get("action") === "signin" &&
            result.searchParams.get("success") === "true",
          "Sign-in redirect and landing",
        )
        .toBe(true);
      await notice.waitFor({ timeout: 4000 });
      const shown = Date.now();
      const historyLength = await reader.evaluate(() => history.length);
      // Ghost slides in horizontally on desktop and vertically on a phone.
      await notice.evaluate(async (node) => {
        await Promise.all(node.getAnimations().map((a) => a.finished));
      });
      const box = await notice.boundingBox();
      assert(box);
      expect([box.y, box.height]).toEqual([12, 74]);
      expect
        .soft(changed ? 0 : box.width, "Welcome width")
        .toBe(Math.min(380, viewport.width - 24));
      expect.soft(changed ? 0 : viewport.width - box.x - box.width, "Right inset").toBe(12);
      const message = notice.locator(worker ? '[role="status"]' : "p");
      const greeting = name ? "Welcome back, " + first + "!" : "Welcome back!";
      expect
        .soft(changed ? "" : await message.innerText(), "Welcome text")
        .toBe(greeting + "\nYou've successfully signed in.");
      const title = message.locator("strong");
      expect.soft(changed ? savedName : await title.innerText(), "First name only").toBe(greeting);
      expect.soft(changed ? 1 : await title.locator("*").count(), "Literal text").toBe(0);
      expect(await title.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
      expect
        .soft(
          !changed && (await close.isVisible()) && (await notice.locator("a").count()) === 0,
          "Dismiss without a link",
        )
        .toBe(true);
      expect(await portal.isVisible()).toBe(false);
      expect(reader.url() === result.href, "Flags while visible").toBe(true);
      await capture("welcome");
      const hit = await close.boundingBox();
      assert(hit);
      expect
        .soft(
          changed
            ? []
            : [hit.width, hit.height, hit.y - box.y, box.x + box.width - hit.x - hit.width],
          "Close target",
        )
        .toEqual([32, 32, 10, 10]);
      const navigation = reader.locator(".gh-navigation-members");
      expect((await navigation.locator("a").allTextContents()).map((text) => text.trim())).toEqual([
        "Account",
      ]);
      expect(visit.landings).toBe(2);
      expect(profiles).toEqual(worker ? [204] : [204, 200]);
      // A broken Close must not pass by waiting for the automatic timeout.
      if (via === "close") await close.click({ timeout: 1000 });
      const timeout = via === "close" ? 1000 : 6000;
      await notice.waitFor({ state: "hidden", timeout });
      const elapsed = Date.now() - shown;
      expect
        .soft(!changed && (via === "close" ? elapsed < 2400 : elapsed >= 2400), "Dismissal path")
        .toBe(true);
      await expect.poll(() => reader.url() === origin + "/", { timeout: 1000 }).toBe(true);
      expect
        .soft(changed ? "?action=signin" : new URL(reader.url()).search, "Flags removed")
        .toBe("");
      expect.soft(changed ? 3 : visit.landings, "Clean up in place").toBe(2);
      const cleanedLength = await reader.evaluate(() => history.length);
      expect
        .soft(changed ? cleanedLength + 1 : cleanedLength, "Replace history entry")
        .toBe(historyLength);
      async function account() {
        if (viewport.width === 390)
          await reader.getByRole("button", { name: "Menu", exact: true }).click();
        await navigation.getByRole("link", { name: "Account", exact: true }).waitFor();
        expect(
          (await navigation.locator("a").allTextContents()).map((text) => text.trim()),
        ).toEqual(["Account"]);
      }
      await check("After dismissal", true, 1);
      if (!worker) await expect.poll(() => profiles.length).toBe(3);
      expect
        .soft(changed ? [] : profiles, "Profile reads through dismissal")
        .toEqual(worker ? [204] : [204, 200, 200]);
      await account();
      await capture("dismissed");
      const reload = await reader.reload();
      assert(reload && reload.status() === 200);
      if (worker) expect(containsName(await reload.text()), "Clean homepage HTML").toBe(false);
      await check("Reload", true, 1);
      await account();
      await capture("reload");
      if (!worker) await expect.poll(() => profiles.length).toBe(4);
      expect(visit.landings).toBe(3);
      expect(profiles).toEqual(worker ? [204] : [204, 200, 200, 200]);
      expect
        .soft(
          !changed &&
            reader.url() === origin + "/" &&
            !(await notice.isVisible()) &&
            !(await portal.isVisible()),
          "Quiet reload",
        )
        .toBe(true);
      expect
        .soft(changed ? [] : requests, "One sign-in, no other writes")
        .toEqual(["POST " + sendPath, "POST /members/api/verify-otc/", "GET /members/"]);
      if (!name) return;

      const guest = await publication.openViewer();
      await guest.setViewportSize(viewport);
      await routeAssets(guest, pinnedPortal);
      for (const [index, url] of [result.href, origin + "/", origin + "/"].entries()) {
        const response = await guest.request.get(url);
        expect(response.status()).toBe(200);
        if (worker && index === 2) expect(response.headers()["x-ghostflare-cache"]).toBe("HIT");
        expect.soft(changed || containsName(await response.text()), "Guest HTML").toBe(false);
      }
      await freshOpen(guest, "/", true);
      expect(await guestLinks(guest)).toEqual(["Sign in", "Subscribe"]);
      await identity(guest, false);
      expect.soft(changed || containsName(await guest.content()), "Guest document").toBe(false);
      await check("After guest", true, 1);
    },
    { port: 3035 },
  );
});
