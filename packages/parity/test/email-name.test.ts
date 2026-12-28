import { expect, test } from "vitest";
import { json, readerEmail, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, identity, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { digest, memberMail, subscribeToDigest, watchEmailSave } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const pinnedPortal = worker ? undefined : process.env.PARITY_PORTAL_BUNDLE;
const memberPath = "/members/api/member/";
const address = "updated@example.test";
const newName = "Harbor Reader";
const savedText = "Account details updated successfully";
const confirmedText = "Success! Your email is updated.";
const visits = viewports.flatMap((viewport) =>
  ["unchanged", "renamed"].map((edit) => ({ viewport, edit, scene: edit + "-" + viewport.width })),
);

test.each(visits)("Confirm a pending address / $scene", async ({ viewport, edit, scene }) => {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      const { uuid, newsletters, id, list } = await subscribeToDigest(staff, reader, mailUrl);
      const name = edit === "renamed" ? newName : null;
      const delivery = [
        [readerEmail, "signup"],
        [address, "updateEmail"],
      ];

      async function check(stage: "before" | "pending" | "ready" | "confirmed") {
        const email = stage === "confirmed" ? address : readerEmail;
        const other = email === address ? readerEmail : address;
        const saved = stage === "ready" || stage === "confirmed";
        const expected = { uuid, email, status: "free", newsletters, name: saved ? name : null };
        expect(await identity(reader, true, email)).toBe(uuid);
        const profile = await json(await reader.request.get(memberPath), 200, "Reader profile");
        expect(profile).toMatchObject({ ...expected, paid: false, subscriptions: [] });
        expect(await list(email)).toMatchObject([{ ...expected, id }]);
        expect(await list(other)).toEqual([]);
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        await identity(staff, false);
        const mail = await memberMail(mailUrl, [readerEmail, address]);
        expect
          .soft(changed && saved ? mail.slice(0, 1) : mail, stage + " inboxes")
          .toEqual(stage === "before" ? delivery.slice(0, 1) : delivery);
        if (saved) {
          expect.soft(changed ? other : profile.email, stage + " email").toBe(email);
          expect.soft(changed ? (name ? null : newName) : profile.name, stage + " name").toBe(name);
        }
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
            "test-results/email-name/" +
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
      if (name) {
        await editButton.click();
        expect(await emailField.inputValue()).toBe(readerEmail);
        expect(await nameField.inputValue()).toBe("");
        await nameField.fill(name);
        await capture("typed");
        const [result] = await Promise.all([
          reader.waitForResponse(
            (r) => r.url() === origin + memberPath && r.request().method() === "PUT",
          ),
          portal.getByRole("button", { name: "Save", exact: true }).click(),
        ]);
        expect(result.status()).toBe(200);
        expect.soft(changed ? {} : result.request().postDataJSON(), "Name alone").toEqual({ name });
        if (worker) expect(result.request().headers()["x-ghostflare-member"]).toBe(uuid);
        expect(await result.json()).toMatchObject({
          uuid,
          name,
          firstname: "Harbor",
          email: readerEmail,
          newsletters,
        });
        const saved = portal.getByText(savedText, { exact: true });
        await saved.waitFor();
        await account(readerEmail, name);
        await capture("saved");
        const close = portal.getByRole("button", { name: "Close notification", exact: true });
        expect.soft(!changed && (await close.isVisible()), "Name notice close").toBe(true);
        if (viewport.width === 1280) {
          await close.click();
          await saved.waitFor({ state: "hidden", timeout: 1000 });
        } else {
          await saved.waitFor({ state: "hidden", timeout: 5000 });
        }
      }
      await account(readerEmail, name);
      await capture("ready");
      await check("ready");

      const [response] = await Promise.all([
        reader.waitForResponse(
          (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
        ),
        followLink(reader, mailUrl, "updateEmail", 2, address),
      ]);
      expect.soft(changed ? 400 : response.status(), "Confirmation redirect").toBe(302);
      const landing = new URL(reader.url());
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
          .toBe(String(title === digest));
      }
      await capture("choices");
      const writes = requests.filter((r) => !r.startsWith("GET "));
      expect
        .soft(changed ? [] : writes, "Only the original email request")
        .toEqual([
          "PUT " + memberPath,
          "POST " + memberPath + "email/",
          ...(name ? ["PUT " + memberPath] : []),
        ]);
    },
    { port: 2987 },
  );
});
