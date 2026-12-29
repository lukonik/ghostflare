import { assert, expect, test } from "vitest";
import { readerEmail, readerName } from "../comment-fixture";
import { fixture } from "../fixture";
import { requestLink, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { guestLinks } from "../portal-email";
import { portalRoot } from "../portal-fixture";
import { inspectWelcome, sourceNotice } from "../source-notice";
import { sendPath, signupVisit } from "../source-signup-expiry";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const cases = viewports.flatMap((viewport) =>
  ["close", "retry"].map((via) => ({ viewport, via, scene: via + "-" + viewport.width })),
);
const sequence = ["GET /members/api/integrity-token/", "POST " + sendPath, "GET /members/"];

test.each(cases)("Expired first signup on Source / $scene", async ({ viewport, via, scene }) => {
  await withMemberPublication(
    async (publication) => {
      const { origin, setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport);
      const { reader, check, requests, profiles } = visit;
      const { notice, close } = sourceNotice(reader);
      const portal = portalRoot(reader);
      async function capture(step: string) {
        if (!changed)
          await reader.screenshot({
            animations: step === "welcome" ? "allow" : "disabled",
            path: "test-results/source-signup-expiry/" + client + "-" + step + "-" + scene + ".png",
          });
      }

      await requestLink(reader, "signup", readerEmail);
      await check("Awaiting first use", "first");
      await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
      const expired = await visit.exchange("expired");
      await check("Refused", "first");
      expect(requests).toEqual(sequence);
      await notice.waitFor({ timeout: 4000 });
      const historyLength = await reader.evaluate(() => history.length);
      await notice.evaluate(async (node) => {
        await Promise.all(node.getAnimations().map((a) => a.finished));
      });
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
          "Warning Close target",
        )
        .toEqual([32, 32, 10, 10]);
      const message = notice.locator(worker ? '[role="alert"]' : "p");
      expect
        .soft(changed ? "" : await message.innerText(), "Signup warning")
        .toBe("Signup error: Invalid link\nClick here to retry");
      const retry = notice.getByRole("link", { name: "Click here to retry", exact: true });
      const href = await retry.getAttribute("href");
      expect
        .soft(
          !changed && !!href && new URL(href, origin).href === origin + "/#/portal/signup",
          "Clean signup retry target",
        )
        .toBe(true);
      const emphasis = await retry.evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.fontWeight, style.textDecorationLine];
      });
      expect.soft(changed ? [] : emphasis, "Retry emphasis").toEqual(["500", "underline"]);
      const warningColor = worker
        ? await notice.evaluate((el) => getComputedStyle(el, "::before").backgroundColor)
        : await notice
            .locator(".gh-portal-notification-icon")
            .evaluate((el) => getComputedStyle(el).color);
      expect.soft(changed ? "" : warningColor, "Warning color").toBe("rgb(240, 37, 37)");
      const nav = reader.locator(".gh-navigation-members a");
      expect((await nav.allTextContents()).map((s) => s.trim())).toEqual(["Sign in", "Subscribe"]);
      expect(await portal.isVisible()).toBe(false);
      await capture("warning");
      // A failure must outlast the normal success timer and its exit animation.
      await reader.waitForTimeout(4000);
      expect
        .soft(
          !changed &&
            (await retry.isVisible()) &&
            (await close.isVisible()) &&
            reader.url() === expired.result.href &&
            visit.landings === 2,
          "Persistent warning and flags",
        )
        .toBe(true);
      expect(profiles).toEqual(worker ? [] : [204, 204]);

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
        await check("Closed", "first");
        expect(await guestLinks(reader)).toEqual(["Sign in", "Subscribe"]);
        await capture("closed");
        expect(profiles).toEqual(worker ? [] : [204, 204]);
        expect((await reader.reload())?.status()).toBe(200);
        if (!worker) await expect.poll(() => profiles.length).toBe(3);
        await check("Reload", "first");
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
        expect
          .soft(changed ? [200] : profiles, "Guest reads")
          .toEqual(worker ? [] : [204, 204, 204]);
        expect.soft(changed ? [] : requests, "Only one signup and exchange").toEqual(sequence);
        return;
      }

      await retry.click();
      const name = portal.getByRole("textbox", { name: "Name", exact: true });
      const email = portal.getByRole("textbox", { name: /^Email/ });
      const submit = portal.getByRole("button", { name: "Sign up", exact: true });
      await submit.waitFor();
      expect
        .soft(
          !changed &&
            reader.url() === origin + (worker ? "/members/portal/" : "/") + "#/portal/signup" &&
            (await name.isEditable()) &&
            (await name.inputValue()) === "" &&
            (await email.isEditable()) &&
            (await email.inputValue()) === "" &&
            !(await notice.isVisible()) &&
            !(await portal.locator('input[name="otc"]').count()),
          "Blank signup form",
        )
        .toBe(true);
      await check("Retry", "first");
      expect(visit.landings).toBe(3);
      expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
      await capture("retry");
      await name.fill(readerName);
      await email.fill(readerEmail);
      const [integrity, sent] = await Promise.all([
        reader.waitForResponse((res) => res.url() === origin + "/members/api/integrity-token/"),
        reader.waitForResponse(
          (res) => res.url() === origin + sendPath && res.request().method() === "POST",
        ),
        submit.click(),
      ]);
      expect([integrity.status(), sent.status()]).toEqual([200, 201]);
      const input = sent.request().postDataJSON();
      expect
        .soft(changed ? [] : [input.name, input.email, input.emailType], "Replacement signup")
        .toEqual([readerName, readerEmail, "signup"]);
      await portal
        .getByText(worker ? "Check your email" : "Now check your email!", { exact: true })
        .waitFor();
      await capture("sent");
      await check("Before replacement exchange", "replacement");
      const fresh = await visit.exchange("fresh");
      const original = new URL(expired.response.url()).searchParams.get("token");
      expect
        .soft(
          !changed && new URL(fresh.response.url()).searchParams.get("token") !== original,
          "Distinct link",
        )
        .toBe(true);
      const welcome = await inspectWelcome(reader, fresh.result, visit, 4);
      expect
        .soft(changed ? "" : await welcome.message.innerText(), "Recovered signup")
        .toBe("You've successfully subscribed to " + fixture.site);
      expect(await welcome.message.locator("strong").innerText()).toBe(fixture.site);
      await capture("welcome");
      expect(profiles).toEqual(worker ? [204] : [204, 204, 204, 200]);
      await welcome.dismiss("close");
      const member = await check("Recovered", "complete");
      assert(member);
      if (!worker) await expect.poll(() => profiles.length).toBe(5);
      expect(profiles).toEqual(worker ? [204] : [204, 204, 204, 200, 200]);
      await welcome.account();
      await capture("recovered");
      expect((await reader.reload())?.status()).toBe(200);
      expect(await check("Recovered reload", "complete")).toEqual(member);
      await welcome.account();
      await capture("reload");
      if (!worker) await expect.poll(() => profiles.length).toBe(6);
      expect
        .soft(
          !changed &&
            reader.url() === origin + "/" &&
            visit.landings === 5 &&
            !(await notice.isVisible()) &&
            !(await portal.isVisible()),
          "Quiet member reload",
        )
        .toBe(true);
      expect
        .soft(changed ? [] : profiles, "Reads through recovery")
        .toEqual(worker ? [204] : [204, 204, 204, 200, 200, 200]);
      expect
        .soft(changed ? [] : requests, "One request and exchange per link")
        .toEqual([...sequence, ...sequence]);
    },
    { port: 28139, memberClock: true },
  );
});
