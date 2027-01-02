import { assert, expect, test } from "vitest";
import { inviteEditor, json, readerEmail } from "../comment-fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  worker,
  withMemberPublication,
} from "../member-helpers";
import { subscriberBrowsers } from "../subscriber-browsers";

const mode = import.meta.env.MODE;
const members = admin + "members/";

test("Owner cancels then confirms signing one member out of all devices", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, origin, mailUrl, openViewer } = publication;
      // Hold the independent viewer contexts created by the shared fixture for fresh reads.
      const viewers: (typeof page)[] = [];
      const observed = {
        ...publication,
        openViewer: async (...args: Parameters<typeof openViewer>) => {
          const viewer = await openViewer(...args);
          viewers.push(viewer);
          return viewer;
        },
      };
      const { first, second, uuid, check, signIn, capture, delivery } = await subscriberBrowsers(
        observed,
        "admin-member-session-removal",
        "owner",
      );
      const rows = (await json(await page.request.get(members), 200, "Directory")).members;
      const target = rows.find((row: { uuid: string }) => row.uuid === uuid);
      assert(target?.id && target.email === readerEmail);
      const detail = members + target.id + "/";
      const endpoint = detail + "sessions/";
      // Ghost signs the same transient ID on both independent sign-ins.
      const [other] = viewers.filter((browser) => browser !== first && browser !== second);
      assert(other);
      expect(new Set([first, second, other, page].map((browser) => browser.context())).size).toBe(
        4,
      );
      const otherMember = rows.find((row: { uuid: string }) => row.uuid !== uuid);
      assert(otherMember?.uuid);
      async function record() {
        const { members: records } = await json(
          await page.request.get(detail),
          200,
          "Target retained",
        );
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({
          id: target.id,
          uuid,
          email: readerEmail,
          status: "free",
        });
      }
      await check("before");
      await record();
      const guest = await openViewer();
      for (const browser of [guest, first]) {
        const denied = await browser.request.delete(endpoint, { maxRedirects: 0 });
        const refusal = await json(denied, 403, "Staff permission required");
        expect(refusal.errors).toMatchObject([{ type: "NoPermissionError" }]);
      }
      await check("denied");
      await record();
      // Verify access before account reads, then mutate only copies of the fresh outcomes.
      async function outcome() {
        await check("after-action", { firstSignedIn: false, secondSignedIn: false });
        await record();
        const state = await Promise.all(
          [first, second].map(async (browser) =>
            (await browser.request.get("/members/api/member/")).status(),
          ),
        );
        const retained = await identity(other, true, otherMember.email);
        expect(
          mode === "changed-target" ? [200, state[1]] : state,
          "Target sessions after action",
        ).toEqual([204, 204]);
        expect(mode === "changed-other" ? undefined : retained, "Other browser identity").toBe(
          otherMember.uuid,
        );
      }
      const url = "/ghost/#/members/" + target.id + "/";
      async function open(browser: typeof page) {
        const actions = browser.getByTestId("member-actions");
        await actions.click();
        const logout = browser.getByTestId("member-actions-logout");
        await logout.waitFor();
        expect(await logout.innerText()).toBe("Sign out of all devices");
        if (browser === page) await capture(browser, "actions");
        await logout.click();
        const dialog = browser.getByTestId("logout-member-modal");
        await dialog.getByText(readerEmail, { exact: true }).waitFor();
        expect(
          await browser
            .getByRole("alertdialog", { name: "Sign out member from all devices?" })
            .count(),
        ).toBe(1);
        const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
        await expect.poll(() => cancel.evaluate((el) => el === document.activeElement)).toBe(true);
        return { dialog, cancel, confirm: dialog.getByTestId("confirm-logout-member") };
      }

      const staff = await openViewer();
      await inviteEditor(page.request, staff, origin, mailUrl);
      const me = admin + "users/me/?include=roles";
      const [editor] = (await json(await staff.request.get(me), 200, "Editor session")).users;
      expect(editor.roles).toMatchObject([{ name: "Editor" }]);
      const denied = await json(
        await staff.request.delete(endpoint),
        403,
        "Editor cannot sign out members",
      );
      expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
      await staff.goto(url);
      await staff.getByRole("link", { name: "Posts", exact: true }).first().waitFor();
      expect(await staff.getByTestId("member-actions").count()).toBe(0);
      expect(await staff.getByTestId("member-detail-form").count()).toBe(0);
      await capture(staff, "editor");
      const { roles } = await json(await page.request.get(admin + "roles/"), 200, "Staff roles");
      const role = roles.find((role: { name: string }) => role.name === "Administrator");
      assert(role);
      await json(
        await page.request.put(admin + "users/" + editor.id + "/", {
          data: { users: [{ roles: [{ id: role.id }] }] },
        }),
        200,
        "Assign Administrator",
      );
      expect(
        (await json(await staff.request.get(me), 200, "Administrator session")).users,
      ).toMatchObject([{ id: editor.id, roles: [{ name: "Administrator" }] }]);
      await staff.goto("/");
      await staff.goto(url);
      const permitted = await open(staff);
      await capture(staff, "administrator");

      // Hold a local refusal to exercise the pending state without revoking either session.
      let requests = 0;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await staff.route(origin + endpoint, async (route) => {
        if (route.request().method() !== "DELETE") return route.fallback();
        requests++;
        await held;
        await route.fulfill({ status: 403, json: { errors: denied.errors } });
      });
      try {
        await permitted.confirm.click();
        await expect.poll(() => requests).toBe(1);
        // The request can reach the route before the pending render commits.
        await expect
          .poll(() => Promise.all([permitted.confirm.isDisabled(), permitted.cancel.isDisabled()]))
          .toEqual([true, true]);
        await permitted.confirm.evaluate((button: HTMLButtonElement) => button.click());
        await staff.keyboard.press("Escape");
        expect(await permitted.dialog.isVisible()).toBe(true);
      } finally {
        release();
      }
      await staff
        .getByText("Couldn’t sign the member out. Please try again.", { exact: true })
        .first()
        .waitFor();
      expect(requests).toBe(1);
      await capture(staff, "error");
      await permitted.cancel.click();
      await permitted.dialog.waitFor({ state: "hidden" });
      await check("refused");

      const deletes: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "DELETE") deletes.push(request.url());
      });
      await page.goto(url);
      const form = page.getByTestId("member-detail-form");
      await form.waitFor();
      expect(await form.getByLabel("Email", { exact: true }).inputValue()).toBe(readerEmail);
      await capture(page, "detail");
      const actions = page.getByTestId("member-actions");
      expect(await actions.count(), "Member actions").toBe(1);
      const initial = await open(page);
      await capture(page, "confirm");
      await initial.cancel.click();
      await initial.dialog.waitFor({ state: "hidden" });
      expect(deletes).toEqual([]);
      expect(new URL(page.url()).hash.replace(/\/$/, "")).toBe("#/members/" + target.id);
      await capture(page, "cancelled");
      await check("cancel");
      await record();
      await guest.goto("/");
      await requestLink(guest, "signin", readerEmail);
      delivery.push([readerEmail, "signin"]);
      await page.goto(url);
      await form.waitFor();
      if (worker) {
        // Never act on a stale address. Alter only a copy of the confirmation read.
        const stale = await open(page);
        let readCurrent = false;
        await page.route(
          origin + detail,
          async (route) => {
            const response = await route.fetch({ maxRedirects: 0 });
            const copy = await response.json();
            readCurrent =
              response.status() === 200 &&
              copy.members[0].uuid === uuid &&
              copy.members[0].email === readerEmail;
            copy.members[0].email = otherMember.email;
            await route.fulfill({ response, json: copy });
          },
          { times: 1 },
        );
        await stale.confirm.click();
        await stale.dialog.getByRole("alert").waitFor();
        expect(readCurrent).toBe(true);
        await stale.cancel.click();
        await stale.dialog.waitFor({ state: "hidden" });
        await record();
      }
      expect(deletes).toEqual([]);
      const { dialog, confirm } = await open(page);
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === "DELETE"),
        confirm.click(),
      ]);
      await dialog.waitFor({ state: "hidden" });
      await page
        .getByText(readerEmail + " has been signed out from all devices.", { exact: true })
        .first()
        .waitFor();
      expect(new URL(page.url()).hash.replace(/\/$/, "")).toBe("#/members/" + target.id);
      await capture(page, "success");
      expect(deletes).toEqual([origin + endpoint]);
      expect(response.request().postData() ?? "").toBe("");
      expect(response.status()).toBe(204);
      // Chromium exposes no response stream for 204 No Content.
      expect(response.headers()["content-length"] ?? "0").toBe("0");
      await outcome();
      expect(deletes).toEqual([origin + endpoint]);
      await followLink(guest, mailUrl, "signin", delivery.length, readerEmail);
      expect(await identity(guest, true, readerEmail)).toBe(uuid);
      await signIn(first, readerEmail);
      expect(await identity(first, true, readerEmail)).toBe(uuid);
      await check("returned", { secondSignedIn: false });
    },
    { port: 28284, secondReader: true },
  );
});
