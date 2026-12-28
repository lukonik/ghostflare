import { assert, expect, test } from "vitest";
import { readerEmail, staffLogin, json } from "../comment-fixture";
import { fixture } from "../fixture";
import {
  admin,
  entitlementChecks,
  identity,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { digest, memberMail, subscribeToDigest, watchEmailSave } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { anonymousArticle, article, pinnedPortal, publish } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const address = "updated@example.test";
const site = worker ? "worker" : pinnedPortal ? "pin" : "ghost";

test.each(["fresh", "expired"])("First visit to an email-change link / %s", async (visit) => {
  await withMemberPublication(
    async ({ page: staff, password, owner, openViewer, mailUrl, origin, setMemberTime, read }) => {
      assert(setMemberTime);
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      await publish(staff);
      const reader = await openViewer();
      const { id, uuid, newsletters, list } = await subscribeToDigest(staff, reader, mailUrl);
      await routeAssets(reader, pinnedPortal);
      await reader.bringToFront();
      const portal = portalRoot(reader);
      const entitlements = entitlementChecks();
      const delivery = [[readerEmail, "signup"]];
      const writes: string[] = [];
      reader.on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith("/members/api/") && request.method() !== "GET") {
          writes.push(request.method() + " " + path);
        }
      });

      async function capture(step: string) {
        if (changed) return;
        await reader.evaluate(() => document.fonts.ready.then(() => true));
        await reader.screenshot({
          path: "test-results/email-expiry/" + site + "-" + visit + "-" + step + ".png",
          animations: "disabled",
        });
      }

      async function check(step: string, email = readerEmail) {
        const other = email === readerEmail ? address : readerEmail;
        await article(reader, true, step);
        await capture(step + "-article");
        await anonymousArticle(read, true);
        expect(await identity(reader, true, email)).toBe(uuid);
        const expected = {
          uuid,
          email,
          status: "free",
          newsletters,
          enable_comment_notifications: true,
        };
        const profile = await json(await reader.request.get("/members/api/member/"), 200, step);
        expect(profile).toMatchObject({ ...expected, paid: false, subscriptions: [] });
        await entitlements(reader, step, { email, uuid });
        expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
        await identity(staff, false);
        await entitlements(staff, "owner " + step);
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        const saved = await list(email);
        expect(saved).toMatchObject([{ ...expected, id, subscribed: true }]);
        expect.soft(changed ? other : saved[0].email, step + " active address").toBe(email);
        expect(await list(other)).toEqual([]);
        const mail = await memberMail(mailUrl, [readerEmail, address]);
        expect.soft(changed ? mail.slice(1) : mail, step + " inboxes").toEqual(delivery);
      }

      async function account(email: string) {
        await freshOpen(reader, "/#/portal/account");
        await portal.getByText("Your account", { exact: true }).waitFor();
        await portal.getByText(email, { exact: true }).waitFor();
      }

      async function request(step: string) {
        await account(readerEmail);
        await portal.getByRole("button").filter({ hasText: "Edit" }).click();
        const field = portal.getByRole("textbox", { name: "Email", exact: true });
        expect(await field.inputValue()).toBe(readerEmail);
        await field.fill(address);
        const { save } = watchEmailSave(reader);
        await save(address, step);
        delivery.push([address, "updateEmail"]);
        await capture(step + "-notice");
        await check(step);
        // Keep the exact link in memory before advancing the publication clock.
        const messages: { to: string; memberLink?: string }[] = await (await fetch(mailUrl)).json();
        const links = messages.filter((message) => message.memberLink);
        expect(links.length).toBe(delivery.length);
        const last = links.at(-1);
        assert(last?.to === address && last.memberLink, "Expected a verification message");
        const url = new URL(last.memberLink);
        assert(
          url.origin === origin &&
            url.pathname === "/members/" &&
            url.searchParams.get("action") === "updateEmail" &&
            url.searchParams.get("token"),
        );
        return last.memberLink;
      }

      async function confirm(link: string, step: string, expired: boolean) {
        const [response, document] = await Promise.all([
          reader.waitForResponse((r) => r.request().isNavigationRequest() && r.url() === link),
          reader.goto(link, { waitUntil: "domcontentloaded" }).catch(() => {
            throw new Error("Could not open the email confirmation");
          }),
        ]);
        expect(response.status(), step + " redirect").toBe(302);
        if (worker && expired) {
          expect((await response.headerValue("set-cookie")) === null).toBe(true);
          expect(response.headers()["cache-control"]).toContain("no-store");
        }
        expect(document?.status()).toBe(200);
        const destination =
          origin +
          "/?action=updateEmail&" +
          (expired ? "errorCode=TOKEN_EXPIRED&success=false" : "success=true");
        const landing = new URL(response.headers().location, origin);
        expect
          .soft(
            !changed &&
              landing.href === destination &&
              document?.url() === destination &&
              reader.url() === destination,
            step + " landing",
          )
          .toBe(true);
        const message = expired
          ? "Could not update email! Invalid link."
          : "Success! Your email is updated.";
        const notice = (
          worker ? reader : reader.frameLocator('iframe[title="portal-notification"]')
        ).getByText(message, { exact: true });
        await notice.waitFor();
        expect.soft(changed ? "" : await notice.innerText(), step + " feedback").toBe(message);
        await capture(step + "-feedback");
        const email = expired ? readerEmail : address;
        await check(step, email);
        await account(email);
        await capture(step + "-account");
        await portal.getByText("Manage", { exact: true }).click();
        for (const name of [fixture.site, digest, "Comments"]) {
          const toggle = portal.locator("[aria-pressed]").filter({ hasText: name });
          const selected = await toggle.getAttribute("aria-pressed");
          expect
            .soft(changed ? String(selected !== "true") : selected, step + " " + name)
            .toBe(String(name !== fixture.site));
        }
        await capture(step + "-choices");
      }

      await anonymousArticle(read, false);
      await anonymousArticle(read, true);
      await check("before");
      const original = await request("pending");
      if (visit === "expired") {
        await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
        await check("aged");
        await confirm(original, "refused", true);
        const replacement = await request("replacement");
        expect(replacement !== original, "New verification message").toBe(true);
        await confirm(replacement, "recovered", false);
      } else {
        await confirm(original, "confirmed", false);
      }
      const save = ["PUT /members/api/member/", "POST /members/api/member/email/"];
      expect(writes).toEqual(visit === "expired" ? [...save, ...save] : save);
    },
    { port: 3013, memberClock: true, secondReader: true },
  );
});
