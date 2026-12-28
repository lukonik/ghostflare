import { assert, expect, test } from "vitest";
import { json, readerEmail, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  signOut,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { submitSignInCode } from "../portal-code";
import { memberMail, watchEmailSave } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
const sessionPath = "/members/api/session/";
const address = "confirmed@example.test";
const digest = "Sunday digest";

const cases = viewports.flatMap((viewport) =>
  ["link", "code", "correction", "dismissal"].map((via) => ({
    viewport,
    via,
    width: viewport.width,
  })),
);

test.each(cases)("Portal after sign-out / $via at $width", async ({ viewport, via }) => {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const create = await staff.request.post(admin + "newsletters/", {
        data: { newsletters: [{ name: digest, subscribe_on_signup: false }] },
      });
      const [optional] = (await json(create, 201, "Add Sunday digest")).newsletters;
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      await reader.goto("/");
      await requestLink(reader, "signup", readerEmail);
      await followLink(reader, mailUrl, "signup", 1, readerEmail);
      const uuid = await identity(reader, true, readerEmail);
      assert(uuid);
      // Retaining signup defaults would conceal a reset on the next sign-in.
      const selected = await reader.request.put(memberPath, {
        data: { newsletters: [{ id: optional.id }] },
      });
      expect(selected.status()).toBe(200);
      const newsletters = [{ id: optional.id, name: digest }];
      async function list(email: string) {
        const response = await staff.request.get(admin + "members/", {
          params: { filter: "email:'" + email + "'" },
        });
        return (await json(response, 200, "Owner's subscriber list")).members;
      }
      const [{ id }] = await list(readerEmail);
      assert(id);
      const delivery = [
        [readerEmail, "signup"],
        [address, "updateEmail"],
        [address, "signin"],
      ];
      async function check(email: string, signedIn: boolean, count: number, afterError = false) {
        const expected = { uuid, email, status: "free", newsletters, name: null };
        if (signedIn) {
          expect(await identity(reader, true, email)).toBe(uuid);
          const profile = await json(await reader.request.get(memberPath), 200, "Reader profile");
          expect(profile).toMatchObject({ ...expected, paid: false, subscriptions: [] });
        } else {
          await identity(reader, false);
        }
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        expect(await list(email)).toMatchObject([{ ...expected, id }]);
        expect(await list(email === address ? readerEmail : address)).toEqual([]);
        const mail = await memberMail(mailUrl, [readerEmail, address]);
        const awaitingSignIn = count === 3 && !signedIn;
        expect
          .soft(
            changed && awaitingSignIn ? mail.slice(0, 2) : mail,
            afterError ? "Mail after refusal" : "Subscriber mail",
          )
          .toEqual(delivery.slice(0, count));
      }

      await routeAssets(reader);
      const portal = portalRoot(reader);
      const home = portal.getByText("Your account", { exact: true });
      const signOut = portal.getByText("Sign out", { exact: true });
      async function account(email: string) {
        await freshOpen(reader, "/#/portal/account");
        await home.waitFor();
        await portal.getByText(email, { exact: true }).waitFor();
        await signOut.waitFor();
      }
      async function capture(step: string) {
        if (changed) return;
        await reader.evaluate(() => document.fonts.ready.then(() => true));
        await reader.screenshot({
          path:
            "test-results/email-" +
            (via === "link" ? "signout" : via) +
            "/" +
            (worker ? "worker-" : "ghost-") +
            step +
            "-" +
            viewport.width +
            ".png",
          animations: "disabled",
          // Keep the field outline visible without capturing the entry.
          style: step === "refused" ? 'input[name="otc"] { color: transparent !important; }' : "",
        });
      }
      await check(readerEmail, true, 1);
      await account(readerEmail);
      await reader.bringToFront();
      await portal.getByRole("button").filter({ hasText: "Edit" }).click();
      await portal.getByRole("textbox", { name: "Email", exact: true }).fill(address);
      const { save, requests } = watchEmailSave(reader);
      await save(address, String(viewport.width));
      await check(readerEmail, true, 2);
      await followLink(reader, mailUrl, "updateEmail", 2, address);
      await account(address);
      await check(address, true, 2);
      await capture("confirmed");

      const [logout] = await Promise.all([
        reader.waitForResponse(
          (r) => r.url() === origin + sessionPath && r.request().method() === "DELETE",
        ),
        signOut.click(),
      ]);
      const request = logout.request();
      const body = request.postData() ? request.postDataJSON() : null;
      expect.soft(changed ? { all: true } : body, "Single-session DELETE").toEqual({ all: false });
      expect.soft(request.headers()["content-type"]).toBe("application/json");
      if (worker) expect(request.headers()["x-ghostflare-member"]).toBe(uuid);
      expect(logout.status()).toBe(204);
      await reader.waitForURL(origin + "/");
      expect.soft(changed ? "/account/" : reader.url(), "Return destination").toBe(origin + "/");
      const menu = reader.getByRole("button", { name: "Menu", exact: true });
      async function guestNavigation(step: "guest" | "closed") {
        if (viewport.width === 390) await menu.click();
        const nav = reader.locator(".gh-navigation-members");
        await nav.getByRole("link", { name: "Sign in", exact: true }).waitFor();
        await nav.getByRole("link", { name: "Subscribe", exact: true }).waitFor();
        const links = (await nav.locator("a").allTextContents()).map((s) => s.trim());
        expect
          .soft(changed && step === "closed" ? ["Account"] : links, "Guest navigation")
          .toEqual(["Sign in", "Subscribe"]);
        await capture(step);
      }
      await guestNavigation("guest");
      await check(address, false, 2);
      await freshOpen(reader, "/#/portal/account");
      await portal.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
      const email = portal.getByRole("textbox", { name: /^Email/ });
      expect(await email.inputValue()).toBe("");
      expect.soft(changed ? true : await home.isVisible(), "Guest account").toBe(false);
      expect(await signOut.isVisible()).toBe(false);
      await check(address, false, 2);
      const signInRequests: string[] = [];
      reader.on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (
          ["/members/api/send-magic-link/", "/members/api/verify-otc/", "/members/"].includes(path)
        )
          signInRequests.push(request.method() + " " + path);
      });
      await email.fill(address);
      await capture("signin");
      const [sent] = await Promise.all([
        reader.waitForResponse(
          (r) =>
            r.url() === origin + "/members/api/send-magic-link/" && r.request().method() === "POST",
        ),
        portal.getByRole("button", { name: "Continue", exact: true }).click(),
      ]);
      expect(sent.status()).toBe(201);
      const input = sent.request().postDataJSON();
      expect([input.email, input.emailType]).toEqual([address, "signin"]);
      await portal.getByText(/check your email/i).waitFor();
      await capture("inbox");
      await check(address, false, 3);
      async function closeAccountForm() {
        const close = portal.getByRole("button", { name: /^Close( popup)?$/ });
        const box = await close.boundingBox();
        assert(box);
        expect.soft(changed ? 32 : box.width, "Close target width").toBe(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        const named = portal.getByRole("button", { name: "Close popup", exact: true });
        expect.soft(!changed && (await named.isVisible()), "Close popup label").toBe(true);
        expect(await close.isEnabled()).toBe(true);
        await close.click();
        await portal.waitFor({ state: "hidden" });
        expect.soft(!changed && reader.url() === origin + "/", "Source after dismissal").toBe(true);
      }

      async function afterRefusal(): Promise<"retry" | "dismissed"> {
        await check(address, false, 3, true);
        expect
          .soft(changed || (await home.isVisible()) || (await signOut.isVisible()), "Still a guest")
          .toBe(false);
        await capture("refused");
        if (via === "correction") return "retry";

        await closeAccountForm();
        await guestNavigation("closed");
        await check(address, false, 3);

        // Guests have no Account link. Follow the Account Home fragment in
        // the same tab without reloading Source or resetting Portal first.
        if (viewport.width === 390) await menu.click();
        await reader.evaluate(() => {
          location.hash = "/portal/account";
        });
        await portal.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
        await email.waitFor();
        expect
          .soft(
            !changed && (await email.inputValue()) === "" && (await email.isEditable()),
            "Fresh email field",
          )
          .toBe(true);
        const text = await portal.innerText();
        expect
          .soft(
            !changed &&
              (await portal.locator('input[name="otc"]').count()) === 0 &&
              !/check your email|failed to verify code/i.test(text) &&
              !text.includes(address) &&
              !(await home.isVisible()) &&
              !(await signOut.isVisible()),
            "No stale sign-in or account",
          )
          .toBe(true);
        await capture("reopened");
        await check(address, false, 3);
        await closeAccountForm();
        await check(address, false, 3);
        expect
          .soft(changed ? [] : signInRequests, "No exchange or new request")
          .toEqual(["POST /members/api/send-magic-link/", "POST /members/api/verify-otc/"]);
        return "dismissed";
      }
      if (via === "dismissal") {
        await submitSignInCode(reader, mailUrl, address, sent, "/#/portal/account/", afterRefusal);
        expect(requests.filter((r) => r.startsWith("DELETE "))).toEqual(["DELETE " + sessionPath]);
        return;
      }
      const [response] = await Promise.all([
        reader.waitForResponse(
          (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
        ),
        via === "link"
          ? followLink(reader, mailUrl, "signin", 3, address)
          : submitSignInCode(
              reader,
              mailUrl,
              address,
              sent,
              "/#/portal/account/",
              via === "correction" ? afterRefusal : undefined,
            ),
      ]);
      expect(response.status()).toBe(302);
      const result = new URL(response.headers().location, origin);
      expect
        .soft(
          !changed &&
            result.origin === origin &&
            result.pathname === "/" &&
            result.searchParams.get("success") === "true" &&
            result.searchParams.get("action") === "signin" &&
            result.hash === "#/portal/account/" &&
            result.searchParams.size === 2,
          "Return to Account Home",
        )
        .toBe(true);
      await home.waitFor();
      await portal.getByText(address, { exact: true }).waitFor();
      // Source opens a dedicated Portal document on the Worker after the
      // common redirect. Check that hop before manually reopening the account.
      const landing = new URL(reader.url());
      expect(
        landing.origin === origin &&
          landing.pathname === (worker ? "/members/portal/" : "/") &&
          landing.hash === "#/portal/account/" &&
          landing.searchParams.get("success") === "true" &&
          landing.searchParams.get("action") === "signin" &&
          landing.searchParams.size === 2,
        "Account landing screen",
      ).toBe(true);
      const notification = worker
        ? reader
        : reader.frameLocator('iframe[title="portal-notification"]');
      const welcome = notification.getByText("Welcome back!", { exact: true });
      await welcome.waitFor();
      const description = notification.getByText(/You've successfully signed in\./);
      expect.soft(!changed && (await description.isVisible()), "Welcome message").toBe(true);
      await capture("landing");
      await check(address, true, 3);
      await welcome.waitFor({ state: "hidden" });
      await expect.poll(() => new URL(reader.url()).search === "").toBe(true);
      expect(new URL(reader.url()).hash).toBe("#/portal/account/");
      await account(address);
      await check(address, true, 3);
      await capture("returned");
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
      expect(requests.filter((r) => r.startsWith("DELETE "))).toEqual(["DELETE " + sessionPath]);
    },
    { port: 2985 },
  );
});

// A direct sign-in has no Account Home destination. The browser's referrer
// can be the standalone Portal document, which is not the reader's home page.
test("A direct sign-in by code returns to Source", async () => {
  await withMemberPublication(
    async ({ openViewer, mailUrl, origin }) => {
      const reader = await openViewer();
      await reader.goto("/");
      await requestLink(reader, "signup", readerEmail);
      await followLink(reader, mailUrl, "signup", 1, readerEmail);
      const uuid = await identity(reader, true, readerEmail);
      await signOut(reader);
      await routeAssets(reader);
      await freshOpen(reader, "/#/portal/signin");
      const portal = portalRoot(reader);
      await portal.getByRole("textbox", { name: /^Email/ }).fill(readerEmail);
      const [sent] = await Promise.all([
        reader.waitForResponse(
          (r) =>
            r.url() === origin + "/members/api/send-magic-link/" && r.request().method() === "POST",
        ),
        portal.getByRole("button", { name: "Continue", exact: true }).click(),
      ]);
      expect(sent.status()).toBe(201);
      await submitSignInCode(reader, mailUrl, readerEmail, sent, "/");
      const result = new URL(reader.url());
      expect(
        result.origin === origin &&
          result.pathname === "/" &&
          !result.hash &&
          result.searchParams.get("action") === "signin" &&
          result.searchParams.get("success") === "true" &&
          result.searchParams.size === 2,
        "Direct return destination",
      ).toBe(true);
      await reader
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .waitFor();
      expect(await identity(reader, true, readerEmail)).toBe(uuid);
    },
    { port: 2985 },
  );
});
