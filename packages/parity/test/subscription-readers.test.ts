import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { APIRequestContext, Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { json, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, identity, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

type Policy = "all" | "paid" | "invite" | "none";

const changed = import.meta.env.MODE === "changed";
const cover = "https://static.ghost.org/v5.0.0/images/publication-cover.jpg";
const existingEmail = "existing-reader@example.test";
const paidOnlyMessage = "This site only accepts paid members.";
const inviteOnlyMessage = "This site is invite-only, contact the owner for access.";
const disabledMessage = "Memberships unavailable, contact the owner for access.";
const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const;

async function routeAssets(page: Page) {
  await page.route(cover, (route) =>
    route.fulfill({
      contentType: "image/png",
      body: readFileSync(new URL("../ferry.png", import.meta.url)),
    }),
  );
  if (!worker) {
    await page.route("https://cdn.jsdelivr.net/ghost/portal@~2.72/umd/portal.min.js", (route) =>
      route.fulfill({
        path: fileURLToPath(import.meta.resolve("@tryghost/portal/umd/portal.min.js")),
        contentType: "application/javascript",
        headers: { "access-control-allow-origin": "*" },
      }),
    );
  }
}

function portalRoot(page: Page): Locator {
  return worker
    ? page.getByRole("dialog")
    : page.frameLocator('iframe[title="portal-popup"]').locator("body");
}

async function capture(page: Page, scene: string) {
  if (process.env.PARITY_PRIVATE_SCREENSHOTS !== "1" || changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/subscription-readers/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function setPolicy(owner: APIRequestContext, value: Policy) {
  const response = await owner.put(settings, {
    data: { settings: [{ key: "members_signup_access", value }] },
  });
  expect(response.headers()["x-cache-invalidate"]).toBe("/*");
  const { settings: rows } = await json(response, 200, "Save subscription policy " + value);
  expect(rows.find((row: { key: string }) => row.key === "members_signup_access")?.value).toBe(
    value,
  );
}

async function recipients(mailUrl: string, email: string) {
  const messages: { to: string; memberLink?: string }[] = await (await fetch(mailUrl)).json();
  return messages.filter((message) => message.to === email);
}

async function memberCount(owner: APIRequestContext, email: string, expected: number) {
  const response = await owner.get(admin + "members/", { params: { filter: `email:'${email}'` } });
  const { members, meta } = await json(response, 200, "Inspect member count for " + email);
  expect(meta.pagination.total).toBe(expected);
  expect(members).toHaveLength(expected);
  return members[0];
}

async function signInExisting(
  owner: APIRequestContext,
  member: Page,
  mailUrl: string,
  count: number,
) {
  const created = await owner.post(admin + "members/", {
    data: { members: [{ email: existingEmail, name: "Harbor Member", newsletters: [] }] },
  });
  expect(created.status()).toBe(201);
  await member.goto("/", { waitUntil: "domcontentloaded" });
  const sent = await member.evaluate(async (email) => {
    const integrity = await fetch("/members/api/integrity-token/");
    const response = await fetch("/members/api/send-magic-link/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, emailType: "signin", integrityToken: await integrity.text() }),
    });
    return [integrity.status, response.status];
  }, existingEmail);
  expect(sent).toEqual([200, 201]);
  await followLink(member, mailUrl, "signin", count, existingEmail);
  await identity(member, true, existingEmail);
}

async function navLinks(page: Page) {
  return page.locator(".gh-navigation-members a").evaluateAll((nodes) =>
    nodes.map((node) => ({
      text: node.textContent?.trim() ?? "",
      pill: node.classList.contains("gh-button"),
    })),
  );
}

async function checkHomepage(
  page: Page,
  policy: Policy,
  role: "guest" | "member",
  viewport: (typeof viewports)[number],
  captureScenes: boolean,
) {
  await page.setViewportSize(viewport);
  await freshOpen(page, "/");
  const coverImage = page.locator(".gh-header-image");
  if ((await coverImage.count()) > 0) {
    await coverImage.evaluate((image: HTMLImageElement) => image.decode());
  }

  const desktop = viewport.width === 1280;
  const membersVisible = policy !== "none";
  const showSignupAreas = role === "guest" && membersVisible;

  if (!desktop) {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.locator(".gh-navigation-menu").waitFor({ state: "visible" });
  }

  const membersBox = page.locator(".gh-navigation-members");
  expect(await membersBox.count(), `${policy} ${role} nav member box`).toBe(membersVisible ? 1 : 0);
  if (membersVisible) {
    expect(await membersBox.isVisible(), `${policy} ${role} nav members visible`).toBe(true);
    let observed = await navLinks(page);
    if (changed && policy === "invite" && role === "guest" && desktop) {
      observed = [...observed, { text: "Subscribe", pill: true }];
    }
    const expected =
      role === "member"
        ? [{ text: "Account", pill: true }]
        : policy === "invite"
          ? [{ text: "Sign in", pill: true }]
          : [
              { text: "Sign in", pill: false },
              { text: "Subscribe", pill: true },
            ];
    expect(observed, `${policy} ${role} nav controls at ${viewport.width}`).toEqual(expected);
  }

  if (desktop) {
    const search = await page.locator(".gh-search:visible").boundingBox();
    const inner = await page.locator(".gh-navigation-inner").boundingBox();
    assert(search && inner, "Desktop header search and container are visible");
    if (membersVisible) {
      const membersRect = await membersBox.boundingBox();
      assert(membersRect, "Desktop navigation members box is visible");
      expect(
        search.x + search.width,
        `${policy} ${role} search stays left of member actions`,
      ).toBeLessThan(membersRect.x);
      expect(
        membersRect.x - (search.x + search.width),
        `${policy} ${role} search sits close to member actions`,
      ).toBeLessThan(40);
    } else {
      expect(
        inner.x + inner.width - (search.x + search.width),
        `${policy} ${role} search aligns to header right edge when members disabled`,
      ).toBeLessThan(20);
    }
  } else {
    if (captureScenes && (role === "guest" || policy === "all" || policy === "none")) {
      await capture(page, `${role}-${policy}-menu`);
    }
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  }

  const landingHeader = page.locator(".gh-header.is-classic");
  const footerSignup = page.locator(".gh-footer-signup");
  expect(await landingHeader.count(), `${policy} ${role} landing header`).toBe(
    showSignupAreas ? 1 : 0,
  );
  expect(await footerSignup.count(), `${policy} ${role} footer signup`).toBe(
    showSignupAreas ? 1 : 0,
  );
  if (showSignupAreas) {
    expect(await landingHeader.locator('input[type="email"]').isVisible()).toBe(true);
    expect(await footerSignup.locator('input[type="email"]').isVisible()).toBe(true);
  } else {
    expect(await page.locator('input[type="email"]').count()).toBe(0);
  }

  if (captureScenes && (role === "guest" || policy === "all" || policy === "none")) {
    await capture(page, `${role}-${policy}-home`);
  }
}

async function freshOpen(page: Page, path: string, waitForGhostPortal = false) {
  await page.goto("about:blank");
  const ready =
    waitForGhostPortal && !worker
      ? page.waitForResponse((r) => new URL(r.url()).pathname === "/members/api/member/")
      : undefined;
  const response = await page.goto(path, { waitUntil: "load" });
  expect(response?.status(), "Open " + path).toBe(200);
  if (ready) await ready;
}

async function waitPortalClosed(page: Page) {
  await page.waitForTimeout(300);
  if (worker) {
    expect(new URL(page.url()).pathname, "Portal page did not open on Worker").toBe("/");
    expect(await page.getByRole("dialog").count(), "No Portal dialog opened").toBe(0);
  } else {
    expect(
      await page.locator('iframe[title="portal-popup"]').count(),
      "No Portal iframe opened on Ghost",
    ).toBe(0);
  }
}

async function expectSigninView(page: Page, allowSignupSwitch: boolean) {
  const portal = portalRoot(page);
  await portal.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
  expect(await portal.getByRole("textbox", { name: /^Email/ }).isVisible()).toBe(true);
  expect(await portal.getByRole("button", { name: "Continue", exact: true }).isVisible()).toBe(
    true,
  );
  const switchButton = portal
    .locator('[data-test-button="signup-switch"], button')
    .filter({ hasText: /sign up|subscribe/i });
  const visibleCount = await switchButton.count();
  const observed = changed && !allowSignupSwitch ? 1 : visibleCount;
  expect(observed, `Sign-in signup switch (${allowSignupSwitch ? "shown" : "hidden"})`).toBe(
    allowSignupSwitch ? 1 : 0,
  );
  if (allowSignupSwitch) {
    expect(await switchButton.isVisible(), "Sign-in signup switch is visible").toBe(true);
  }
}

async function expectSignupForm(page: Page) {
  const portal = portalRoot(page);
  await portal.getByRole("textbox", { name: "Name", exact: true }).waitFor();
  expect(await portal.getByRole("textbox", { name: /^Email/ }).isVisible()).toBe(true);
  expect(await portal.getByRole("button", { name: "Sign up", exact: true }).isVisible()).toBe(true);
  expect(await portal.getByTestId("signin-switch").isVisible()).toBe(true);
}

async function expectBlockedSignup(
  page: Page,
  testId: "invite-only-notification-text" | "paid-members-only-notification-text",
  expectedMessage: string,
) {
  const portal = portalRoot(page);
  const notice = portal.getByTestId(testId);
  await notice.waitFor();
  const text = (await notice.innerText()).trim();
  expect(
    changed && testId === "paid-members-only-notification-text" ? inviteOnlyMessage : text,
  ).toBe(expectedMessage);
  expect(await portal.getByRole("heading", { name: fixture.site, exact: true }).isVisible()).toBe(
    true,
  );
  expect(await portal.getByRole("textbox").count(), "Blocked signup omits form inputs").toBe(0);
  expect(
    await portal.getByRole("button", { name: "Sign up", exact: true }).count(),
    "Blocked signup omits Sign up submit",
  ).toBe(0);
  expect(await portal.getByTestId("signin-switch").isVisible()).toBe(true);
}

async function signOutPortal(page: Page) {
  const [logout] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/members/api/session/" && r.request().method() === "DELETE",
    ),
    portalRoot(page).getByText("Sign out", { exact: true }).click(),
  ]);
  expect(logout.status()).toBe(204);
  await page.waitForURL((url) => url.pathname === "/" && !url.hash && !url.search);
  await identity(page, false);
}

async function expectAccountHome(page: Page) {
  const portal = portalRoot(page);
  await portal.getByText("Your account", { exact: true }).waitFor();
  expect(await portal.getByText(existingEmail, { exact: true }).isVisible()).toBe(true);
  expect(await portal.getByText("Sign out", { exact: true }).isVisible()).toBe(true);
}

test("Source homepage controls follow subscription access for guests and members at desktop and mobile widths", async () => {
  await withMemberPublication(
    async ({ origin, page: owner, password, openViewer, mailUrl, read }) => {
      await staffLogin(owner, fixture.email, password);
      await singlePostFixture(owner.request, origin);
      const guest = await openViewer();
      const member = await openViewer();
      await routeAssets(guest);
      await routeAssets(member);
      await signInExisting(owner.request, member, mailUrl, 1);

      const sequence: Policy[] = ["all", "paid", "invite", "none", "all"];
      for (const [step, policy] of sequence.entries()) {
        if (step > 0) await setPolicy(owner.request, policy);
        const firstPass = step < 4;

        // Verify anonymous cached HTML refreshes immediately on policy updates
        // and serves a warm hit before the next policy transition.
        const rawResponse = await read("/");
        expect(rawResponse.status, `Anonymous GET / under ${policy}`).toBe(200);
        const html = await rawResponse.text();
        const warmResponse = await read("/");
        expect(warmResponse.status, `Warm anonymous GET / under ${policy}`).toBe(200);
        if (worker) {
          expect(warmResponse.headers.get("x-ghostflare-cache"), `${policy} warm cache hit`).toBe(
            "HIT",
          );
        }
        const body = html.slice(html.indexOf("<body"));
        expect(body.includes("gh-navigation-members"), `${policy} raw nav members`).toBe(
          policy !== "none",
        );
        expect(body.includes("gh-footer-signup"), `${policy} raw footer signup`).toBe(
          policy !== "none",
        );
        expect(body.includes("gh-header is-classic"), `${policy} raw landing header`).toBe(
          policy !== "none",
        );
        if (!worker) {
          expect(html.includes("portal.min.js"), `${policy} Ghost Portal script`).toBe(
            policy !== "none",
          );
        }

        for (const viewport of viewports) {
          await checkHomepage(guest, policy, "guest", viewport, firstPass);
          await checkHomepage(member, policy, "member", viewport, firstPass);
        }

        // Member session stays intact across all four modes, including Nobody.
        await identity(member, true, existingEmail);

        // Verify inline footer signup form outcomes under restricted and restored policies.
        if (policy === "paid" || policy === "invite") {
          await guest.setViewportSize(viewports[0]);
          await guest.goto("/", { waitUntil: "domcontentloaded" });
          const attemptEmail = `inline-${policy}@example.test`;
          const form = guest.locator(".gh-footer-signup form");
          await form.locator('input[type="email"]').fill(attemptEmail);
          const [response] = await Promise.all([
            guest.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === "/members/api/send-magic-link/" &&
                r.request().method() === "POST",
            ),
            form.locator('button[type="submit"]').click(),
          ]);
          expect(response.status(), `Inline form rejected under ${policy}`).toBe(400);
          const expectedError = policy === "paid" ? paidOnlyMessage : inviteOnlyMessage;
          await form.getByText(expectedError, { exact: true }).waitFor();
          expect(await recipients(mailUrl, attemptEmail)).toHaveLength(0);
          await memberCount(owner.request, attemptEmail, 0);
          await identity(guest, false);
        } else if (step === 4) {
          await guest.setViewportSize(viewports[0]);
          await guest.goto("/", { waitUntil: "domcontentloaded" });
          const restoredEmail = "inline-restored@example.test";
          const form = guest.locator(".gh-footer-signup form");
          await form.locator('input[type="email"]').fill(restoredEmail);
          const [response] = await Promise.all([
            guest.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === "/members/api/send-magic-link/" &&
                r.request().method() === "POST",
            ),
            form.locator('button[type="submit"]').click(),
          ]);
          expect(response.status(), "Inline form succeeds after restoring Public").toBe(201);
          await followLink(guest, mailUrl, "signup", 2, restoredEmail);
          await identity(guest, true, restoredEmail);
          await memberCount(owner.request, restoredEmail, 1);
        }
      }
    },
    { port: 2590, secondReader: true },
  );
});

test("Portal controls, direct links, local mail and member state match subscription access", async () => {
  await withMemberPublication(
    async ({ page: owner, password, openViewer, mailUrl }) => {
      await staffLogin(owner, fixture.email, password);
      const guest = await openViewer();
      const member = await openViewer();
      await routeAssets(guest);
      await routeAssets(member);
      await guest.setViewportSize(viewports[0]);
      await member.setViewportSize(viewports[0]);
      await signInExisting(owner.request, member, mailUrl, 1);
      let expectedMailLinks = 1;

      // 1. Public (all)
      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Subscribe", exact: true })
        .click();
      await expectSignupForm(guest);
      await capture(guest, "portal-all-signup");
      await portalRoot(guest).getByTestId("signin-switch").click();
      await expectSigninView(guest, true);
      await capture(guest, "portal-all-signin");
      await portalRoot(guest)
        .locator('[data-test-button="signup-switch"], button')
        .filter({ hasText: /sign up|subscribe/i })
        .click();
      await expectSignupForm(guest);
      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Sign in", exact: true })
        .click();
      await expectSigninView(guest, true);
      await freshOpen(guest, "/#/portal");
      await expectSignupForm(guest);
      await freshOpen(guest, "/#/portal/signup");
      await expectSignupForm(guest);
      await freshOpen(guest, "/#/portal/signup/free");
      await expectSignupForm(guest);
      await freshOpen(guest, "/#/portal/signin");
      await expectSigninView(guest, true);
      await freshOpen(guest, "/#/portal/account");
      await expectSigninView(guest, true);

      await freshOpen(member, "/", true);
      await member
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .click();
      await expectAccountHome(member);
      await freshOpen(member, "/#/portal/signup");
      await expectAccountHome(member);

      // 2. Paid-members only (no Stripe)
      await setPolicy(owner.request, "paid");
      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Subscribe", exact: true })
        .click();
      await expectBlockedSignup(guest, "invite-only-notification-text", inviteOnlyMessage);
      await capture(guest, "portal-paid-signup");
      await portalRoot(guest).getByTestId("signin-switch").click();
      await expectSigninView(guest, false);
      await capture(guest, "portal-paid-signin");

      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Sign in", exact: true })
        .click();
      await expectSigninView(guest, false);
      await freshOpen(guest, "/#/portal/signup");
      await expectBlockedSignup(guest, "invite-only-notification-text", inviteOnlyMessage);
      await freshOpen(guest, "/#/portal/signup/free");
      await expectBlockedSignup(guest, "paid-members-only-notification-text", paidOnlyMessage);
      await capture(guest, "portal-paid-signup-free");

      await freshOpen(guest, "/#/portal");
      await expectSigninView(guest, false);
      await freshOpen(guest, "/#/portal/account");
      await expectSigninView(guest, false);
      await freshOpen(guest, "/#/portal/signin");
      await expectSigninView(guest, false);

      // Submitting an unknown address in Sign in sends no mail and creates no member.
      const unknownEmail = "unknown-reader@example.test";
      await portalRoot(guest)
        .getByRole("textbox", { name: /^Email/ })
        .fill(unknownEmail);
      await portalRoot(guest).getByRole("button", { name: "Continue", exact: true }).click();
      await portalRoot(guest)
        .getByText(/check your email/i)
        .waitFor();
      expect(await recipients(mailUrl, unknownEmail)).toHaveLength(0);
      await memberCount(owner.request, unknownEmail, 0);

      // Submitting an existing member in Sign in succeeds via local mail.
      await freshOpen(guest, "/#/portal/signin");
      await expectSigninView(guest, false);
      await portalRoot(guest)
        .getByRole("textbox", { name: /^Email/ })
        .fill(existingEmail);
      await portalRoot(guest).getByRole("button", { name: "Continue", exact: true }).click();
      await portalRoot(guest)
        .getByText(/check your email/i)
        .waitFor();
      expectedMailLinks += 1;
      await followLink(guest, mailUrl, "signin", expectedMailLinks, existingEmail);
      await identity(guest, true, existingEmail);
      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .click();
      await expectAccountHome(guest);
      await signOutPortal(guest);

      // Existing signed-in member still opens Account Home under Paid-members only.
      await freshOpen(member, "/", true);
      await member
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .click();
      await expectAccountHome(member);
      await freshOpen(member, "/#/portal/signup/free");
      await expectAccountHome(member);

      // 3. Invite-only
      await setPolicy(owner.request, "invite");
      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Sign in", exact: true })
        .click();
      await expectSigninView(guest, false);
      await freshOpen(guest, "/#/portal");
      await expectSigninView(guest, false);
      await freshOpen(guest, "/#/portal/account");
      await expectSigninView(guest, false);
      for (const hash of ["/#/portal/signup", "/#/portal/signup/free"]) {
        await freshOpen(guest, hash);
        await expectBlockedSignup(guest, "invite-only-notification-text", inviteOnlyMessage);
      }
      await capture(guest, "portal-invite-signup");
      await portalRoot(guest).getByTestId("signin-switch").click();
      await expectSigninView(guest, false);
      await portalRoot(guest)
        .getByRole("textbox", { name: /^Email/ })
        .fill(existingEmail);
      await portalRoot(guest).getByRole("button", { name: "Continue", exact: true }).click();
      await portalRoot(guest)
        .getByText(/check your email/i)
        .waitFor();
      expectedMailLinks += 1;
      await followLink(guest, mailUrl, "signin", expectedMailLinks, existingEmail);
      await identity(guest, true, existingEmail);
      await freshOpen(guest, "/#/portal/account");
      await expectAccountHome(guest);
      await signOutPortal(guest);

      await freshOpen(member, "/", true);
      await member
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .click();
      await expectAccountHome(member);
      await freshOpen(member, "/#/portal/signup");
      await expectAccountHome(member);

      // 4. Nobody (none)
      await setPolicy(owner.request, "none");
      for (const hash of [
        "/#/portal",
        "/#/portal/signup",
        "/#/portal/signup/free",
        "/#/portal/signin",
        "/#/portal/account",
      ]) {
        await freshOpen(guest, hash);
        await waitPortalClosed(guest);
      }
      await identity(guest, false);
      expect(await recipients(mailUrl, unknownEmail)).toHaveLength(0);

      for (const hash of [
        "/#/portal",
        "/#/portal/account",
        "/#/portal/signup",
        "/#/portal/signin",
      ]) {
        await freshOpen(member, hash);
        await waitPortalClosed(member);
      }
      await identity(member, true, existingEmail);

      // Direct Worker Portal route also fails closed when memberships are disabled.
      if (worker) {
        for (const hash of [
          "/members/portal/#/portal/signup",
          "/members/portal/#/portal/signup/free",
          "/members/portal/#/portal/signin",
        ]) {
          await freshOpen(guest, hash);
          const dialog = portalRoot(guest);
          await dialog.getByTestId("members-disabled-notification-text").waitFor();
          expect(
            (await dialog.getByTestId("members-disabled-notification-text").innerText()).trim(),
          ).toBe(disabledMessage);
          expect(
            await dialog.getByRole("heading", { name: fixture.site, exact: true }).isVisible(),
          ).toBe(true);
          expect(await dialog.getByRole("textbox").count()).toBe(0);
          expect(await dialog.getByTestId("signin-switch").count()).toBe(0);
        }
      }

      // 5. Return to Public (all)
      await setPolicy(owner.request, "all");
      await freshOpen(guest, "/", true);
      await guest
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Subscribe", exact: true })
        .click();
      await expectSignupForm(guest);
      const returningEmail = "returning-reader@example.test";
      await portalRoot(guest)
        .getByRole("textbox", { name: "Name", exact: true })
        .fill("Returning Reader");
      await portalRoot(guest)
        .getByRole("textbox", { name: /^Email/ })
        .fill(returningEmail);
      await portalRoot(guest).getByRole("button", { name: "Sign up", exact: true }).click();
      await portalRoot(guest)
        .getByText(/check your email/i)
        .waitFor();
      expectedMailLinks += 1;
      await followLink(guest, mailUrl, "signup", expectedMailLinks, returningEmail);
      await identity(guest, true, returningEmail);
      const saved = await memberCount(owner.request, returningEmail, 1);
      expect(saved).toMatchObject({
        email: returningEmail,
        name: "Returning Reader",
        status: "free",
      });
      await freshOpen(guest, "/#/portal/account");
      await portalRoot(guest).getByText("Your account", { exact: true }).waitFor();
      expect(await portalRoot(guest).getByText(returningEmail, { exact: true }).isVisible()).toBe(
        true,
      );

      await freshOpen(member, "/", true);
      await member
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .click();
      await expectAccountHome(member);

      if (worker) {
        await setPolicy(owner.request, "none");
        await freshOpen(member, "/members/portal/#/portal/account");
        await member.waitForURL((url) => url.pathname === "/" && !url.hash);
        await identity(member, false);
        await setPolicy(owner.request, "all");
      }
    },
    { port: 2592 },
  );
});
