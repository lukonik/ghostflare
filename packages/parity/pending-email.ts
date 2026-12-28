import type { Locator, Page, Response } from "playwright";
import { expect } from "vitest";
import { json, readerEmail, staffLogin } from "./comment-fixture";
import { fixture } from "./fixture";
import { admin, followLink, identity, withMemberPublication, worker } from "./member-helpers";
import { viewports } from "./newsletter-editor-helpers";
import { digest, memberMail, subscribeToDigest, watchEmailSave } from "./portal-email";
import { freshOpen, portalRoot, routeAssets } from "./portal-fixture";
import { singlePostFixture } from "./publication";

const changed = import.meta.env.MODE === "changed";
const pinnedPortal = worker ? undefined : process.env.PARITY_PORTAL_BUNDLE;
const memberPath = "/members/api/member/";
const address = "updated@example.test";
const newName = "Harbor Reader";
const confirmedText = "Success! Your email is updated.";

type Newsletter = { id: string; name: string };
type EditContext = {
  staff: Page;
  portal: Locator;
  uuid: string;
  newsletters: Newsletter[];
  capture: (step: string) => Promise<void>;
  saveEdit: (submit: Locator) => Promise<Response>;
  dismiss: (saved: Locator) => Promise<void>;
  account: (email: string, name: string | null) => Promise<void>;
};

type PendingAction =
  | { change: (context: EditContext) => Promise<Newsletter[]> }
  | { signOut: (reader: Page, uuid: string) => Promise<void> };

export function pendingEmailVisits(action: string) {
  return viewports.flatMap((viewport) =>
    ["unchanged", action].map((edit) => ({ viewport, edit, scene: edit + "-" + viewport.width })),
  );
}

export async function confirmPendingEmail(
  { viewport, edit, scene }: ReturnType<typeof pendingEmailVisits>[number],
  options: PendingAction & {
    port: number;
    folder: string;
    name?: string;
    comments?: boolean;
    entitlements?: (
      page: Page,
      stage: string,
      member?: { email: string; uuid: string },
    ) => Promise<void>;
    reopened?: (portal: Locator, editing: boolean) => Promise<void>;
  },
) {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      const { uuid, newsletters, id, list } = await subscribeToDigest(staff, reader, mailUrl);
      const editing = edit !== "unchanged" && "change" in options;
      const signingOut = edit !== "unchanged" && "signOut" in options;
      const name = editing ? (options.name ?? null) : null;
      const comments = editing ? (options.comments ?? true) : true;
      let choices = newsletters;
      const delivery = [
        [readerEmail, "signup"],
        [address, "updateEmail"],
      ];

      async function check(stage: "before" | "pending" | "ready" | "guest" | "confirmed") {
        const email = stage === "confirmed" ? address : readerEmail;
        const other = email === address ? readerEmail : address;
        const saved = stage === "ready" || stage === "confirmed";
        const expected = {
          uuid,
          email,
          status: "free",
          newsletters: choices,
          name: saved ? name : null,
          enable_comment_notifications: saved ? comments : true,
        };
        if (stage === "guest") {
          await identity(reader, false);
        } else {
          expect(await identity(reader, true, email)).toBe(uuid);
          const profile = await json(await reader.request.get(memberPath), 200, "Reader profile");
          expect(profile).toMatchObject({ ...expected, paid: false, subscriptions: [] });
          if (saved) {
            expect.soft(changed ? other : profile.email, stage + " email").toBe(email);
            expect
              .soft(changed ? (name ? null : newName) : profile.name, stage + " name")
              .toBe(name);
          }
        }
        if (options.entitlements) {
          await options.entitlements(
            reader,
            stage,
            stage === "guest" ? undefined : { email, uuid },
          );
          await options.entitlements(staff, "owner " + stage);
        }
        const members = await list(email);
        expect(members).toMatchObject([{ ...expected, id }]);
        if (stage === "guest") {
          expect
            .soft(changed ? other : members[0].email, "Admin address after sign-out")
            .toBe(email);
        }
        expect(await list(other)).toEqual([]);
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        const mail = await memberMail(mailUrl, [readerEmail, address]);
        expect
          .soft(
            changed && (saved || stage === "guest") ? mail.slice(0, 1) : mail,
            stage + " inboxes",
          )
          .toEqual(stage === "before" ? delivery.slice(0, 1) : delivery);
      }

      await routeAssets(reader, pinnedPortal);
      const portal = portalRoot(reader);
      const home = portal.getByText("Your account", { exact: true });
      const editButton = portal.getByRole("button").filter({ hasText: "Edit" });
      const emailField = portal.getByRole("textbox", { name: "Email", exact: true });
      const nameField = portal.getByRole("textbox", { name: "Name", exact: true });
      async function capture(step: string) {
        if (changed) return;
        await reader.screenshot({
          path:
            "test-results/" +
            options.folder +
            "/" +
            (worker ? "worker-" : pinnedPortal ? "pin-" : "ghost-") +
            step +
            "-" +
            scene +
            ".png",
          animations: "disabled",
        });
      }
      async function account(email: string, expectedName: string | null) {
        await home.waitFor();
        await portal.getByText(email, { exact: true }).waitFor();
        // Both clients identify as 2.72.0. The source build labels this row
        // Account even when the packaged client shows the saved name.
        const label = pinnedPortal ? "Account" : (expectedName ?? "Account");
        await editButton.getByText(label, { exact: true }).waitFor();
      }

      await check("before");
      await freshOpen(reader, "/#/portal/account");
      await reader.bringToFront();
      await account(readerEmail, null);
      await editButton.click();
      await emailField.fill(address);
      const { save, requests } = watchEmailSave(reader);
      const notice = await save(address, scene);
      await capture("pending");
      await check("pending");
      await notice.waitFor({ state: "hidden" });
      if (editing) {
        async function saveEdit(submit: Locator) {
          const [result] = await Promise.all([
            reader.waitForResponse(
              (r) => r.url() === origin + memberPath && r.request().method() === "PUT",
            ),
            submit.click(),
          ]);
          expect(result.status()).toBe(200);
          if (worker) expect(result.request().headers()["x-ghostflare-member"]).toBe(uuid);
          return result;
        }
        async function dismiss(saved: Locator) {
          const close = portal.getByRole("button", { name: "Close notification", exact: true });
          expect.soft(!changed && (await close.isVisible()), "Edit notice close").toBe(true);
          if (viewport.width === 1280) {
            await close.click();
            await saved.waitFor({ state: "hidden", timeout: 1000 });
          } else {
            await saved.waitFor({ state: "hidden", timeout: 5000 });
          }
        }
        choices = await options.change({
          staff,
          portal,
          uuid,
          newsletters,
          capture,
          account,
          saveEdit,
          dismiss,
        });
      }
      await account(readerEmail, name);
      await capture("ready");
      await check("ready");
      if (signingOut) {
        await options.signOut(reader, uuid);
        await capture("guest");
        await check("guest");
      }

      const [response] = await Promise.all([
        reader.waitForResponse(
          (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
        ),
        followLink(reader, mailUrl, "updateEmail", 2, address),
      ]);
      expect.soft(changed ? 400 : response.status(), "Confirmation redirect").toBe(302);
      const redirect = new URL(response.headers().location, origin);
      const landing = new URL(reader.url());
      expect(redirect.href === landing.href, "Follow the confirmation redirect directly").toBe(
        true,
      );
      expect
        .soft(
          !changed &&
            landing.origin === origin &&
            landing.pathname === "/" &&
            !landing.hash &&
            landing.searchParams.size === 2,
          "Confirmation landing",
        )
        .toBe(true);
      const success = (
        worker ? reader : reader.frameLocator('iframe[title="portal-notification"]')
      ).getByText(confirmedText, { exact: true });
      await success.waitFor();
      expect
        .soft(changed ? "" : await success.innerText(), "Confirmation notice")
        .toBe(confirmedText);
      await capture("success");
      await success.waitFor({ state: "hidden" });
      await freshOpen(reader, "/#/portal/account");
      await account(address, name);
      if (name) {
        const shown = await editButton.getByText(name, { exact: true }).isVisible();
        expect.soft(changed ? !shown : shown, "Name on Account Home").toBe(!pinnedPortal);
      }
      await capture("confirmed");
      await check("confirmed");
      await editButton.click();
      expect
        .soft(changed ? readerEmail : await emailField.inputValue(), "Reopened email")
        .toBe(address);
      expect
        .soft(changed ? "Lost name" : await nameField.inputValue(), "Reopened name")
        .toBe(name ?? "");
      await capture("reopened");
      await portal.getByRole("button", { name: "Back", exact: true }).click();
      await portal.getByText("Manage", { exact: true }).click();
      for (const title of [fixture.site, digest]) {
        const choice = portal.locator("[aria-pressed]").filter({ hasText: title });
        const selected = await choice.getAttribute("aria-pressed");
        expect
          .soft(changed ? String(selected !== "true") : selected, title)
          .toBe(String(choices.some((item) => item.name === title)));
      }
      if (options.comments !== undefined) {
        const toggle = portal.locator("[aria-pressed]").filter({ hasText: "Comments" });
        const selected = await toggle.getAttribute("aria-pressed");
        expect
          .soft(changed ? String(selected !== "true") : selected, "Reopened Comments")
          .toBe(String(comments));
      }
      await options.reopened?.(portal, editing);
      await capture("choices");
      const writes = requests.filter((r) => !r.startsWith("GET "));
      expect
        .soft(changed ? [] : writes, "Only the original email request")
        .toEqual([
          "PUT " + memberPath,
          "POST " + memberPath + "email/",
          ...(editing ? ["PUT " + memberPath] : []),
          ...(signingOut ? ["DELETE /members/api/session/"] : []),
        ]);
    },
    { port: options.port },
  );
}
