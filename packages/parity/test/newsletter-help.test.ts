import type { Locator } from "playwright";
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
const directHelp = "#/portal/account/newsletters/help";

function focused(control: Locator) {
  return control.evaluate(
    (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus-visible"),
  );
}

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
        const { origin: requestOrigin, pathname } = new URL(req.url());
        if (requestOrigin === origin && !["GET", "HEAD", "OPTIONS"].includes(req.method()))
          writes.push(req.method() + " " + pathname);
      });
      await routeAssets(reader, pinnedPortal);
      await reader.bringToFront();
      const portal = portalRoot(reader);
      const toggle = portal.locator("[aria-pressed]").filter({ hasText: "Email newsletter" });
      const shortcut = portal.getByRole("button", { name: "Not receiving emails?", exact: true });
      const back = portal.getByRole("button", { name: "Back", exact: true });
      const close = portal.getByRole("button", { name: "Close popup", exact: true });
      const settings = portal.getByRole("button", { name: "account settings area", exact: true });
      const support = portal.locator('a[href^="mailto:"]');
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
        expect(new URL(reader.url()).hash, stage + " account fragment").toBe("#/portal/account");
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

      async function checkHelp(input: string, fragment: string) {
        await title.waitFor();
        expect.soft(!changed && (await title.isVisible()), input + " help").toBe(true);
        expect.soft(changed ? "" : new URL(reader.url()).hash, input + " fragment").toBe(fragment);
        const instruction = (label: string) =>
          portal.getByText(label, { exact: true }).locator("xpath=following-sibling::*[1]");
        const address = instruction("Verify your email address is correct").locator("strong");
        expect.soft(changed ? "" : await address.innerText(), input + " address").toBe(readerEmail);
        const recipient = "noreply@" + new URL(origin).hostname;
        const sender = "test@example.com";
        for (const [heading, expected] of [
          [
            "Help! I'm not receiving emails",
            "If you're not receiving the email newsletter you've subscribed to, here are a few things to check.",
          ],
          [
            "Check spam & promotions folders",
            'Make sure emails aren\'t accidentally ending up in the Spam or Promotions folders of your inbox. If they are, click on "Mark as not spam" and/or "Move to inbox".',
          ],
          [
            "Create a new contact",
            `In your email client add ${sender} to your contacts list. This signals to your mail provider that emails sent from this address should be trusted.`,
          ],
          [
            "Check with your mail provider",
            `If you have a corporate or government email account, reach out to your IT department and ask them to allow emails to be received from ${sender}`,
          ],
          [
            "Get in touch for help",
            `If you've completed all these checks and you're still not receiving emails, you can reach out to get support by contacting ${recipient}.`,
          ],
        ] as const) {
          const text = (await instruction(heading).innerText()).replace(/\s+/g, " ").trim();
          expect.soft(changed ? "" : text, input + " " + heading).toBe(expected);
        }
        expect.soft(changed ? "" : await support.innerText(), input + " recipient").toBe(recipient);
        expect
          .soft(changed ? "" : await support.getAttribute("href"), input + " destination")
          .toBe("mailto:" + recipient);
        expect(await settings.isEnabled()).toBe(true);
        expect(await close.isVisible()).toBe(true);
        expect(await close.isEnabled()).toBe(true);
      }

      await verify("before");
      await freshOpen(reader, "/" + directHelp);
      await checkHelp("direct", directHelp);
      expect.soft(changed ? 1 : await back.count(), "Direct help has no Back").toBe(0);
      const initialFocus = await portal.evaluate((el) => {
        const active = document.activeElement;
        if (!document.hasFocus() || !el.contains(active)) return "outside";
        if (active?.matches("a,button,input,select,textarea")) return "control";
        return "container";
      });
      // Ghost leaves initial phone focus on Source. The native dialog takes focus at both widths.
      const outside = !worker && viewport.width === 390;
      expect
        .soft(changed ? "control" : initialFocus, "Initial help focus")
        .toBe(outside ? "outside" : "container");
      const heading = await title.evaluate(async (el) => {
        await document.fonts.ready;
        if (!(el instanceof HTMLElement)) throw new Error("Expected a help heading");
        return {
          width: el.offsetWidth,
          lines: Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight)),
        };
      });
      const phone = viewport.width === 390;
      expect.soft(changed ? 0 : heading.width, "Help reading width").toBe(phone ? 334 : 504);
      expect.soft(changed ? 0 : heading.lines, "Help title lines").toBe(phone ? 2 : 1);
      async function supportFits() {
        const box = await support.boundingBox();
        return (
          !!box &&
          box.x >= 0 &&
          box.x + box.width <= viewport.width &&
          box.y >= 0 &&
          box.y + box.height <= viewport.height
        );
      }
      expect.soft(changed ? phone : await supportFits(), "Initial support visibility").toBe(!phone);
      await capture("direct");
      for (let i = 0; i < (outside ? 24 : 1); i++) {
        await reader.keyboard.press("Tab");
        if (
          await portal.evaluate(
            (el) =>
              document.hasFocus() &&
              el.contains(document.activeElement) &&
              document.activeElement?.matches("a,button,input,select,textarea"),
          )
        )
          break;
      }
      expect(await focused(close), "First direct help action").toBe(true);
      await capture("direct-close");
      for (const [key, action] of [
        ["Tab", settings],
        ["Tab", support],
        ["Shift+Tab", settings],
        ["Shift+Tab", close],
      ] as const) {
        await reader.keyboard.press(key);
        expect(await focused(action), key + " in direct help").toBe(true);
        if (action === support) {
          await expect.poll(supportFits, { message: "Focused support fits" }).toBe(true);
          await capture("direct-support");
        }
      }
      await reader.keyboard.press("Enter");
      await portal.waitFor({ state: "hidden" });
      expect.soft(changed ? directHelp : new URL(reader.url()).hash, "Dismissed help").toBe("");
      await verify("dismissed");
      await freshOpen(reader, "/#/portal/account");
      await home("initial");
      await verify("after direct help");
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
        await checkHelp(input, "#/portal/account");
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
