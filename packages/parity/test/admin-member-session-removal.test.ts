import { assert, expect, test } from "vitest";
import { json, readerEmail } from "../comment-fixture";
import { admin, identity, worker, withMemberPublication } from "../member-helpers";
import { subscriberBrowsers } from "../subscriber-browsers";

const mode = import.meta.env.MODE;
const gap = worker && mode !== "strict";
const members = admin + "members/";

test("Owner cancels then confirms signing one member out of all devices", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, origin, openViewer } = publication;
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
      const { first, second, uuid, check, signIn, capture } = await subscriberBrowsers(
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
      async function outcome(ended: boolean) {
        await check("after-action", { firstSignedIn: !ended, secondSignedIn: !ended });
        await record();
        const state = await Promise.all(
          [first, second].map(async (browser) =>
            (await browser.request.get("/members/api/member/")).status(),
          ),
        );
        const retained = await identity(other, true, otherMember.email);
        expect(
          mode === "changed-target" ? [ended ? 200 : 204, state[1]] : state,
          "Target sessions after action",
        ).toEqual(ended ? [204, 204] : [200, 200]);
        expect(mode === "changed-other" ? undefined : retained, "Other browser identity").toBe(
          otherMember.uuid,
        );
      }
      const deletes: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "DELETE") deletes.push(request.url());
      });
      const url = "/ghost/#/members/" + target.id + "/";
      await page.goto(url);
      const form = page.getByTestId("member-detail-form");
      await form.waitFor();
      expect(await form.getByLabel("Email", { exact: true }).inputValue()).toBe(readerEmail);
      await capture(page, "detail");
      const actions = page.getByTestId("member-actions");
      if (gap) {
        // The detail form loads, but both cancel and confirm are unreachable.
        expect(await actions.count()).toBe(0);
        expect(await page.getByRole("button", { name: "Actions", exact: true }).count()).toBe(0);
        expect(await page.getByText("Sign out of all devices", { exact: true }).count()).toBe(0);
        await check("unavailable");
        expect(deletes).toEqual([]);
        const result = await page.request.delete(endpoint, { maxRedirects: 0 });
        expect(result.status(), "Owner direct session removal").toBe(404);
        expect((await result.body()).length).toBe(0);
        await outcome(false);
        return;
      }
      expect(await actions.count(), "Member actions").toBe(1);
      const dialog = page.getByTestId("logout-member-modal");
      async function open() {
        await actions.click();
        await page.getByTestId("member-actions-logout").click();
        await dialog.waitFor();
        await dialog.getByText(readerEmail, { exact: true }).waitFor();
      }
      await open();
      await capture(page, "confirm");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      await check("cancel");
      await record();
      await page.goto(url);
      await form.waitFor();
      expect(deletes).toEqual([]);
      await open();
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === "DELETE"),
        dialog.getByTestId("confirm-logout-member").click(),
      ]);
      await dialog.waitFor({ state: "hidden" });
      expect(deletes).toEqual([origin + endpoint]);
      expect(response.request().postData() ?? "").toBe("");
      expect(response.status()).toBe(204);
      // Chromium exposes no response stream for 204 No Content.
      expect(response.headers()["content-length"] ?? "0").toBe("0");
      await outcome(true);
      await signIn(first, readerEmail);
      expect(await identity(first, true, readerEmail)).toBe(uuid);
      await check("returned", { secondSignedIn: false });
    },
    { port: 28284, secondReader: true },
  );
});
