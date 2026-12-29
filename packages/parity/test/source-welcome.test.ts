import { assert, expect, test } from "vitest";
import { json, readerEmail, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, identity, signOut, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { submitSignInCode } from "../portal-code";
import { memberMail, subscribeToDigest } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const memberPath = "/members/api/member/";
const sendPath = "/members/api/send-magic-link/";
const cases = viewports.flatMap((viewport) =>
  ["close", "expire"].map((via) => ({ viewport, via, scene: via + "-" + viewport.width })),
);

test.each(cases)("Direct sign-in on Source / $scene", async ({ viewport, via, scene }) => {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      const { uuid, newsletters, id, list } = await subscribeToDigest(staff, reader, mailUrl);
      const mail = () => memberMail(mailUrl, [readerEmail, fixture.email]);
      const initialMail = await mail();
      expect(initialMail.filter(([to, action]) => to !== fixture.email || action !== null)).toEqual(
        [[readerEmail, "signup"]],
      );
      const delivery = [...initialMail, [readerEmail, "signin"]];
      const expected = {
        uuid,
        email: readerEmail,
        name: null,
        status: "free",
        subscriptions: [],
        newsletters,
        enable_comment_notifications: true,
        email_suppression: { suppressed: false, info: null },
      };
      async function check(step: string, signedIn: boolean, requested: boolean) {
        if (signedIn) {
          expect(await identity(reader, true, readerEmail)).toBe(uuid);
          const profile = await json(await reader.request.get(memberPath), 200, "Reader profile");
          expect(profile).toMatchObject({ ...expected, paid: false, subscribed: false });
          expect
            .soft(changed ? [] : profile.newsletters, step + " selection")
            .toMatchObject(newsletters);
        } else {
          await identity(reader, false);
        }
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        expect(await list(readerEmail)).toMatchObject([{ ...expected, id, subscribed: true }]);
        const inboxes = await mail();
        expect
          .soft(changed ? [] : inboxes, step + " inboxes")
          .toEqual(requested ? delivery : initialMail);
      }
      async function capture(step: string) {
        if (!changed)
          await reader.screenshot({
            animations: step === "welcome" ? "allow" : "disabled",
            path: "test-results/source-welcome/" + client + "-" + step + "-" + scene + ".png",
          });
      }
      await check("Before sign-out", true, false);
      await signOut(reader);
      await check("Signed out", false, false);
      const requests: string[] = [];
      const profiles: number[] = [];
      let landings = 0;
      reader.on("request", (req) => {
        const url = new URL(req.url());
        if (url.origin !== origin) return;
        if (url.pathname === "/" && req.isNavigationRequest() && req.frame() === reader.mainFrame())
          landings++;
        if (url.pathname === "/members/" || !["GET", "HEAD", "OPTIONS"].includes(req.method()))
          requests.push(req.method() + " " + url.pathname);
      });
      reader.on("response", (res) => {
        if (res.url() === origin + memberPath) profiles.push(res.status());
      });
      await routeAssets(reader, pinnedPortal);
      await reader.bringToFront();
      await freshOpen(reader, "/#/portal/signin");
      const portal = portalRoot(reader);
      await portal.getByRole("textbox", { name: /^Email/ }).fill(readerEmail);
      const [sent] = await Promise.all([
        reader.waitForResponse(
          (r) => r.url() === origin + sendPath && r.request().method() === "POST",
        ),
        portal.getByRole("button", { name: "Continue", exact: true }).click(),
      ]);
      expect(sent.status()).toBe(201);
      const input = sent.request().postDataJSON();
      expect([input.email, input.emailType]).toEqual([readerEmail, "signin"]);
      const exchange = await submitSignInCode(reader, mailUrl, readerEmail, sent, "/", {
        beforeEntry: () => check("Before entry", false, true),
      });
      assert(exchange);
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
      const notice = worker
        ? reader.locator(".member-email-notice")
        : reader
            .frameLocator('iframe[title="portal-notification"]')
            .locator(".gh-portal-notification");
      const close = worker
        ? notice.getByRole("button", { name: "Close notification", exact: true })
        : notice.locator('.gh-portal-notification-closeicon[alt="Close"]');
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
      expect
        .soft(changed ? "" : await message.innerText(), "Welcome text")
        .toBe("Welcome back!\nYou've successfully signed in.");
      const title = message.locator("strong");
      expect(await title.innerText()).toBe("Welcome back!");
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
      expect(landings).toBe(2);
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
      expect.soft(changed ? 3 : landings, "Clean up in place").toBe(2);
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
      await check("After dismissal", true, true);
      if (!worker) await expect.poll(() => profiles.length).toBe(3);
      expect
        .soft(changed ? [] : profiles, "Profile reads through dismissal")
        .toEqual(worker ? [204] : [204, 200, 200]);
      await account();
      await capture("dismissed");
      const reload = await reader.reload();
      expect(reload?.status()).toBe(200);
      await check("Reload", true, true);
      await account();
      await capture("reload");
      if (!worker) await expect.poll(() => profiles.length).toBe(4);
      expect(landings).toBe(3);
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
    },
    { port: 3035 },
  );
});
