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
import {
  digest,
  guestLinks,
  memberMail,
  signOutFromAccount,
  subscribeToDigest,
  watchEmailSave,
} from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
const sessionPath = "/members/api/session/";
const address = "confirmed@example.test";

const cases = viewports.flatMap((viewport) =>
  ["link", "code", "correction", "dismissal", "expiry"].map((via) => ({
    viewport,
    via,
    width: viewport.width,
  })),
);

test.each(cases)("Portal after sign-out / $via at $width", async ({ viewport, via }) => {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin, setMemberTime }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      const { uuid, newsletters, id, list } = await subscribeToDigest(staff, reader, mailUrl);
      const delivery = [
        [readerEmail, "signup"],
        [address, "updateEmail"],
        [address, "signin"],
        [address, "signin"],
      ];
      async function check(email: string, signedIn: boolean, count: number, afterError = false) {
        const expected = {
          uuid,
          email,
          status: "free",
          newsletters,
          name: null,
          enable_comment_notifications: true,
        };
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
        const awaitingSignIn = count >= 3 && !signedIn;
        expect
          .soft(
            changed && awaitingSignIn ? mail.slice(0, 2) : mail,
            afterError ? "Mail after refusal" : "Subscriber mail",
          )
          .toEqual(delivery.slice(0, count));
      }

      await routeAssets(reader, pinnedPortal);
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
            (via === "link" ? "signout" : via === "expiry" ? "code-expiry" : via) +
            "/" +
            (worker ? "worker-" : pinnedPortal ? "pin-" : "ghost-") +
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

      await signOutFromAccount(reader, uuid);
      const menu = reader.getByRole("button", { name: "Menu", exact: true });
      async function guestNavigation(step: "guest" | "closed") {
        const links = await guestLinks(reader);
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
      async function requestSignIn(replacement = false) {
        await email.fill(address);
        if (!replacement) await capture("signin");
        const [sent] = await Promise.all([
          reader.waitForResponse(
            (r) =>
              r.url() === origin + "/members/api/send-magic-link/" &&
              r.request().method() === "POST",
          ),
          portal.getByRole("button", { name: "Continue", exact: true }).click(),
        ]);
        expect(sent.status()).toBe(201);
        const input = sent.request().postDataJSON();
        expect([input.email, input.emailType]).toEqual([address, "signin"]);
        await portal.getByText(/check your email/i).waitFor();
        await capture(replacement ? "replacement" : "inbox");
        await check(address, false, replacement ? 4 : 3);
        return sent;
      }
      const sent = await requestSignIn();
      // The first response body is no longer available after the redirect.
      const originalRef = via === "expiry" ? (await sent.json()).otc_ref : undefined;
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
        await submitSignInCode(reader, mailUrl, address, sent, "/#/portal/account/", {
          afterRefusal,
        });
        expect(requests.filter((r) => r.startsWith("DELETE "))).toEqual(["DELETE " + sessionPath]);
        return;
      }
      const [response] = await Promise.all([
        reader.waitForResponse(
          (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
        ),
        via === "link"
          ? followLink(reader, mailUrl, "signin", 3, address)
          : submitSignInCode(reader, mailUrl, address, sent, "/#/portal/account/", {
              afterRefusal: via === "correction" ? afterRefusal : undefined,
              beforeEntry:
                via === "expiry"
                  ? async () => {
                      assert(setMemberTime);
                      await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
                      await check(address, false, 3);
                    }
                  : undefined,
            }),
      ]);
      expect(response.status()).toBe(302);
      const result = new URL(response.headers().location, origin);
      const notification = worker
        ? reader
        : reader.frameLocator('iframe[title="portal-notification"]');
      const portalPath = worker ? "/members/portal/" : "/";
      const expired = via === "expiry";
      function accountResult(url: URL, path: string) {
        return (
          url.origin === origin &&
          url.pathname === path &&
          url.hash === "#/portal/account/" &&
          url.searchParams.get("success") === String(!expired) &&
          url.searchParams.get("action") === "signin" &&
          url.searchParams.get("errorCode") === (expired ? "TOKEN_EXPIRED" : null) &&
          url.searchParams.size === (expired ? 3 : 2)
        );
      }
      expect.soft(!changed && accountResult(result, "/"), "Return to Account Home").toBe(true);
      // Source opens a separate Portal document on the Worker after the common redirect.
      if (expired) {
        expect((await response.headerValue("set-cookie")) === null).toBe(true);
        if (worker) expect(response.headers()["cache-control"]).toContain("no-store");
        await portal.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
        const warning = notification.getByText(/Could not sign in\. Login link expired\./);
        const retry = notification.getByRole("link", { name: "Click here to retry", exact: true });
        await retry.waitFor();
        expect
          .soft(!changed && accountResult(new URL(reader.url()), portalPath), "Expired landing")
          .toBe(true);
        expect.soft(!changed && (await warning.isVisible()), "Expired code warning").toBe(true);
        expect
          .soft(
            !changed &&
              (await email.inputValue()) === "" &&
              (await email.isEditable()) &&
              !(await home.isVisible()) &&
              !(await signOut.isVisible()) &&
              !(await portal.locator('input[name="otc"]').count()),
            "Signed-out account form",
          )
          .toBe(true);
        const href = await retry.getAttribute("href");
        expect
          .soft(
            !changed && !!href && new URL(href, origin).href === origin + "/#/portal/signin",
            "Retry target",
          )
          .toBe(true);
        await check(address, false, 3, true);
        await capture("expired");
        await retry.click();
        await reader.waitForURL(origin + portalPath + "#/portal/signin");
        await email.waitFor();
        expect
          .soft(
            !changed &&
              (await email.inputValue()) === "" &&
              (await email.isEditable()) &&
              !(await retry.isVisible()),
            "Clean sign-in form",
          )
          .toBe(true);
        await check(address, false, 3);
        await capture("retry");
        const next = await requestSignIn(true);
        expect((await next.json()).otc_ref !== originalRef, "New sign-in request").toBe(true);
        const recovered = await submitSignInCode(reader, mailUrl, address, next, "/", {
          replacement: true,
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
        const navigation = reader.locator(".gh-navigation-members");
        const menuState = () =>
          reader.evaluate(() => {
            const button = document.querySelector(".gh-burger");
            const bounds = button?.getBoundingClientRect();
            const top =
              bounds &&
              document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            const link = Array.from(document.querySelectorAll(".gh-navigation-members a")).find(
              (el) => el.textContent?.trim() === "Account",
            );
            return {
              expanded:
                button?.getAttribute("aria-expanded") ??
                button?.closest(".gh-navigation")?.classList.contains("is-open"),
              mobile: matchMedia("(max-width: 767px)").matches,
              ready: document.readyState,
              accountPresent: !!link,
              accountVisible: link?.checkVisibility({ visibilityProperty: true }),
              notificationOverMenu: top?.matches('iframe[title="portal-notification"]'),
            };
          });
        // A welcome notice can disappear before the Account wait times out.
        // Keep the original click and record only the state around it.
        const before = viewport.width === 390 ? await menuState() : undefined;
        let clicked;
        try {
          if (viewport.width === 390) {
            await menu.click();
            clicked = await menuState();
          }
          await navigation.getByRole("link", { name: "Account", exact: true }).waitFor();
        } catch (cause) {
          const after = await menuState();
          const profile = await reader.request.get(memberPath);
          throw new Error(
            "Account missing after recovery " +
              JSON.stringify({ before, clicked, after, profileStatus: profile.status() }),
            { cause },
          );
        }
        await capture("recovered");
        await check(address, true, 4);
        const sequence = [
          "POST /members/api/send-magic-link/",
          "POST /members/api/verify-otc/",
          "GET /members/",
        ];
        expect
          .soft(changed ? [] : signInRequests, "One entry per request")
          .toEqual([...sequence, ...sequence]);
      } else {
        await home.waitFor();
        await portal.getByText(address, { exact: true }).waitFor();
        expect(accountResult(new URL(reader.url()), portalPath), "Account landing screen").toBe(
          true,
        );
        const welcome = notification.getByText("Welcome back!", { exact: true });
        await welcome.waitFor();
        const description = notification.getByText(/You've successfully signed in\./);
        expect.soft(!changed && (await description.isVisible()), "Welcome message").toBe(true);
        await capture("landing");
        await check(address, true, 3);
        await welcome.waitFor({ state: "hidden" });
        await expect.poll(() => new URL(reader.url()).search === "").toBe(true);
        expect(new URL(reader.url()).hash).toBe("#/portal/account/");
      }
      await account(address);
      await check(address, true, expired ? 4 : 3);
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
    { port: 2985, memberClock: via === "expiry" || via === "code" },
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
      await routeAssets(reader, pinnedPortal);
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
