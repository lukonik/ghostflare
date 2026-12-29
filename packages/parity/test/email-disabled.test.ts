import { expect, test } from "vitest";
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
import { digest, memberMail, subscribeToDigest } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const visits = viewports.flatMap((viewport) =>
  ["ordinary", "disabled", "restore"].map((visit) => ({
    viewport,
    visit,
    scene: visit + "-" + viewport.width,
  })),
);

test.each(visits)("Account Home email delivery / $scene", async ({ viewport, visit, scene }) => {
  const disabled = visit !== "ordinary";
  const restore = visit === "restore";
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin, disableMemberEmail }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      const { uuid, newsletters, id, list } = await subscribeToDigest(staff, reader, mailUrl);
      // Ghost also mails the owner during setup. Freeze those messages before
      // changing the flag and require exactly one member link in either fixture.
      const initialMail = await memberMail(mailUrl, [readerEmail, fixture.email]);
      expect(initialMail.filter(([to, action]) => to !== fixture.email || action !== null)).toEqual(
        [[readerEmail, "signup"]],
      );
      if (disabled) await disableMemberEmail(id);

      const profilePath = "/members/api/member/";
      const remove = "DELETE " + profilePath + "suppression/";
      const writes: string[] = [];
      const sequence: string[] = [];
      reader.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith(profilePath)) sequence.push(request.method() + " " + pathname);
        if (pathname.startsWith("/members/") && !["GET", "HEAD"].includes(request.method())) {
          writes.push(request.method() + " " + pathname);
        }
      });
      await routeAssets(reader, pinnedPortal);
      await reader.bringToFront();
      const portal = portalRoot(reader);
      const manage = portal.getByRole("button").filter({ hasText: "Manage" });
      const warning =
        viewport.width === 390
          ? "You're not receiving emails"
          : "You're currently not receiving emails";

      async function capture(step: string) {
        if (changed) return;
        await reader.screenshot({
          path: "test-results/email-disabled/" + client + "-" + step + "-" + scene + ".png",
          animations: "disabled",
        });
      }

      async function verify(stage: string, suppressed: boolean) {
        expect(await identity(reader, true, readerEmail)).toBe(uuid);
        const profile = await json(
          await reader.request.get("/members/api/member/"),
          200,
          "Profile",
        );
        const directory = await list(readerEmail);
        expect(directory).toHaveLength(1);
        const [entry] = directory;
        expect(entry.id).toBe(id);
        expect(entry.subscribed).toBe(true);
        expect(profile.subscribed).toBe(false);
        for (const [source, member] of [
          ["Profile", profile],
          ["Admin", entry],
        ] as const) {
          expect(member).toMatchObject({
            uuid,
            email: readerEmail,
            status: "free",
            name: null,
            enable_comment_notifications: true,
            newsletters,
            subscriptions: [],
          });
          expect(member).not.toHaveProperty("email_disabled");
          expect
            .soft(
              changed
                ? { ...member.email_suppression, suppressed: !suppressed }
                : member.email_suppression,
              stage + " " + source,
            )
            .toEqual({ suppressed, info: null });
        }
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        const inboxes = await memberMail(mailUrl, [readerEmail, fixture.email]);
        expect.soft(changed ? [] : inboxes, stage + " mail").toEqual(initialMail);
      }

      async function home(stage: string, suppressed: boolean) {
        const description = suppressed ? warning : "Update your preferences";
        await portal.getByText("Your account", { exact: true }).waitFor();
        await portal.getByText(readerEmail, { exact: true }).waitFor();
        await manage.getByText("Emails", { exact: true }).waitFor();
        await manage.getByText("Manage", { exact: true }).waitFor();
        const visible = (await manage.innerText()).replace(/\s+/g, " ").trim();
        expect
          .soft(changed ? "Emails Manage" : visible, stage + " row")
          .toBe("Emails " + description + " Manage");
        await capture(stage);
      }

      async function choices() {
        for (const label of [fixture.site, digest, "Comments"]) {
          const selection = await portal
            .locator("[aria-pressed]")
            .filter({ hasText: label })
            .getAttribute("aria-pressed");
          expect.soft(changed ? null : selection, label).toBe(String(label !== fixture.site));
        }
      }

      await verify("before", disabled);
      await freshOpen(reader, "/#/portal/account");
      await home("initial", disabled);
      await manage.getByText("Manage", { exact: true }).click();
      const back = portal.getByRole("button", { name: "Back", exact: true });
      await back.waitFor();
      const heading = portal.getByText(/^(Emails disabled|Email preferences)$/);
      await heading.waitFor();
      const title = await heading.innerText();
      expect
        .soft(changed ? "" : title, "Manage destination")
        .toBe(disabled ? "Emails disabled" : "Email preferences");
      const action = portal.getByRole("button", { name: "Re-enable emails", exact: true });
      if (disabled) {
        const explanation =
          "You're not receiving emails because you either marked a recent message as spam, or because messages could not be delivered to your provided email address.";
        const notice = await portal.getByText(explanation, { exact: true }).isVisible();
        expect.soft(!changed && notice, "Reason for disabled email").toBe(true);
        expect.soft(!changed && (await action.isVisible()), "Re-enable label").toBe(true);
        expect(await action.isEnabled()).toBe(true);
        expect
          .soft(
            changed ? 1 : await portal.locator("[aria-pressed]").count(),
            "No preference switches",
          )
          .toBe(0);
      } else {
        await choices();
      }
      await capture("manage");
      const success = portal.getByText("You have been successfully resubscribed", {
        exact: true,
      });
      if (restore) {
        sequence.length = 0;
        const [removed, refreshed] = await Promise.all([
          reader.waitForResponse(
            (r) =>
              r.url() === origin + profilePath + "suppression/" &&
              r.request().method() === "DELETE",
          ),
          reader.waitForResponse(
            (r) => r.url() === origin + profilePath && r.request().method() === "GET",
          ),
          action.click(),
        ]);
        const request = removed.request();
        expect.soft(changed ? "{}" : request.postData(), "No replacement preferences").toBeNull();
        expect(request.headers()["content-type"]).toBeUndefined();
        if (worker) expect(request.headers()["x-ghostflare-member"]).toBe(uuid);
        expect.soft(changed ? 200 : removed.status(), "Removal status").toBe(204);
        expect(removed.headers()["content-type"]).toBeUndefined();
        expect(refreshed.status()).toBe(200);
        const profile = await refreshed.json();
        expect(profile).toMatchObject({
          uuid,
          email: readerEmail,
          newsletters,
          enable_comment_notifications: true,
        });
        expect
          .soft(changed ? null : profile.email_suppression, "Refreshed status")
          .toEqual({ suppressed: false, info: null });
        await success.waitFor();
        await portal.getByText("Email preferences", { exact: true }).waitFor();
        expect
          .soft(changed ? [] : sequence, "Restore and refresh")
          .toEqual([remove, "GET " + profilePath]);
        expect
          .soft(changed ? "" : new URL(reader.url()).hash, "Account fragment")
          .toBe("#/portal/account");
        expect
          .soft(changed ? "" : await success.innerText(), "Success notice")
          .toBe("You have been successfully resubscribed");
        const lines = await success.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return range.getClientRects().length;
        });
        expect(lines, "Delivery notice fits on one line").toBe(1);
        await choices();
        await capture("success");
        const close = portal.getByRole("button", { name: "Close notification", exact: true });
        expect.soft(!changed && (await close.isVisible()), "Dismiss notice").toBe(true);
        if (viewport.width === 1280) await close.click();
        await success.waitFor({ state: "hidden", timeout: 5000 });
        await capture("preferences");
        await verify("after restoring", false);
      }
      await back.click();
      const stillDisabled = disabled && !restore;
      await home("back", stillDisabled);
      expect(await success.isVisible()).toBe(false);
      await verify("after Back", stillDisabled);
      await freshOpen(reader, "/#/portal/account");
      await home("reopened", stillDisabled);
      await verify("reopened", stillDisabled);
      expect
        .soft(changed ? ["PUT"] : writes, restore ? "Restore once" : "Read-only visit")
        .toEqual(restore ? [remove] : []);
    },
    { port: 3015 },
  );
});

test("Single newsletter keeps its own switch beside the delivery warning", async () => {
  await withMemberPublication(
    async ({ page: staff, password, openViewer, mailUrl, origin, disableMemberEmail }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      await setMode(staff, "off");
      const reader = await openViewer();
      await reader.goto("/");
      await requestLink(reader, "signup", readerEmail);
      await followLink(reader, mailUrl, "signup", 1, readerEmail);
      const directory = await json(await staff.request.get(admin + "members/"), 200, "Directory");
      expect(directory.members).toMatchObject([{ email: readerEmail, subscribed: true }]);
      await disableMemberEmail(directory.members[0].id);
      await routeAssets(reader, pinnedPortal);
      for (const viewport of viewports) {
        await reader.setViewportSize(viewport);
        await freshOpen(reader, "/#/portal/account");
        const portal = portalRoot(reader);
        const manage = portal.getByRole("button").filter({ hasText: "Manage" });
        await manage.waitFor();
        expect(await manage.innerText()).toMatch(/You're (currently )?not receiving emails/);
        const toggle = portal.locator("[aria-pressed]").filter({ hasText: "Email newsletter" });
        await toggle.waitFor();
        const pressed = await toggle.getAttribute("aria-pressed");
        expect
          .soft(changed ? "false" : pressed, "Newsletter switch / " + viewport.width)
          .toBe("true");
        if (!changed) {
          await reader.screenshot({
            path: "test-results/email-disabled/" + client + "-single-" + viewport.width + ".png",
            animations: "disabled",
          });
        }
      }
    },
    { port: 3017 },
  );
});

test.runIf(worker)(
  "A focus refresh cannot transfer Re-enable emails to another reader",
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, openViewer, mailUrl, origin, disableMemberEmail }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        const otherEmail = "passenger@example.test";
        const first = await openViewer();
        const second = await openViewer();
        for (const [page, address, count] of [
          [first, readerEmail, 1],
          [second, otherEmail, 2],
        ] as const) {
          await page.goto("/");
          await requestLink(page, "signup", address);
          await followLink(page, mailUrl, "signup", count, address);
        }
        async function readers() {
          const result = await json(await staff.request.get(admin + "members/"), 200, "Directory");
          expect(result.members).toHaveLength(2);
          return result.members;
        }
        for (const entry of await readers()) await disableMemberEmail(entry.id);
        await first.bringToFront();
        await freshOpen(first, "/#/portal/account");
        const portal = portalRoot(first);
        await portal.getByText(readerEmail, { exact: true }).waitFor();
        await portal.getByText("Manage", { exact: true }).click();
        const action = portal.getByRole("button", { name: "Re-enable emails", exact: true });
        await action.waitFor();
        // Another tab has signed in. Both readers would see the same warning.
        await first.context().addCookies(await second.context().cookies(second.url()));
        await first.evaluate(() => window.dispatchEvent(new Event("focus")));
        await portal.getByText(otherEmail, { exact: true }).waitFor();
        expect.soft(changed || (await action.isVisible()), "Previous action dismissed").toBe(false);
        for (const entry of await readers()) expect(entry.email_suppression.suppressed).toBe(true);
      },
      { port: 3015 },
    );
  },
);
