import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { json, readerEmail, staffLogin } from "../comment-fixture";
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
import { pendingEmailNotice, watchEmailSave } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { openHelp } from "../portal-support";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const peerEmail = "second@example.test";
const unused = "unused@example.test";
const digest = "Sunday digest";
const memberPath = "/members/api/member/";

async function inboxes(mailUrl: string) {
  const response = await fetch(mailUrl);
  expect(response.status).toBe(200);
  const messages: { to: string; memberLink?: string }[] = await response.json();
  // Ignore staff notifications. Include all member links and every message
  // to a test address, even a message with no recognizable link.
  return messages
    .filter(({ to, memberLink }) => memberLink || [readerEmail, peerEmail, unused].includes(to))
    .map(({ to, memberLink }) => [
      to,
      memberLink ? new URL(memberLink).searchParams.get("action") : null,
    ]);
}

const cases = viewports.flatMap((viewport) =>
  ["account", "help"].flatMap((from) =>
    ["occupied", "unused"].map((destination) => ({
      viewport,
      from,
      destination,
      scene: destination + "-" + from + "-" + viewport.width,
    })),
  ),
);

test.each(cases)(
  "Request a subscriber email change / $scene",
  async ({ viewport, from, destination, scene }) => {
    const occupied = destination === "occupied";
    const address = occupied ? peerEmail : unused;
    await withMemberPublication(
      async ({ page: staff, password, mailUrl, openViewer, owner, origin }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        const create = await staff.request.post(admin + "newsletters/", {
          data: { newsletters: [{ name: digest, subscribe_on_signup: false }] },
        });
        const [optional] = (await json(create, 201, "Add Sunday digest")).newsletters;
        async function join(email: string, index: number) {
          const page = await openViewer();
          await page.setViewportSize(viewport);
          await page.goto("/");
          await requestLink(page, "signup", email);
          await followLink(page, mailUrl, "signup", index, email);
          if (email === peerEmail) {
            const selected = await page.request.put(memberPath, {
              data: { newsletters: [{ id: optional.id }] },
            });
            expect(selected.status()).toBe(200);
          }
          await routeAssets(page);
          const uuid = await identity(page, true, email);
          assert(uuid);
          const [record] = await list(email);
          assert(record.id);
          const name = email === peerEmail ? digest : fixture.site;
          expect(record.newsletters).toMatchObject([{ name }]);
          const newsletters = [{ id: record.newsletters[0].id, name }];
          return {
            page,
            id: record.id,
            expected: { email, uuid, newsletters, name: null, status: "free" },
          };
        }

        async function list(email: string) {
          const response = await staff.request.get(admin + "members/", {
            params: { filter: "email:'" + email + "'" },
          });
          return (await json(response, 200, "Owner's subscriber list")).members;
        }
        const first = await join(readerEmail, 1);
        const second = await join(peerEmail, 2);
        expect(first.id).not.toBe(second.id);
        expect(first.expected.uuid).not.toBe(second.expected.uuid);
        const signups = [
          [readerEmail, "signup"],
          [peerEmail, "signup"],
        ];
        const delivered = occupied ? signups : [...signups, [unused, "updateEmail"]];
        async function checkAccounts() {
          for (const { page, id, expected } of [first, second]) {
            expect(await identity(page, true, expected.email)).toBe(expected.uuid);
            const current = await json(await page.request.get(memberPath), 200, "Member profile");
            expect(current).toMatchObject({ ...expected, paid: false, subscriptions: [] });
            expect(await list(expected.email)).toMatchObject([{ ...expected, id }]);
            expect((await page.request.get(admin + "users/me/")).status()).toBe(403);
          }
          expect(await list(unused)).toEqual([]);
          const me = await json(
            await staff.request.get(admin + "users/me/"),
            200,
            "Owner retained",
          );
          expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
          await identity(staff, false);
        }
        async function home(page: Page, email: string) {
          await freshOpen(page, "/#/portal/account");
          await page.bringToFront();
          const portal = portalRoot(page);
          await portal.getByText("Your account", { exact: true }).waitFor();
          await portal.getByText(email, { exact: true }).waitFor();
          return portal;
        }
        async function capture(page: Page, step: string) {
          if (changed) return;
          await portalRoot(page).evaluate((el) => el.ownerDocument.fonts.ready.then(() => true));
          await page.screenshot({
            path:
              "test-results/email-occupied/" +
              (worker ? "worker-" : "ghost-") +
              step +
              "-" +
              scene +
              ".png",
            animations: "disabled",
          });
        }

        await checkAccounts();
        expect(await inboxes(mailUrl)).toEqual(signups);
        const reader = first.page;
        const portal = await home(reader, readerEmail);
        const edit = portal.getByRole("button").filter({ hasText: "Edit" });
        if (from === "help") {
          await openHelp(portal);
          await portal.getByRole("button", { name: "account settings area", exact: true }).click();
        } else {
          await edit.click();
        }
        const field = portal.getByRole("textbox", { name: "Email", exact: true });
        expect(await field.inputValue()).toBe(readerEmail);
        const { save, requests } = watchEmailSave(reader);
        await field.fill(address);
        await capture(reader, "typed");
        const notice = await save(address, scene);
        await capture(reader, "pending");
        await checkAccounts();
        const afterSave = await inboxes(mailUrl);
        expect
          .soft(
            changed
              ? occupied
                ? [...afterSave, [peerEmail, "updateEmail"]]
                : afterSave.slice(0, -1)
              : afterSave,
            "Mail after Save / " + scene,
          )
          .toEqual(delivered);
        await notice.waitFor({ state: "hidden" });

        for (const { page, expected } of [first, second]) {
          const account = await home(page, expected.email);
          const visible = await account.getByText(pendingEmailNotice, { exact: true }).isVisible();
          expect
            .soft(
              changed ? !visible : visible,
              "Reopened notice / " + expected.email + " / " + scene,
            )
            .toBe(false);
          await account.getByRole("button").filter({ hasText: "Edit" }).click();
          const emailField = account.getByRole("textbox", { name: "Email", exact: true });
          expect(await emailField.inputValue()).toBe(expected.email);
          await account.getByRole("button", { name: "Back", exact: true }).click();
          await account.getByText("Manage", { exact: true }).click();
          for (const name of [fixture.site, digest]) {
            const choice = account.locator("[aria-pressed]").filter({ hasText: name });
            const selected = await choice.getAttribute("aria-pressed");
            expect
              .soft(
                changed ? String(selected !== "true") : selected,
                expected.email + " / " + name + " / " + scene,
              )
              .toBe(String(expected.newsletters[0].name === name));
          }
          await capture(page, page === reader ? "requester" : "peer");
        }
        await checkAccounts();
        expect(await inboxes(mailUrl)).toEqual(delivered);
        expect(requests.filter((r) => r.startsWith("POST "))).toHaveLength(1);
      },
      { port: 2983 },
    );
  },
);
