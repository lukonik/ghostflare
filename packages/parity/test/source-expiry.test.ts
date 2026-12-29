import { assert, expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { directSignIn } from "../direct-signin";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { submitSignInCode } from "../portal-code";
import { digest, guestLinks } from "../portal-email";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const cases = viewports.flatMap((viewport) =>
  ["close", "retry"].map((via) => ({ viewport, via, scene: via + "-" + viewport.width })),
);
const sequence = [
  "POST /members/api/send-magic-link/",
  "POST /members/api/verify-otc/",
  "GET /members/",
];

test.each(cases)("Expired sign-in on Source / $scene", async ({ viewport, via, scene }) => {
  await withMemberPublication(
    async (publication) => {
      const { mailUrl, origin, setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await directSignIn(publication, viewport);
      const { reader, portal, check, notice, close, profiles, requests } = visit;
      async function capture(step: string) {
        if (changed) return;
        await reader.screenshot({
          animations: "disabled",
          path: "test-results/source-expiry/" + client + "-" + step + "-" + scene + ".png",
        });
      }
      const sent = await visit.requestCode();
      const originalRef = (await sent.json()).otc_ref;
      const expired = await submitSignInCode(reader, mailUrl, readerEmail, sent, "/", {
        beforeEntry: async () => {
          await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
          await check("Before first entry", false, 1);
        },
      });
      assert(expired);
      expect((await expired.headerValue("set-cookie")) === null, "No session cookie").toBe(true);
      if (worker) expect(expired.headers()["cache-control"]).toContain("no-store");
      const result = new URL(expired.headers().location, origin);
      expect
        .soft(
          !changed &&
            result.href === reader.url() &&
            result.origin === origin &&
            result.pathname === "/" &&
            !result.hash &&
            result.searchParams.size === 3 &&
            result.searchParams.get("action") === "signin" &&
            result.searchParams.get("success") === "false" &&
            result.searchParams.get("errorCode") === "TOKEN_EXPIRED",
          "Expired direct return",
        )
        .toBe(true);
      await check("Expired", false, 1);
      expect(requests).toEqual(sequence);
      await notice.waitFor({ timeout: 4000 });
      const historyLength = await reader.evaluate(() => history.length);
      async function settleNotice() {
        await notice.evaluate(async (node) => {
          await Promise.all(node.getAnimations().map((a) => a.finished));
        });
      }
      await settleNotice();
      const box = await notice.boundingBox();
      const hit = await close.boundingBox();
      assert(box && hit);
      expect
        .soft(
          changed ? [] : [viewport.width - box.x - box.width, box.y, box.width, box.height],
          "Warning position and size",
        )
        .toEqual([12, 12, Math.min(380, viewport.width - 24), 74]);
      expect
        .soft(
          changed
            ? []
            : [hit.width, hit.height, hit.y - box.y, box.x + box.width - hit.x - hit.width],
          "Warning close target",
        )
        .toEqual([32, 32, 10, 10]);
      const message = notice.locator(worker ? '[role="alert"]' : "p");
      const retry = notice.getByRole("link", { name: "Click here to retry", exact: true });
      expect
        .soft(changed ? "" : await message.innerText(), "Warning and action")
        .toBe("Could not sign in. Login link expired.\nClick here to retry");
      const style = await retry.evaluate((el) => {
        const link = getComputedStyle(el);
        return [link.fontWeight, link.textDecorationLine];
      });
      expect.soft(changed ? [] : style, "Retry emphasis").toEqual(["500", "underline"]);
      const warningColor = worker
        ? await notice.evaluate((el) => getComputedStyle(el, "::before").backgroundColor)
        : await notice
            .locator(".gh-portal-notification-icon")
            .evaluate((el) => getComputedStyle(el).color);
      expect.soft(changed ? "" : warningColor, "Warning color").toBe("rgb(240, 37, 37)");
      const href = await retry.getAttribute("href");
      expect
        .soft(
          !changed && !!href && new URL(href, origin).href === origin + "/#/portal/signin",
          "Clean retry target",
        )
        .toBe(true);
      const navigation = reader.locator(".gh-navigation-members");
      expect
        .soft(
          changed ? [] : (await navigation.locator("a").allTextContents()).map((s) => s.trim()),
          "Signed-out navigation",
        )
        .toEqual(["Sign in", "Subscribe"]);
      expect(await portal.isVisible()).toBe(false);
      await capture("warning");
      // Outlast both the three-second success timer and the exit animation.
      await reader.waitForTimeout(4000);
      expect
        .soft(
          !changed &&
            (await retry.isVisible()) &&
            (await close.isVisible()) &&
            reader.url() === result.href &&
            visit.landings === 2,
          "Persistent warning and flags",
        )
        .toBe(true);
      await check("Still a guest", false, 1);
      expect(profiles).toEqual(worker ? [204] : [204, 204]);
      if (via === "close") {
        await close.click();
        await notice.waitFor({ state: "hidden", timeout: 1000 });
        const remaining = origin + "/?errorCode=TOKEN_EXPIRED";
        await expect.poll(() => reader.url() === remaining).toBe(true);
        expect
          .soft(
            !changed &&
              visit.landings === 2 &&
              (await reader.evaluate(() => history.length)) === historyLength,
            "Dismiss in place",
          )
          .toBe(true);
        await check("Dismissed", false, 1);
        expect(await guestLinks(reader)).toEqual(["Sign in", "Subscribe"]);
        await capture("closed");
        // Portal only refreshes a signed-in profile on dismissal.
        expect(profiles).toEqual(worker ? [204] : [204, 204]);
        const reload = await reader.reload();
        expect(reload?.status()).toBe(200);
        if (!worker) await expect.poll(() => profiles.length).toBe(3);
        expect
          .soft(changed ? [] : profiles, "Guest reads through reload")
          .toEqual(worker ? [204] : [204, 204, 204]);
        await check("Reload", false, 1);
        expect(await guestLinks(reader)).toEqual(["Sign in", "Subscribe"]);
        await capture("reload");
        expect
          .soft(
            !changed &&
              reader.url() === remaining &&
              visit.landings === 3 &&
              !(await notice.isVisible()) &&
              !(await portal.isVisible()),
            "Quiet guest reload",
          )
          .toBe(true);
        expect.soft(changed ? [] : requests, "Only the expired request").toEqual(sequence);
        return;
      }

      await retry.click();
      const email = portal.getByRole("textbox", { name: /^Email/ });
      await portal.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
      await email.waitFor();
      expect
        .soft(
          !changed &&
            reader.url() === origin + (worker ? "/members/portal/" : "/") + "#/portal/signin" &&
            (await email.isEditable()) &&
            (await email.inputValue()) === "" &&
            !(await notice.isVisible()) &&
            !(await portal.locator('input[name="otc"]').count()),
          "Fresh sign-in form",
        )
        .toBe(true);
      await check("Retry", false, 1);
      expect(visit.landings).toBe(3);
      expect(profiles).toEqual(worker ? [204, 204] : [204, 204, 204]);
      await capture("retry");
      const next = await visit.requestCode();
      expect
        .soft(!changed && (await next.json()).otc_ref !== originalRef, "New sign-in request")
        .toBe(true);
      const recovered = await submitSignInCode(reader, mailUrl, readerEmail, next, "/", {
        replacement: true,
        beforeEntry: () => check("Before replacement entry", false, 2),
      });
      assert(recovered);
      const target = new URL(recovered.headers().location, origin);
      expect
        .soft(
          !changed &&
            target.href === reader.url() &&
            target.origin === origin &&
            target.pathname === "/" &&
            !target.hash &&
            target.searchParams.size === 2 &&
            target.searchParams.get("action") === "signin" &&
            target.searchParams.get("success") === "true",
          "Recovered on Source",
        )
        .toBe(true);
      await notice.getByText("Welcome back!", { exact: true }).waitFor({ timeout: 4000 });
      expect(await retry.isVisible()).toBe(false);
      await settleNotice();
      await capture("welcome");
      await notice.waitFor({ state: "hidden", timeout: 6000 });
      await expect.poll(() => reader.url() === origin + "/").toBe(true);
      await check("Recovered", true, 2);
      if (!worker) await expect.poll(() => profiles.length).toBe(5);
      expect(visit.landings).toBe(4);
      expect(profiles).toEqual(worker ? [204, 204] : [204, 204, 204, 200, 200]);
      if (viewport.width === 390)
        await reader.getByRole("button", { name: "Menu", exact: true }).click();
      await navigation.getByRole("link", { name: "Account", exact: true }).click();
      await portal.getByText("Your account", { exact: true }).waitFor();
      await portal.getByText(readerEmail, { exact: true }).waitFor();
      await portal.getByText("Sign out", { exact: true }).waitFor();
      await capture("account");
      await portal.getByText("Manage", { exact: true }).click();
      for (const name of [fixture.site, digest]) {
        const selected = await portal
          .locator("[aria-pressed]")
          .filter({ hasText: name })
          .getAttribute("aria-pressed");
        expect
          .soft(changed ? String(selected !== "true") : selected, name)
          .toBe(String(name === digest));
      }
      await capture("choices");
      await check("Account", true, 2);
      expect(visit.landings).toBe(4);
      expect(profiles).toEqual(worker ? [204, 204, 200] : [204, 204, 204, 200, 200]);
      expect
        .soft(changed ? [] : requests, "One entry per request")
        .toEqual([...sequence, ...sequence]);
    },
    { port: 3037, memberClock: true },
  );
});
