import type { Page } from "playwright";
import { expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { followLink, withMemberPublication, worker } from "../member-helpers";
import { digest, guestLinks, signOutFromAccount, watchEmailSave } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { endSession, pinnedPortal, subscriberBrowsers } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const address = "updated@example.test";

async function account(page: Page, email: string) {
  await page.bringToFront();
  await freshOpen(page, "/#/portal/account");
  const portal = portalRoot(page);
  await portal.getByText("Your account", { exact: true }).waitFor();
  await portal.getByText(email, { exact: true }).waitFor();
  return portal;
}

test.each(["stay", "portal", "all"])("Pending email in two browsers / %s", async (choice) => {
  await withMemberPublication(
    async (publication) => {
      const { first, second, uuid, check, capture, delivery } = await subscriberBrowsers(
        publication,
        "email-browsers",
        choice,
        address,
      );
      await check("before");
      await routeAssets(first, pinnedPortal);
      const portal = await account(first, readerEmail);
      await portal.getByRole("button").filter({ hasText: "Edit" }).click();
      await portal.getByRole("textbox", { name: "Email", exact: true }).fill(address);
      const { requests, save } = watchEmailSave(first);
      await save(address, choice);
      delivery.push([address, "updateEmail"]);
      await capture(first, "notice");
      await check("pending");

      const secondSignedIn = choice !== "all";
      if (choice === "portal") {
        await account(first, readerEmail);
        await signOutFromAccount(first, uuid);
        expect(await guestLinks(first)).toEqual(["Sign in", "Subscribe"]);
        await capture(first, "guest");
      } else if (choice === "all") {
        await endSession(first, choice);
      }
      await check("ready", { firstSignedIn: choice === "stay", secondSignedIn });

      // No new sign-in or second request. Follow the fourth message in the first browser.
      const [redirect] = await Promise.all([
        first.waitForResponse(
          (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
        ),
        followLink(first, publication.mailUrl, "updateEmail", 4, address),
      ]);
      expect.soft(changed ? 400 : redirect.status(), "Confirmation redirect").toBe(302);
      const landing = new URL(first.url());
      expect(
        new URL(redirect.headers().location, publication.origin).href === landing.href &&
          landing.origin === publication.origin &&
          landing.pathname === "/" &&
          !landing.hash &&
          landing.searchParams.size === 2,
        "Direct confirmation landing",
      ).toBe(true);
      const success = (
        worker ? first : first.frameLocator('iframe[title="portal-notification"]')
      ).getByText("Success! Your email is updated.", { exact: true });
      await success.waitFor();
      await capture(first, "success");
      await check("confirmed", { email: address, secondSignedIn });

      for (const [label, page] of [
        ["first", first],
        ["second", second],
      ] as const) {
        if (page === second) {
          if (!secondSignedIn) continue;
          await routeAssets(page, pinnedPortal);
        }
        const home = await account(page, address);
        await capture(page, "account-" + label);
        await home.getByText("Manage", { exact: true }).click();
        for (const name of [fixture.site, digest, "Comments"]) {
          const toggle = home.locator("[aria-pressed]").filter({ hasText: name });
          const selected = await toggle.getAttribute("aria-pressed");
          expect
            .soft(changed ? String(selected !== "true") : selected, label + " " + name)
            .toBe(String(name !== fixture.site));
        }
        await capture(page, "choices-" + label);
      }
      const writes = requests.filter((request) => !request.startsWith("GET "));
      expect
        .soft(changed ? [] : writes, "Only one verification request")
        .toEqual([
          "PUT /members/api/member/",
          "POST /members/api/member/email/",
          ...(choice === "stay" ? [] : ["DELETE /members/api/session/"]),
        ]);
    },
    { port: 3011, secondReader: true },
  );
});
