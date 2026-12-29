import { assert, expect, test } from "vitest";
import { json, readerEmail, setMode, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { memberMail } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const visits = viewports.flatMap((viewport) =>
  [false, true].map((disabled) => ({
    viewport,
    disabled,
    scene: (disabled ? "disabled-" : "ordinary-") + viewport.width,
  })),
);

test.each(visits)("Single newsletter help / $scene", async ({ viewport, disabled, scene }) => {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin, disableMemberEmail }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      await setMode(staff, "off");
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      await reader.goto("/");
      await requestLink(reader, "signup", readerEmail);
      await followLink(reader, mailUrl, "signup", 1, readerEmail);
      const uuid = await identity(reader, true, readerEmail);
      assert(uuid);
      async function directory() {
        const result = await json(await staff.request.get(admin + "members/"), 200, "Directory");
        expect(result.members).toHaveLength(1);
        return result.members[0];
      }
      const initial = await directory();
      expect(initial).toMatchObject({
        uuid,
        email: readerEmail,
        subscribed: true,
        newsletters: [{ name: fixture.site }],
        email_suppression: { suppressed: false, info: null },
      });
      const id = initial.id;
      const newsletters = [{ id: initial.newsletters[0].id, name: fixture.site }];
      assert(id && newsletters[0].id);
      const mail = () => memberMail(mailUrl, [readerEmail, fixture.email]);
      const initialMail = await mail();
      expect(initialMail.filter(([to, action]) => to !== fixture.email || action !== null)).toEqual(
        [[readerEmail, "signup"]],
      );
      if (disabled) await disableMemberEmail(id);

      const writes: string[] = [];
      reader.on("request", (req) => {
        const { pathname } = new URL(req.url());
        if (pathname.startsWith("/members/") && !["GET", "HEAD"].includes(req.method()))
          writes.push(req.method() + " " + pathname);
      });
      await routeAssets(reader, pinnedPortal);
      await reader.bringToFront();
      const portal = portalRoot(reader);
      const toggle = portal.locator("[aria-pressed]").filter({ hasText: "Email newsletter" });
      const shortcut = portal.getByRole("button", { name: "Not receiving emails?", exact: true });
      const back = portal.getByRole("button", { name: "Back", exact: true });
      const title = portal.getByText("Help! I'm not receiving emails", { exact: true });
      const warning =
        viewport.width === 390
          ? "You're not receiving emails"
          : "You're currently not receiving emails";

      async function capture(step: string) {
        if (changed) return;
        await portal.evaluate((el) => el.ownerDocument.fonts.ready.then(() => true));
        await reader.screenshot({
          path: "test-results/newsletter-help/" + client + "-" + step + "-" + scene + ".png",
          animations: "disabled",
        });
      }
      async function verify(stage: string) {
        expect(await identity(reader, true, readerEmail)).toBe(uuid);
        const profile = await json(await reader.request.get("/members/api/member/"), 200, "Member");
        const entry = await directory();
        expect(entry).toMatchObject({ id, subscribed: true });
        expect(profile.subscribed).toBe(false);
        for (const [source, member] of [
          ["Member", profile],
          ["Admin", entry],
        ] as const) {
          expect(member).toMatchObject({
            uuid,
            email: readerEmail,
            name: null,
            status: "free",
            subscriptions: [],
            newsletters,
            enable_comment_notifications: true,
          });
          expect
            .soft(changed ? null : member.email_suppression, stage + " " + source)
            .toEqual({ suppressed: disabled, info: null });
        }
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        const inboxes = await mail();
        expect.soft(changed ? [] : inboxes, stage + " inboxes").toEqual(initialMail);
      }

      async function home(stage: string) {
        await portal.getByText("Your account", { exact: true }).waitFor();
        await portal.getByText(readerEmail, { exact: true }).waitFor();
        await toggle.waitFor();
        expect(await title.isVisible()).toBe(false);
        expect
          .soft(changed ? "false" : await toggle.getAttribute("aria-pressed"), stage + " switch")
          .toBe("true");
        expect(await toggle.innerText()).toMatch(/\bSubscribed\b/);
        const manage = portal.getByRole("button").filter({ hasText: "Manage" });
        const descriptions = await manage.allInnerTexts();
        expect
          .soft(
            changed ? ["changed"] : descriptions.map((text) => text.replace(/\s+/g, " ").trim()),
            stage + " warning",
          )
          .toEqual(disabled ? ["Emails " + warning + " Manage"] : []);
        const offered = await shortcut.isVisible();
        expect.soft(changed ? false : offered, stage + " shortcut").toBe(true);
        await capture(stage);
        assert(offered, "Missing newsletter help");
      }

      await verify("before");
      await freshOpen(reader, "/#/portal/account");
      await home("initial");
      for (const input of ["click", viewport.width === 1280 ? "Enter" : "Space"]) {
        if (input === "click") await shortcut.click();
        else {
          await toggle.focus();
          await reader.keyboard.press("Tab");
          expect(
            await shortcut.evaluate((el) => el.ownerDocument.activeElement === el),
            "Tab from the newsletter switch",
          ).toBe(true);
          await reader.keyboard.press(input);
        }
        await back.waitFor();
        expect.soft(!changed && (await title.isVisible()), input + " help").toBe(true);
        const address = portal
          .getByText("Verify your email address is correct", { exact: true })
          .locator("xpath=following-sibling::*[1]")
          .locator("strong");
        expect.soft(changed ? "" : await address.innerText(), input + " address").toBe(readerEmail);
        expect
          .soft(changed ? "" : new URL(reader.url()).hash, input + " fragment")
          .toBe("#/portal/account");
        await capture("help-" + input);
        if (input !== "click") {
          const outline = await portal.evaluate((el) => {
            const active = el.ownerDocument.activeElement;
            return active && getComputedStyle(active).outlineStyle;
          });
          expect.soft(outline, "No ring around the entire help page").toBe("none");
          await reader.keyboard.press("Tab");
          expect(
            await back.evaluate(
              (el) => el.ownerDocument.activeElement === el && el.matches(":focus-visible"),
            ),
            "First Tab in help reaches Back",
          ).toBe(true);
        }
        await back.click();
        await home("back-" + input);
        await verify("after " + input);
      }
      await freshOpen(reader, "/#/portal/account");
      await home("reopened");
      await verify("reopened");
      expect.soft(changed ? ["PUT"] : writes, "Read-only help").toEqual([]);
    },
    { port: 3019 },
  );
});
