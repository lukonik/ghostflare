import type { Page } from "playwright";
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
import { digest, memberMail, subscribeToDigest } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const failure = "Failed to update newsletter settings";
const restoreFailure = "Your email has failed to resubscribe, please try again";
const restoreSuccess = "You have been successfully resubscribed";
const refusal = { errors: [{ message: "Local refusal" }] };
const visits = viewports.flatMap((viewport) =>
  [
    "ordinary",
    "disabled",
    "restore",
    "single-back",
    "single-enable",
    "single-rejoin",
    "single-unselected",
    "single-retry",
    "single-recovery",
    "single-refresh",
    "single-network",
    // On the phone the confirmation covers Back until it disappears.
    ...(viewport.width === 1280 ? ["single-refresh-back"] : []),
  ].map((visit) => ({
    viewport,
    visit,
    scene: visit + "-" + viewport.width,
  })),
);

async function refuseEdit(reader: Page, origin: string, method: "PUT" | "DELETE") {
  // Intercept only the first edit. The retry reaches this publication.
  await reader.route(
    origin + "/members/api/member/" + (method === "DELETE" ? "suppression/" : ""),
    (route) =>
      route.request().method() === method
        ? route.fulfill({ status: 500, json: refusal })
        : route.fallback(),
    { times: 1 },
  );
}

async function subscribeToOnlyNewsletter(staff: Page, reader: Page, mailUrl: string) {
  await setMode(staff, "off");
  await reader.goto("/");
  await requestLink(reader, "signup", readerEmail);
  await followLink(reader, mailUrl, "signup", 1, readerEmail);
  const uuid = await identity(reader, true, readerEmail);
  assert(uuid);
  async function list() {
    const result = await json(await staff.request.get(admin + "members/"), 200, "Directory");
    return result.members;
  }
  const entries = await list();
  expect(entries).toMatchObject([
    {
      uuid,
      email: readerEmail,
      subscribed: true,
      newsletters: [{ name: fixture.site }],
      email_suppression: { suppressed: false, info: null },
    },
  ]);
  const [{ id, newsletters }] = entries;
  assert(id && newsletters[0].id);
  return { uuid, id, list, newsletters: [{ id: newsletters[0].id, name: fixture.site }] };
}

test.each(visits)("Account Home email delivery / $scene", async ({ viewport, visit, scene }) => {
  const disabled = visit !== "ordinary";
  const single = visit.startsWith("single-");
  const unselected = visit === "single-unselected";
  const retry = visit === "single-retry";
  const recovery = visit === "single-recovery";
  const returnEarly = visit === "single-refresh-back";
  const networkFailure = visit === "single-network";
  const failedRefresh = visit === "single-refresh" || returnEarly || networkFailure;
  const change = unselected || visit === "single-rejoin" || retry;
  const restore =
    visit === "restore" || visit === "single-enable" || unselected || recovery || failedRefresh;
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin, disableMemberEmail }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      const reader = await openViewer();
      await reader.setViewportSize(viewport);
      const subscribe = single ? subscribeToOnlyNewsletter : subscribeToDigest;
      const { uuid, newsletters, id, list } = await subscribe(staff, reader, mailUrl);
      // Ghost also mails the owner during setup. Freeze those messages before
      // changing the flag and require exactly one member link in either fixture.
      const initialMail = await memberMail(mailUrl, [readerEmail, fixture.email]);
      expect(initialMail.filter(([to, action]) => to !== fixture.email || action !== null)).toEqual(
        [[readerEmail, "signup"]],
      );
      if (disabled) await disableMemberEmail(id);

      const profilePath = "/members/api/member/";
      const put = "PUT " + profilePath;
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
      const toggle = portal.locator("[aria-pressed]").filter({ hasText: "Email newsletter" });
      const manage = portal.getByRole("button").filter({ hasText: "Manage" });
      const back = portal.getByRole("button", { name: "Back", exact: true });
      const action = portal.getByRole("button", { name: "Re-enable emails", exact: true });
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

      async function verify(stage: string, suppressed: boolean, selected = true) {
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
        expect(entry.subscribed).toBe(selected);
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
            newsletters: selected ? newsletters : [],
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

      async function home(stage: string, suppressed: boolean, selected = true) {
        await portal.getByText("Your account", { exact: true }).waitFor();
        await portal.getByText(readerEmail, { exact: true }).waitFor();
        if (single) {
          await toggle.waitFor();
          expect(await toggle.isEnabled()).toBe(true);
          expect(await toggle.innerText()).toMatch(
            selected ? /\bSubscribed\b/ : /\bUnsubscribed\b/,
          );
          expect
            .soft(changed ? null : await toggle.getAttribute("aria-pressed"), stage + " switch")
            .toBe(String(selected));
          const help = portal.getByRole("button", { name: "Not receiving emails?", exact: true });
          expect
            .soft(changed ? !selected : await help.isVisible(), stage + " shortcut")
            .toBe(selected);
          if (selected) expect(await help.isEnabled()).toBe(true);
          if (stage === "dismissed") {
            // After Re-enable the pointer can land on the switch as Home replaces Manage.
            const appearance = () =>
              toggle.evaluate((el) => {
                const style = getComputedStyle(el);
                return [
                  style.opacity,
                  style.backgroundColor,
                  getComputedStyle(el.parentElement!).backgroundColor,
                ];
              });
            await reader.mouse.move(0, 0);
            const resting = await appearance();
            await toggle.hover();
            expect(await toggle.evaluate((el) => el.matches(":hover"))).toBe(true);
            expect.soft(await appearance(), "Restored switch on hover").toEqual(resting);
          }
          expect(new URL(reader.url()).hash).toBe("#/portal/account");
          expect(await portal.getByText("Email preferences", { exact: true }).isVisible()).toBe(
            false,
          );
        }
        if (single && !suppressed) {
          expect.soft(changed || (await manage.isVisible()), stage + " Manage").toBe(false);
          expect(
            await portal.getByText(/You're (currently )?not receiving emails/).isVisible(),
          ).toBe(false);
        } else {
          const description = suppressed ? warning : "Update your preferences";
          await manage.getByText("Emails", { exact: true }).waitFor();
          await manage.getByText("Manage", { exact: true }).waitFor();
          const visible = (await manage.innerText()).replace(/\s+/g, " ").trim();
          expect
            .soft(changed ? "Emails Manage" : visible, stage + " row")
            .toBe("Emails " + description + " Manage");
        }
        if (networkFailure && (stage === "success" || stage === "cleared")) {
          const close = portal.getByRole("button", { name: "Close popup", exact: true });
          expect.soft(!changed && (await close.isEnabled()), stage + " Close").toBe(true);
          expect.soft(!changed && (await manage.isEnabled()), stage + " Manage enabled").toBe(true);
          expect.soft(changed || (await back.isVisible()), stage + " no Back").toBe(false);
          expect.soft(changed || (await action.isVisible()), stage + " no Re-enable").toBe(false);
          expect
            .soft(
              changed || (await portal.getByText(restoreFailure).isVisible()),
              stage + " no refusal",
            )
            .toBe(false);
        }
        if ((change || recovery || failedRefresh) && stage !== "success" && stage !== "refused") {
          const notices = portal
            .locator(
              '[data-testid^="popup-notification"], [aria-label="Close notification"], [role="alert"]',
            )
            .filter({ visible: true });
          expect.soft(changed ? 1 : await notices.count(), stage + " without notice").toBe(0);
        }
        if (recovery && stage !== "initial" && stage !== "reopened") {
          // Clicking Re-enable removes the focused button. Portal leaves
          // focus on the document through manual and automatic dismissal.
          await checkDocumentFocus(stage);
        }
        await capture(stage);
      }

      async function checkDocumentFocus(stage: string) {
        const focus = await portal.evaluate((el) => {
          const { activeElement } = el.ownerDocument;
          return [activeElement?.tagName, activeElement?.matches(":focus-visible")];
        });
        expect.soft(changed ? [] : focus, stage + " return focus").toEqual(["BODY", false]);
      }

      async function checkFocus(stage: string, focused: boolean) {
        const focus = await toggle.evaluate((el) => [
          el.ownerDocument.activeElement === el,
          el.matches(":focus-visible"),
        ]);
        expect.soft(changed ? [] : focus, stage + " keyboard focus").toEqual([focused, focused]);
      }

      async function checkRefusal() {
        const message = recovery ? restoreFailure : failure;
        const popup = portal.getByTestId("popup-notification-error");
        const error = popup.getByText(message, { exact: true });
        await error.waitFor({ timeout: 5000 });
        const close = popup.getByRole("button", { name: "Close notification", exact: true });
        expect.soft(changed ? "" : await error.innerText(), "Error popup").toBe(message);
        expect.soft(!changed && (await close.isVisible()), "Dismiss error").toBe(true);
        expect
          .soft(
            changed || (await portal.getByTestId("popup-notification-success").isVisible()),
            "No success",
          )
          .toBe(false);
        if (!recovery) await checkFocus("refused", true);
        await home("refused", true);
        const manual = viewport.width === 1280;
        if (manual) await close.click({ timeout: 1500 });
        await popup.waitFor({ state: "hidden", timeout: manual ? 1000 : 5000 });
        await home("cleared", true);
        if (recovery) {
          // The pointer can land on Manage as the explanation closes.
          const appearance = () =>
            manage.evaluate((row) => {
              const style = getComputedStyle(row);
              return [style.backgroundColor, style.opacity];
            });
          await reader.mouse.move(0, 0);
          const resting = await appearance();
          await manage.hover();
          expect(await manage.evaluate((row) => row.matches(":hover"))).toBe(true);
          expect.soft(await appearance(), "Manage on hover").toEqual(resting);
        } else {
          await checkFocus("cleared", !manual);
        }
        await verify("refused", true);
        expect
          .soft(changed ? [] : sequence, "Refusal without refresh")
          .toEqual([recovery ? remove : put]);
      }

      async function changeSelection(stage: "left" | "rejoined" | "refused") {
        const selected = stage === "rejoined";
        const selection = selected ? newsletters : [];
        // Account Home sends the public directory entry, whereas the separate
        // preferences page sends only IDs. Compare this publication's own row.
        let rows: unknown[] = [];
        if (selected) {
          const contentKey = (await (await fetch(origin + "/")).text()).match(
            /data-key="([a-f0-9]+)"/,
          )?.[1];
          assert(contentKey, "Expected a publication key");
          const response = await fetch(
            origin + "/ghost/api/content/newsletters/?limit=100&key=" + contentKey,
          );
          expect(response.status).toBe(200);
          rows = (await response.json()).newsletters;
          expect(rows).toMatchObject(newsletters);
        }
        if (stage === "refused") await refuseEdit(reader, origin, "PUT");
        sequence.length = 0;
        const [saved] = await Promise.all([
          reader.waitForResponse(
            (r) => r.url() === origin + profilePath && r.request().method() === "PUT",
          ),
          selected || retry
            ? toggle.press(viewport.width === 1280 ? "Enter" : "Space")
            : toggle.getByText("Email newsletter", { exact: true }).click(),
        ]);
        const request = saved.request();
        expect(request.headers()["content-type"]).toBe("application/json");
        if (worker) expect(request.headers()["x-ghostflare-member"]).toBe(uuid);
        expect
          .soft(changed ? {} : request.postDataJSON(), stage + " selection")
          .toEqual({ newsletters: rows });
        if (stage === "refused") {
          expect(saved.status()).toBe(500);
          expect(await saved.json()).toEqual(refusal);
          return checkRefusal();
        }
        expect(saved.status()).toBe(200);
        const member = await saved.json();
        expect(member).toMatchObject({
          uuid,
          email: readerEmail,
          newsletters: selection,
          enable_comment_notifications: true,
          email_suppression: { suppressed: true, info: null },
        });
        await expect.poll(() => toggle.getAttribute("aria-pressed")).toBe(String(selected));
        await home(stage, true, selected);
        if (selected || retry) await checkFocus(stage, true);
        await verify(stage, true, selected);
        expect.soft(changed ? [] : sequence, stage + " without refresh").toEqual([put]);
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
      if (change) {
        if (retry) await changeSelection("refused");
        await changeSelection("left");
        await freshOpen(reader, "/#/portal/account");
        await home("reopened-off", true, false);
        await verify("reopened-off", true, false);
        if (retry) {
          expect.soft(changed ? [] : writes, "Refusal and a single retry").toEqual([put, put]);
          return;
        }
        if (!unselected) {
          await changeSelection("rejoined");
          await freshOpen(reader, "/#/portal/account");
          await home("reopened", true);
          await verify("reopened", true);
          expect.soft(changed ? [] : writes, "Only two selections").toEqual([put, put]);
          return;
        }
      }
      await manage.getByText("Manage", { exact: true }).click();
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
      const success = portal.getByText(restoreSuccess, {
        exact: true,
      });
      async function checkStaleExplanation(stage: "refresh" | "dismissed") {
        const loading = stage === "refresh";
        const closePopup = portal.getByRole("button", { name: "Close popup", exact: true });
        const spinner = portal.locator("button:disabled svg");
        const explanation = portal.getByText("Emails disabled", { exact: true });
        await explanation.waitFor({ timeout: 1500 });
        await (loading ? spinner : action).waitFor({ timeout: 1500 });
        expect.soft(!changed && (await back.isEnabled()), stage + " Back").toBe(true);
        expect.soft(!changed && (await closePopup.isEnabled()), stage + " Close").toBe(true);
        expect
          .soft(changed ? !loading : await spinner.isVisible(), stage + " spinner")
          .toBe(loading);
        expect.soft(changed ? loading : await action.isVisible(), stage + " label").toBe(!loading);
        if (!loading) expect(await action.isEnabled()).toBe(true);
        expect.soft(changed || (await toggle.isVisible()), stage + " switch hidden").toBe(false);
        expect.soft(changed || (await manage.isVisible()), stage + " Manage hidden").toBe(false);
        expect
          .soft(
            changed || (await portal.getByText(restoreFailure).isVisible()),
            stage + " no refusal",
          )
          .toBe(false);
        expect
          .soft(changed ? "" : new URL(reader.url()).hash, stage + " address")
          .toBe("#/portal/account");
        await checkDocumentFocus(stage);
        await capture(stage);
      }

      sequence.length = 0;
      if (restore) {
        const suppression = origin + profilePath + "suppression/";
        const removal = () =>
          reader.waitForResponse(
            (r) => r.url() === suppression && r.request().method() === "DELETE",
          );
        if (recovery) {
          await refuseEdit(reader, origin, "DELETE");
          const [denied] = await Promise.all([removal(), action.click()]);
          expect(denied.status()).toBe(500);
          expect(await denied.json()).toEqual(refusal);
          expect(denied.request().postData()).toBeNull();
          expect(denied.request().headers()["content-type"]).toBeUndefined();
          if (worker) expect(denied.request().headers()["x-ghostflare-member"]).toBe(uuid);
          await checkRefusal();
          await manage.getByText("Manage", { exact: true }).click();
          await portal.getByText("Emails disabled", { exact: true }).waitFor();
          expect(await action.isEnabled()).toBe(true);
          await capture("retry");
        }
        let notifiedBeforeRefresh = false;
        if (single) {
          // Let Portal render the DELETE result before releasing the profile read.
          await reader.route(
            origin + profilePath,
            async (route) => {
              try {
                const visible = await success.waitFor({ timeout: 1500 }).then(
                  () => true,
                  () => false,
                );
                notifiedBeforeRefresh =
                  visible &&
                  (await portal.getByText("Emails disabled", { exact: true }).isVisible());
              } finally {
                if (networkFailure && route.request().method() === "GET") {
                  await route.abort("connectionreset");
                } else if (failedRefresh && route.request().method() === "GET") {
                  await route.fulfill({ status: 500, json: refusal });
                } else {
                  await route.continue();
                }
              }
            },
            { times: 1 },
          );
        }
        const [removed, refresh] = await Promise.all([
          removal(),
          reader.waitForRequest((r) => r.url() === origin + profilePath && r.method() === "GET"),
          action.click(),
        ]);
        const refreshed = await refresh.response();
        const request = removed.request();
        expect.soft(changed ? "{}" : request.postData(), "No replacement preferences").toBeNull();
        expect(request.headers()["content-type"]).toBeUndefined();
        if (worker) expect(request.headers()["x-ghostflare-member"]).toBe(uuid);
        expect.soft(changed ? 200 : removed.status(), "Removal status").toBe(204);
        expect(removed.headers()["content-type"]).toBeUndefined();
        if (failedRefresh) {
          if (networkFailure) {
            expect
              .soft(changed ? 500 : (refreshed?.status() ?? null), "No HTTP response")
              .toBeNull();
            expect
              .soft(changed ? "" : refresh.failure()?.errorText, "Lost connection")
              .toBe("net::ERR_CONNECTION_RESET");
          } else {
            assert(refreshed);
            expect.soft(changed ? 200 : refreshed.status(), "Profile refusal").toBe(500);
            expect(await refreshed.json()).toEqual(refusal);
          }
          expect.soft(!changed && notifiedBeforeRefresh, "Success before refresh").toBe(true);
          if (!networkFailure) await checkStaleExplanation("refresh");
          const popup = portal.getByTestId("popup-notification-success");
          const close = popup.getByRole("button", { name: "Close notification", exact: true });
          expect
            .soft(changed ? "" : await success.innerText({ timeout: 1500 }), "Saved delivery")
            .toBe(restoreSuccess);
          expect.soft(!changed && (await close.isVisible()), "Dismiss confirmation").toBe(true);
          if (returnEarly) await back.click({ timeout: 1500 });
          if (returnEarly || networkFailure) {
            // Back is automatic on a rejected fetch. Either way the screen
            // still uses the previous profile until the next successful read.
            await home("success", true);
            await checkDocumentFocus("Back before dismissal");
            expect
              .soft(!changed && (await success.isVisible()), "Confirmation after Back")
              .toBe(true);
          }
          const manual = viewport.width === 1280;
          if (manual) await close.click({ timeout: 1500 });
          await popup.waitFor({ state: "hidden", timeout: manual ? 1000 : 5000 });
          if (returnEarly || networkFailure) {
            await home("cleared", true);
            await checkDocumentFocus("Dismissed after Back");
          } else {
            await checkStaleExplanation("dismissed");
          }
          await verify("after failed refresh", false);
          const read = "GET " + profilePath;
          expect.soft(changed ? [] : sequence, "No automatic retry").toEqual([remove, read]);
          await freshOpen(reader, "/#/portal/account");
          await home("reopened", false);
          await verify("reopened", false);
          // The source-built Portal also loads the custom field directory on startup.
          const startup = client === "pin" ? [read, read + "metafields/custom/"] : [read];
          expect
            .soft(changed ? [] : sequence, "Reopen reads once")
            .toEqual([remove, read, ...startup]);
          expect.soft(changed ? [] : writes, "One delivery change").toEqual([remove]);
          return;
        }
        assert(refreshed);
        expect(refreshed.status()).toBe(200);
        const profile = await refreshed.json();
        expect(profile).toMatchObject({
          uuid,
          email: readerEmail,
          newsletters: unselected ? [] : newsletters,
          enable_comment_notifications: true,
        });
        expect
          .soft(changed ? null : profile.email_suppression, "Refreshed status")
          .toEqual({ suppressed: false, info: null });
        if (single) {
          expect.soft(!changed && notifiedBeforeRefresh, "Success before refresh").toBe(true);
          await home("success", false, !unselected);
        } else {
          await portal.getByText("Email preferences", { exact: true }).waitFor();
          await choices();
        }
        await success.waitFor();
        expect
          .soft(changed ? [] : sequence, "Restore and refresh")
          .toEqual([...(recovery ? [remove] : []), remove, "GET " + profilePath]);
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
        if (!single) await capture("success");
        const close = portal.getByRole("button", { name: "Close notification", exact: true });
        expect.soft(!changed && (await close.isVisible()), "Dismiss notice").toBe(true);
        if (viewport.width === 1280) await close.click();
        await success.waitFor({ state: "hidden", timeout: 5000 });
        if (!single) await capture("preferences");
        await verify("after restoring", false, !unselected);
      }
      if (!single || !restore) await back.click();
      const stillDisabled = disabled && !restore;
      await home(single && restore ? "dismissed" : "back", stillDisabled, !unselected);
      if (single && !restore)
        expect.soft(changed ? [remove] : sequence, "Back without refresh").toEqual([]);
      expect(await success.isVisible()).toBe(false);
      await verify("after return", stillDisabled, !unselected);
      await freshOpen(reader, "/#/portal/account");
      await home("reopened", stillDisabled, !unselected);
      expect(await success.isVisible()).toBe(false);
      await verify("reopened", stillDisabled, !unselected);
      expect
        .soft(changed ? ["PUT"] : writes, "Member writes")
        .toEqual(
          recovery ? [remove, remove] : unselected ? [put, remove] : restore ? [remove] : [],
        );
    },
    {
      port: networkFailure
        ? 3031
        : failedRefresh
          ? 3029
          : recovery
            ? 3027
            : retry
              ? 3025
              : change
                ? 3023
                : single
                  ? 3021
                  : 3015,
    },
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

test.runIf(worker).each([
  { subject: "Re-enable emails", notice: "" },
  { subject: "the delivery notice", notice: restoreSuccess },
  { subject: "the newsletter error", notice: failure },
  { subject: "the delivery error", notice: restoreFailure },
])("A focus refresh cannot transfer $subject to another reader", async ({ notice }) => {
  const restore = notice === restoreSuccess;
  await withMemberPublication(
    async ({ page: staff, password, openViewer, mailUrl, origin, disableMemberEmail }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      if (notice) await setMode(staff, "off");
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
      const action = portal.getByRole("button", { name: "Re-enable emails", exact: true });
      if (notice === failure) {
        await refuseEdit(first, origin, "PUT");
        await portal.getByText("Email newsletter", { exact: true }).click();
        await portal.getByText(failure, { exact: true }).waitFor();
      } else {
        await portal.getByText("Manage", { exact: true }).click();
        await action.waitFor();
        if (notice === restoreFailure) {
          await refuseEdit(first, origin, "DELETE");
          await action.press("Enter");
          await portal.getByText(notice, { exact: true }).waitFor();
          // Keep a focus target for keyboard users when the button disappears.
          const title = portal.getByRole("heading", { name: "Your account" });
          await expect.poll(() => title.evaluate((el) => el.matches(":focus"))).toBe(true);
        } else if (restore) {
          await action.click();
          await portal.getByText(readerEmail, { exact: true }).waitFor();
          expect(await portal.getByText(notice, { exact: true }).isVisible()).toBe(true);
        }
      }
      // Another tab has signed in. Its reader still has disabled email.
      await first.context().addCookies(await second.context().cookies(second.url()));
      await first.evaluate(() => window.dispatchEvent(new Event("focus")));
      await portal.getByText(otherEmail, { exact: true }).waitFor();
      expect.soft(changed || (await action.isVisible()), "Previous action dismissed").toBe(false);
      if (notice) {
        expect
          .soft(
            changed || (await portal.getByText(notice, { exact: true }).isVisible()),
            "Previous notice dismissed",
          )
          .toBe(false);
        await portal.getByText("Manage", { exact: true }).waitFor();
      }
      for (const entry of await readers())
        expect(entry.email_suppression.suppressed).toBe(!restore || entry.email === otherEmail);
    },
    { port: 3015 },
  );
});
