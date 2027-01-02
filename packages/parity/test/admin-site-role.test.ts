import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { json, setupDiscussion, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { securePublication } from "../secure-publication";

const mode = import.meta.env.MODE;
const preview = 'iframe[title="Site preview"]';
type Role = "Owner" | "Administrator" | "Contributor";
type Site = Awaited<ReturnType<typeof securePublication>>;

async function staff(site: Site, owner: Page, role: Role) {
  const page = role === "Owner" ? owner : await site.viewer();
  const email = role === "Owner" ? fixture.email : role.toLowerCase() + "@example.test";
  if (role !== "Owner") {
    const { roles } = await json(
      await owner.request.get(admin + "roles/?permissions=assign"),
      200,
      "Staff roles",
    );
    const assigned = roles.find((entry: { name: string }) => entry.name === role);
    assert(assigned, role);
    const invite = await owner.request.post(admin + "invites/", {
      data: { invites: [{ email, role_id: assigned.id }] },
    });
    expect(invite.status(), role + " invitation").toBe(201);
    const messages: { to: string; invitationLink?: string }[] = await (
      await fetch(site.mailUrl)
    ).json();
    const link = messages.find((message) => message.to === email)?.invitationLink;
    assert(link && new URL(link).origin === site.origin, "Local invitation");
    const token = decodeURIComponent(new URL(link).pathname.split("/")[3]);
    const password = randomUUID();
    const accept = await page.request.post(admin + "authentication/invitation/", {
      data: { invitation: [{ token, name: "Harbor " + role, email, password }] },
    });
    expect(accept.status(), role + " acceptance").toBe(200);
    await staffLogin(page, email, password);
  }
  const me = await json(await page.request.get(admin + "users/me/?include=roles"), 200, role);
  expect(me.users).toEqual([
    expect.objectContaining({ email, roles: [expect.objectContaining({ name: role })] }),
  ]);
  return page;
}

test.each([
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
])("Staff Site controls and direct access at $width", async (viewport) => {
  await using site = await securePublication(28644);
  const owner = await site.viewer();
  const password = randomUUID();
  const setup = await owner.request.post(admin + "authentication/setup/", {
    data: {
      setup: [{ email: fixture.email, name: fixture.name, password, blogTitle: fixture.site }],
    },
  });
  expect(setup.status()).toBe(201);
  await setupDiscussion(owner, site.origin, password);
  const phone = viewport.width === 390;
  for (const role of ["Owner", "Administrator", "Contributor"] as const) {
    const page = await staff(site, owner, role);
    await page.setViewportSize(viewport);
    const contributor = role === "Contributor";
    const posts = page
      .getByTestId("posts-page")
      .getByRole("heading", { name: "Posts", exact: true });
    const trigger = page.getByRole("button", { name: "Toggle Sidebar", exact: true });
    const view = page.getByRole("link", { name: "View site", exact: true });
    const external = page.getByRole("link", { name: "View site in new tab", exact: true });
    const frame = page.locator(preview);
    const opened: Page[] = [];
    page.context().on("page", (tab) => opened.push(tab));
    await page.goto("/ghost/#/posts");
    await posts.waitFor();
    if (!contributor)
      await page
        .getByTestId("post-list-item-link")
        .getByText(fixture.title, { exact: true })
        .waitFor();
    const drawer = phone && (!contributor || worker);
    const toggle = drawer ? await trigger.elementHandle() : null;
    async function scene(name: string, hash: string, drawer: boolean) {
      const focus = await page.evaluate(() => {
        const active = document.activeElement;
        return [active?.tagName, active?.getAttribute("aria-label"), active?.getAttribute("href")];
      });
      const state = {
        route: new URL(page.url()).hash,
        focus,
        drawer: (await toggle?.getAttribute("aria-expanded")) === "true",
        frame: await frame.isVisible(),
        posts: await posts.isVisible(),
      };
      expect(page.url()).toBe(site.origin + "/ghost/" + hash);
      expect(state.drawer, name + " drawer").toBe(drawer);
      expect(page.context().pages()).toHaveLength(1);
      expect(opened).toHaveLength(0);
      if (!mode.startsWith("changed-")) {
        await page.screenshot({
          path: `test-results/admin-site-role/${worker ? "worker" : "ghost"}-${role}-${viewport.width}-${name}.png`,
          animations: "disabled",
        });
      }
      return state;
    }

    if (contributor && !worker) expect(await trigger.count()).toBe(0);
    if (drawer) {
      await view.waitFor({ state: "hidden" });
      await scene("closed", "#/posts", false);
      await trigger.click();
    }
    if (contributor && !worker) await page.getByLabel("Open user menu").waitFor();
    else await view.waitFor();
    const ready = await scene("posts", "#/posts", drawer);
    expect(ready.frame).toBe(false);
    // The Worker leaves the background list in the accessibility tree under the phone drawer.
    expect(ready.posts).toBe(!drawer || worker);
    if (mode === "strict" && drawer && !contributor) {
      expect.soft(ready.posts, role + " Posts exposed behind drawer").toBe(false);
    }
    const primary = page.locator('a[href="#/site"]:visible');
    const offered = await primary.count();
    expect(
      mode === "changed-visibility" && contributor ? offered + 1 : offered,
      role + " internal View site links",
    ).toBe(contributor ? 0 : 1);
    expect(await external.count()).toBe(contributor ? 0 : 1);
    if (contributor && !worker) {
      expect(await view.count()).toBe(0);
      await page.getByLabel("Open user menu").click();
      const item = page.getByRole("menuitem", { name: "View site", exact: true });
      await item.waitFor();
      await scene("menu", "#/posts", drawer);
      expect(await item.getAttribute("target")).toBe("_blank");
      expect(await item.evaluate((link: HTMLAnchorElement) => link.href)).toBe(
        site.origin + "/?admin=1",
      );
      await page.keyboard.press("Escape");
      await item.waitFor({ state: "hidden" });
    } else if (contributor) {
      if (mode === "strict")
        expect.soft(await view.count(), "Contributor sidebar View site").toBe(0);
      expect(await view.getAttribute("target")).toBe("_blank");
      expect(await view.evaluate((link: HTMLAnchorElement) => link.href)).toBe(site.origin + "/");
    } else {
      expect(await view.getAttribute("href")).toBe("#/site");
      expect(await external.getAttribute("target")).toBe("_blank");
      expect(await external.evaluate((link: HTMLAnchorElement) => link.href)).toBe(
        site.origin + "/?admin=1",
      );
    }

    async function visit(action: "internal" | "direct") {
      if (action === "internal") {
        await view.focus();
        expect(await view.evaluate((link) => link === document.activeElement)).toBe(true);
        await page.keyboard.press("Enter");
      } else {
        await page.evaluate(() => {
          location.hash = "#/site";
        });
      }
      await page.waitForURL("**/ghost/#/site");
      // The Worker keeps the Site hash but renders Posts for the Contributor.
      // Measure it separately, then compare with Ghost's real preview in strict mode.
      const fallback = contributor && worker;
      if (fallback) {
        await posts.waitFor();
        await page.getByRole("heading", { name: "Start creating content.", exact: true }).waitFor();
      } else {
        // Ghost view-site.acceptance.test.tsx loads the actual home with the toolbar disabled.
        await page
          .frameLocator(preview)
          .getByText(fixture.title, { exact: true })
          .first()
          .waitFor();
        const url = new URL(
          await frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.location.href),
        );
        expect(url.origin + url.pathname).toBe(site.origin + "/");
        expect(url.searchParams.get("admin")).toBe("1");
        expect(url.searchParams.get("admin_toolbar")).toBe("0");
        expect(url.searchParams.get("v")).toMatch(/^\d+$/);
      }
      if (phone) await view.waitFor({ state: "hidden" });
      const current = await scene(action, "#/site", false);
      expect(current.frame).toBe(!fallback);
      expect(current.posts).toBe(fallback);
      if (fallback) expect(await page.getByRole("alert").count()).toBe(0);
      if (mode === "strict" && contributor) {
        expect.soft(current.frame, "Contributor direct Site preview").toBe(true);
        expect.soft(current.posts, "Contributor Posts on the Site route").toBe(false);
      }
      if (action === "internal" && !phone)
        expect(await view.getAttribute("aria-current")).toBe("page");
      await page.goBack();
      await posts.waitFor();
      if (phone) await view.waitFor({ state: "hidden" });
      const back = await scene(action + "-back", "#/posts", false);
      expect(back.frame).toBe(false);
      expect(back.posts).toBe(true);
      expect(
        mode === "changed-navigation" && role === "Administrator" && action === "internal"
          ? "#/other"
          : back.route,
        role + " Back from " + action,
      ).toBe("#/posts");
      let focus = phone ? ["BODY", null, null] : ["A", null, "#/site"];
      if (contributor) {
        // Escape restores the menu button in Ghost. The Worker closes the phone drawer
        // on its trigger and has no floating Contributor menu on desktop.
        focus = ["BUTTON", "Open user menu", null];
        if (worker && mode !== "strict") {
          focus = phone ? ["BUTTON", "Toggle Sidebar", null] : ["BODY", null, null];
        }
      }
      expect.soft(current.focus, role + " " + action + " focus").toEqual(focus);
      expect.soft(back.focus, role + " " + action + " Back focus").toEqual(focus);
    }
    if (offered) await visit("internal");
    else if (drawer) {
      await page.getByRole("button", { name: "Close Sidebar", exact: true }).click();
      await view.waitFor({ state: "hidden" });
    }
    await visit("direct");
  }
});
