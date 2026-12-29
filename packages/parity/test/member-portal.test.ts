import { fileURLToPath } from "node:url";
import type { Page } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";

const digest = "Sunday digest";
const name = "Harbor Reader";
const changed = import.meta.env.MODE === "changed";

async function localPortal(page: Page) {
  // The pinned image points to a floating CDN range. Supply the exact version
  // from clients/portal/package.json locally and keep all other egress blocked.
  if (!worker) {
    await page.route("https://cdn.jsdelivr.net/ghost/portal@~2.72/umd/portal.min.js", (route) =>
      route.fulfill({
        path: fileURLToPath(import.meta.resolve("@tryghost/portal/umd/portal.min.js")),
        contentType: "application/javascript",
        headers: { "access-control-allow-origin": "*" },
      }),
    );
  }
  return worker ? page.getByRole("dialog") : page.frameLocator('iframe[title="portal-popup"]');
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/member-portal/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function checkAdmin(page: Page, subscribed: boolean) {
  await page.goto("/ghost/#/members");
  const row = page.getByRole("row").filter({ hasText: fixture.email });
  await row.getByText(name, { exact: true }).waitFor();
  expect(await row.getByText("Free", { exact: true }).isVisible()).toBe(
    page.viewportSize()!.width >= 768,
  );
  if (subscribed) await capture(page, "list");
  await row.getByText(name, { exact: true }).click();
  await page.waitForURL((url) => /^#\/members\/[\w-]+\/?$/.test(url.hash.split("?")[0]));
  const profile = page.getByTestId("member-detail-form");
  await expect.poll(() => profile.getByLabel("Name", { exact: true }).inputValue()).toBe(name);
  expect(await profile.getByLabel("Email", { exact: true }).inputValue()).toBe(fixture.email);
  for (const newsletter of [fixture.site, digest]) {
    const toggle = page.getByRole("switch", { name: "Subscribe to " + newsletter, exact: true });
    await toggle.waitFor();
    const checked = await toggle.getAttribute("aria-checked");
    expect(
      changed && newsletter === digest ? "false" : checked,
      "Admin matches reader newsletter choices",
    ).toBe(String(subscribed));
  }
  await page.getByTestId("member-newsletters-field").scrollIntoViewIfNeeded();
  await capture(page, subscribed ? "subscribed" : "unsubscribed");
}

function update(page: Page, submit: () => Promise<void>) {
  return Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/members/api/member/" &&
        response.request().method() === "PUT",
    ),
    submit(),
  ]).then(([response]) => expect(response.status(), "Save member settings").toBe(200));
}

test.each([
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
])(
  "A subscribing owner updates their profile, sees both choices in Admin and signs out at $width × $height",
  async (viewport) => {
    await withMemberPublication(
      async ({ page, mailUrl, password, owner }) => {
        await page.setViewportSize(viewport);
        const portal = await localPortal(page);
        const login = await page.request.post(admin + "session/", {
          data: { username: fixture.email, password },
        });
        expect(login.status()).toBe(201);
        const second = await page.request.post(admin + "newsletters/", {
          data: {
            newsletters: [
              { name: digest, description: "Weekly dispatches", subscribe_on_signup: false },
            ],
          },
        });
        expect(second.status()).toBe(201);
        await page.goto("/#/portal/signup");
        await portal.getByRole("textbox", { name: "Name", exact: true }).fill("Ferry Reader");
        await portal.getByRole("textbox", { name: /^Email/ }).fill(fixture.email);
        await capture(page, "signup");
        await portal.getByRole("button", { name: "Sign up", exact: true }).click();
        const toggle = (label: string) =>
          portal.locator("[aria-pressed]").filter({ hasText: label });
        await expect.poll(() => toggle(fixture.site).getAttribute("aria-pressed")).toBe("true");
        expect(await toggle(digest).getAttribute("aria-pressed")).toBe("false");
        await capture(page, "selection");
        // Pick only the optional newsletter, so ignoring the submitted list
        // in favour of signup defaults cannot pass the comparison.
        await toggle(fixture.site).click();
        await toggle(digest).click();
        await portal.getByRole("button", { name: "Continue", exact: true }).click();
        await followLink(page, mailUrl, "signup", 1);
        const id = await identity(page, true);
        await page.goto("/#/portal/account");
        await portal.getByText("Your account", { exact: true }).waitFor();
        const support = portal.getByRole("link", { name: "Contact support" });
        await expect.poll(() => support.getAttribute("href")).toBe("mailto:noreply@127.0.0.1");
        await capture(page, "account");
        await portal.getByText("Edit", { exact: true }).first().click();
        const profile = portal.getByRole("textbox", { name: "Name", exact: true });
        expect(await profile.inputValue()).toBe("Ferry Reader");
        await profile.fill(name);
        await capture(page, "profile");
        await update(page, () => portal.getByRole("button", { name: "Save", exact: true }).click());
        await portal.getByText("Manage", { exact: true }).click();
        await expect.poll(() => toggle(fixture.site).getAttribute("aria-pressed")).toBe("false");
        expect(await toggle(digest).getAttribute("aria-pressed")).toBe("true");
        await portal.getByRole("button", { name: /Get help/ }).click();
        await portal.getByText("Check spam & promotions folders", { exact: true }).waitFor();
        expect(await portal.getByText("test@example.com", { exact: true }).count()).toBe(2);
        await capture(page, "help");
        await portal.getByRole("button", { name: "Back", exact: true }).click();
        await update(page, () => toggle(fixture.site).click());
        await expect.poll(() => toggle(fixture.site).getAttribute("aria-pressed")).toBe("true");
        await expect.poll(() => toggle(digest).getAttribute("aria-pressed")).toBe("true");
        await capture(page, "choices");
        await checkAdmin(page, true);
        await page.goto("/#/portal/account/newsletters");
        await expect.poll(() => toggle(digest).getAttribute("aria-pressed")).toBe("true");
        await update(page, () =>
          portal.getByText("Unsubscribe from all emails", { exact: true }).click(),
        );
        for (const label of [fixture.site, digest, "Comments"]) {
          await expect.poll(() => toggle(label).getAttribute("aria-pressed")).toBe("false");
        }
        await checkAdmin(page, false);
        await page.goto("/#/portal/account");
        const [logout] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === "/members/api/session/" &&
              r.request().method() === "DELETE",
          ),
          portal.getByText("Sign out", { exact: true }).click(),
        ]);
        expect(logout.status()).toBe(204);
        await page.waitForURL((url) => url.pathname === "/" && !url.hash && !url.search);
        await identity(page, false);
        await page.goto("/#/portal/signin");
        await portal.getByRole("textbox", { name: /^Email/ }).fill(fixture.email);
        await capture(page, "signin");
        await portal.getByRole("button", { name: "Continue", exact: true }).click();
        await followLink(page, mailUrl, "signin", 2);
        expect(await identity(page, true)).toBe(id);
        await page.goto("/#/portal/account/newsletters");
        for (const label of [fixture.site, digest, "Comments"]) {
          await expect.poll(() => toggle(label).getAttribute("aria-pressed")).toBe("false");
        }
        const staff = await page.request.get(admin + "users/me/");
        expect(staff.status()).toBe(200);
        expect((await staff.json()).users[0]).toMatchObject({ id: owner.id, name: fixture.name });
      },
      { port: 2416 },
    );
  },
);

test("An email link updates preferences without signing in and refuses a different viewer", async () => {
  await withMemberPublication(
    async ({ page, mailUrl, openViewer, origin }) => {
      await page.goto("/");
      await requestLink(page, "signup");
      await followLink(page, mailUrl, "signup", 1);
      const read = async () => (await page.request.get("/members/api/member/")).json();
      const account = await read();
      const url = new URL(account.unsubscribe_url);
      expect(url.origin).toBe(origin);
      url.searchParams.set("newsletter", account.newsletters[0].uuid);
      const openLink = async (viewer: Page) => {
        const portal = await localPortal(viewer);
        try {
          await viewer.goto(url.href);
        } catch {
          throw new Error("Could not open the local unsubscribe link");
        }
        return portal;
      };
      const other = await openViewer();
      await other.goto("/");
      const email = "different-reader@example.test";
      await requestLink(other, "signup", email);
      await followLink(other, mailUrl, "signup", 2, email);
      const mismatch = await openLink(other);
      await mismatch
        .getByText(/different email address than the one you are signed in with/)
        .waitFor();
      expect((await read()).newsletters).toHaveLength(1);
      await identity(other, true, email);

      const anonymous = await openViewer();
      const controls = await openLink(anonymous);
      const toggle = (label: string) =>
        controls.locator("[aria-pressed]").filter({ hasText: label });
      await expect.poll(() => toggle(fixture.site).getAttribute("aria-pressed")).toBe("false");
      await expect.poll(async () => (await read()).newsletters.length).toBe(0);
      expect(await toggle("Comments").getAttribute("aria-pressed")).toBe("true");
      await controls.getByText("Unsubscribe from all emails", { exact: true }).click();
      await expect.poll(async () => (await read()).enable_comment_notifications).toBe(false);
      await identity(anonymous, false);
      if (worker) {
        const { search, hash } = new URL(anonymous.url());
        expect(!search && !hash, "The Portal removes the signed parameters").toBe(true);
      }
    },
    { port: 2416 },
  );
});

test.runIf(worker)("Stale Portal controls cannot update or sign out the next reader", async () => {
  await withMemberPublication(async ({ page, mailUrl, openViewer }) => {
    await page.goto("/");
    await requestLink(page, "signup");
    await followLink(page, mailUrl, "signup", 1);
    const first = await identity(page, true);
    await page.goto("/#/portal/account/newsletters");
    const toggle = page.getByRole("button", { name: fixture.site, exact: true });
    await toggle.waitFor();
    const second = await openViewer();
    const email = "another-reader@example.test";
    await second.goto("/");
    await requestLink(second, "signup", email);
    await followLink(second, mailUrl, "signup", 2, email);
    // Model a sign-in in another tab while the original controls are visible.
    await page.context().addCookies(await second.context().cookies(second.url()));
    const [rejected] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "PUT" && new URL(r.url()).pathname === "/members/api/member/",
      ),
      toggle.click(),
    ]);
    expect(rejected.status()).toBe(409);
    // Check both an older tab and the current Portal's explicit single-session request.
    for (const data of [undefined, { all: false }]) {
      const staleLogout = await page.request.delete("/members/api/session/", {
        headers: { "X-Ghostflare-Member": String(first) },
        data,
      });
      expect(staleLogout.status()).toBe(409);
      await identity(page, true, email);
    }
    const result = await second.request.get("/members/api/member/");
    expect((await result.json()).newsletters.map((item: { name: string }) => item.name)).toEqual([
      fixture.site,
    ]);
  });
});

test.runIf(worker)("Admin shows subscriptions past the first 100 newsletters", async () => {
  await withMemberPublication(async ({ page, password, mailUrl }) => {
    const login = await page.request.post(admin + "session/", {
      data: { username: fixture.email, password },
    });
    expect(login.status()).toBe(201);
    const create = (name: string) =>
      page.request.post(admin + "newsletters/", {
        data: { newsletters: [{ name, subscribe_on_signup: false }] },
      });
    for (let i = 1; i <= 100; i++) {
      expect((await create("Bulletin " + i)).status()).toBe(201);
    }
    expect((await create("Bulletin 100")).status()).toBe(422);
    const directory = admin + "newsletters/?limit=all";
    const first = await (await page.request.get(directory)).json();
    expect(first.newsletters).toHaveLength(100);
    expect(first.meta.pagination).toEqual({
      page: 1,
      pages: 2,
      total: 101,
      limit: 100,
      prev: null,
      next: 2,
    });
    const second = await (await page.request.get(directory + "&page=2")).json();
    expect(second.newsletters).toMatchObject([{ name: "Bulletin 100" }]);
    expect(second.meta.pagination).toEqual({
      page: 2,
      pages: 2,
      total: 101,
      limit: 100,
      prev: 1,
      next: null,
    });
    const newsletters = [...first.newsletters, ...second.newsletters];
    expect(newsletters).toHaveLength(101);
    expect(new Set(newsletters.map((row: { id: string }) => row.id)).size).toBe(101);
    await page.goto("/");
    await requestLink(page, "signup");
    await followLink(page, mailUrl, "signup", 1);
    const save = await page.request.put("/members/api/member/", {
      data: { newsletters: [{ id: newsletters[100].id }] },
    });
    expect(save.status()).toBe(200);
    await page.goto("/ghost/#/members");
    await page.getByRole("row").filter({ hasText: fixture.email }).getByRole("link").click();
    const last = page.getByRole("switch", { name: "Subscribe to Bulletin 100", exact: true });
    await expect.poll(() => last.getAttribute("aria-checked")).toBe("true");
  });
});
