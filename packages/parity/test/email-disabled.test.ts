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
  [false, true].map((disabled) => ({
    viewport,
    disabled,
    scene: (disabled ? "disabled-" : "ordinary-") + viewport.width,
  })),
);

test.each(visits)("Account Home email delivery / $scene", async ({ viewport, disabled, scene }) => {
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

      const writes: string[] = [];
      reader.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/members/") && !["GET", "HEAD"].includes(request.method())) {
          writes.push(request.method() + " " + pathname);
        }
      });
      await routeAssets(reader, pinnedPortal);
      await reader.bringToFront();
      const portal = portalRoot(reader);
      const manage = portal.getByRole("button").filter({ hasText: "Manage" });
      const description = disabled
        ? viewport.width === 390
          ? "You're not receiving emails"
          : "You're currently not receiving emails"
        : "Update your preferences";

      async function capture(step: string) {
        if (changed) return;
        await reader.screenshot({
          path: "test-results/email-disabled/" + client + "-" + step + "-" + scene + ".png",
          animations: "disabled",
        });
      }

      async function verify(stage: string) {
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
                ? { ...member.email_suppression, suppressed: !disabled }
                : member.email_suppression,
              stage + " " + source,
            )
            .toEqual({ suppressed: disabled, info: null });
        }
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        const inboxes = await memberMail(mailUrl, [readerEmail, fixture.email]);
        expect.soft(changed ? [] : inboxes, stage + " mail").toEqual(initialMail);
      }

      async function home(stage: string) {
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

      await verify("before");
      await freshOpen(reader, "/#/portal/account");
      await home("initial");
      await manage.getByText("Manage", { exact: true }).click();
      const back = portal.getByRole("button", { name: "Back", exact: true });
      await back.waitFor();
      const heading = portal.getByText(/^(Emails disabled|Email preferences)$/);
      await heading.waitFor();
      const title = await heading.innerText();
      expect
        .soft(changed ? "" : title, "Manage destination")
        .toBe(disabled ? "Emails disabled" : "Email preferences");
      if (disabled) {
        const explanation =
          "You're not receiving emails because you either marked a recent message as spam, or because messages could not be delivered to your provided email address.";
        const notice = await portal.getByText(explanation, { exact: true }).isVisible();
        expect.soft(!changed && notice, "Reason for disabled email").toBe(true);
        const action = portal.getByRole("button", { name: "Re-enable emails", exact: true });
        expect.soft(!changed && (await action.isVisible()), "Re-enable label").toBe(true);
        // Removal is a separate write. Keep its unavailable state explicit.
        if (title === "Emails disabled") expect(await action.isEnabled()).toBe(!worker);
        expect
          .soft(
            changed ? 1 : await portal.locator("[aria-pressed]").count(),
            "No preference switches",
          )
          .toBe(0);
      } else {
        for (const label of [fixture.site, digest, "Comments"]) {
          const selection = await portal
            .locator("[aria-pressed]")
            .filter({ hasText: label })
            .getAttribute("aria-pressed");
          expect.soft(changed ? null : selection, label).toBe(String(label !== fixture.site));
        }
      }
      await capture("manage");
      await back.click();
      await home("back");
      await verify("after Back");
      await freshOpen(reader, "/#/portal/account");
      await home("reopened");
      await verify("reopened");
      expect.soft(changed ? ["PUT"] : writes, "Read-only visit").toEqual([]);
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
