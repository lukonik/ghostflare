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
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { openHelp } from "../portal-support";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
const sessionPath = "/members/api/session/";
const emailPath = memberPath + "email/";
const pending = "Check your inbox to verify email update";
const success = "Success! Your email is updated.";

for (const viewport of viewports) {
  for (const from of ["account", "help"]) {
    const scene = from + "-" + viewport.width;
    const address = scene + "@example.test";
    test("Confirm a new subscriber address from " + scene, async () => {
      await withMemberPublication(
        async ({ page: staff, password, mailUrl, openViewer, owner, origin }) => {
          await staffLogin(staff, fixture.email, password);
          await singlePostFixture(staff.request, origin);
          const create = await staff.request.post(admin + "newsletters/", {
            data: { newsletters: [{ name: "Sunday digest", subscribe_on_signup: false }] },
          });
          expect(create.status()).toBe(201);
          const reader = await openViewer();
          await reader.setViewportSize(viewport);
          await reader.goto("/");
          await requestLink(reader, "signup", readerEmail);
          await followLink(reader, mailUrl, "signup", 1, readerEmail);
          const uuid = await identity(reader, true, readerEmail);
          const profile = async () =>
            json(await reader.request.get(memberPath), 200, "Read member");
          const first = await profile();
          expect(first.newsletters).toMatchObject([{ name: fixture.site }]);
          const expected = {
            uuid,
            name: first.name,
            status: "free",
            newsletters: [{ id: first.newsletters[0].id, name: fixture.site }],
          };
          async function list(email: string) {
            const response = await staff.request.get(admin + "members/", {
              params: { filter: "email:'" + email + "'" },
            });
            return (await json(response, 200, "Owner's subscriber list")).members;
          }
          const [{ id }] = await list(readerEmail);
          assert(id);
          async function check(stage: "before" | "cancelled" | "waiting" | "confirmed") {
            const confirmed = stage === "confirmed";
            const email = confirmed ? address : readerEmail;
            const unused = confirmed ? readerEmail : address;
            expect(await identity(reader, true, email)).toBe(uuid);
            const current = await profile();
            expect(current).toMatchObject({
              ...expected,
              email,
              paid: false,
              subscriptions: [],
            });
            expect(await list(email)).toMatchObject([{ ...expected, id, email }]);
            expect(await list(unused)).toEqual([]);
            const me = await json(
              await staff.request.get(admin + "users/me/"),
              200,
              "Owner retained",
            );
            expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
            await identity(staff, false);
            expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
            const response = await fetch(mailUrl);
            expect(response.status).toBe(200);
            const messages: { to: string; memberLink?: string }[] = await response.json();
            const recipients = messages
              .filter((m) => m.to === readerEmail || m.to === address)
              .map((m) => m.to);
            const requested = stage === "waiting" || confirmed;
            expect(recipients).toEqual(requested ? [readerEmail, address] : [readerEmail]);
            expect(messages.filter((m) => m.memberLink).map((m) => m.to)).toEqual(recipients);
            if (stage !== "before") {
              expect
                .soft(changed ? unused : current.email, stage + " address / " + scene)
                .toBe(email);
            }
          }
          await check("before");
          await routeAssets(reader);
          const portal = portalRoot(reader);
          const home = portal.getByText("Your account", { exact: true });
          const field = portal.getByRole("textbox", { name: "Email", exact: true });
          const shortcut = portal.getByRole("button", {
            name: "account settings area",
            exact: true,
          });
          const edit = portal.getByRole("button").filter({ hasText: "Edit" });
          async function capture(step: string) {
            if (changed) return;
            await reader.screenshot({
              path:
                "test-results/email-change/" +
                (worker ? "worker-" : "ghost-") +
                step +
                "-" +
                scene +
                ".png",
              animations: "disabled",
            });
          }
          async function enter() {
            await (from === "account" ? edit : shortcut).click();
            await portal.getByText("Account settings", { exact: true }).waitFor();
            expect(await field.isEditable()).toBe(true);
            expect(await field.inputValue()).toBe(readerEmail);
            expect(
              await portal.getByRole("textbox", { name: "Name", exact: true }).inputValue(),
            ).toBe("");
            await field.fill(address);
            expect(await field.evaluate((el) => el.ownerDocument.activeElement === el)).toBe(true);
          }
          await freshOpen(reader, "/#/portal/account");
          await reader.bringToFront();
          await home.waitFor();
          if (from === "help") {
            await openHelp(portal);
            expect(await shortcut.locator("..").innerText()).toContain("you can update it in your");
          }

          const requests: string[] = [];
          reader.on("request", (request) => {
            const path = new URL(request.url()).pathname;
            if (
              path === sessionPath ||
              (path.startsWith(memberPath) && request.method() !== "GET")
            ) {
              requests.push(request.method() + " " + path);
            }
          });
          await enter();
          await capture("typed");
          await portal.getByRole("button", { name: "Back", exact: true }).click();
          await (from === "account" ? home : shortcut).waitFor();
          await portal.getByText(readerEmail, { exact: true }).waitFor();
          await check("cancelled");
          expect(requests).toEqual([]);
          await enter();

          // Observe the actual request and copy the response before returning it to
          // Portal. Chrome may not expose a body that the page never consumes.
          let created = false;
          await reader.route("**" + emailPath, async (route) => {
            const result = await route.fetch({ maxRedirects: 0 });
            created = result.status() === 201 && (await result.text()) === "Created.";
            await route.fulfill({ response: result });
          });
          const [saved, session, post] = await Promise.all([
            reader.waitForResponse(
              (r) => new URL(r.url()).pathname === memberPath && r.request().method() === "PUT",
            ),
            reader.waitForResponse((r) => new URL(r.url()).pathname === sessionPath),
            reader.waitForResponse((r) => new URL(r.url()).pathname === emailPath),
            portal.getByRole("button", { name: "Save", exact: true }).click(),
          ]);
          expect([saved.status(), session.status(), post.status()]).toEqual([200, 200, 201]);
          expect(saved.request().postDataJSON()).toEqual({});
          expect(requests).toEqual([
            "PUT " + memberPath,
            "GET " + sessionPath,
            "POST " + emailPath,
          ]);
          const body = post.request().postDataJSON();
          expect(Object.keys(body).sort()).toEqual(["email", "identity"]);
          expect(body.email).toBe(address);
          expect(
            typeof body.identity === "string" &&
              !!body.identity &&
              body.identity === (await session.text()),
            "Member identity forwarded",
          ).toBe(true);
          expect.soft(changed ? !created : created, "Confirmation response / " + scene).toBe(true);
          await home.waitFor();
          const notice = portal.getByText(pending, { exact: true });
          await notice.waitFor();
          await portal.getByText(readerEmail, { exact: true }).waitFor();
          expect
            .soft(changed ? "" : await notice.innerText(), "Inbox notice / " + scene)
            .toBe(pending);
          await capture("pending");
          const dismiss = portal.getByRole("button", { name: "Close notification", exact: true });
          expect(await dismiss.isVisible()).toBe(true);
          if (from === "help") {
            await dismiss.click();
            // Automatic dismissal takes around three seconds. Check the click
            // before the mailbox and Admin reads could mask an inert button.
            await notice.waitFor({ state: "hidden", timeout: 1000 });
          }
          await check("waiting");
          if (from === "account") await notice.waitFor({ state: "hidden" });
          await freshOpen(reader, "/#/portal/account");
          await home.waitFor();
          await portal.getByText(readerEmail, { exact: true }).waitFor();
          await edit.click();
          expect(await field.inputValue()).toBe(readerEmail);
          await capture("reopened");

          await followLink(reader, mailUrl, "updateEmail", 2, address);
          expect(new URL(reader.url()).pathname).toBe("/");
          const confirmed = (
            worker ? reader : reader.frameLocator('iframe[title="portal-notification"]')
          ).getByText(success, { exact: true });
          await confirmed.waitFor();
          expect
            .soft(changed ? "" : await confirmed.innerText(), "Success notice / " + scene)
            .toBe(success);
          await capture("success");
          await confirmed.waitFor({ state: "hidden" });
          await freshOpen(reader, "/#/portal/account");
          await home.waitFor();
          await portal.getByText(address, { exact: true }).waitFor();
          await capture("confirmed");
          await check("confirmed");
          await edit.click();
          expect(await field.inputValue()).toBe(address);
          expect(requests.filter((r) => r.startsWith("POST "))).toHaveLength(1);
        },
        { port: 2981 },
      );
    });
  }
}
