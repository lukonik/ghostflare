import { assert, expect, test } from "vitest";
import { json, readerEmail, settings, staffLogin } from "../comment-fixture";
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
import { guestLinks, memberMail } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";
import { inspectWelcome, sourceNotice } from "../source-notice";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const cases = viewports.flatMap((viewport) =>
  [
    { title: 'Tide & "Notes" < 8', fallback: false },
    { title: 'Tide <b>&" Notes', fallback: true },
  ].flatMap(({ title, fallback }) =>
    ["close", "expire"].map((via) => ({
      viewport,
      title,
      fallback,
      via,
      scene: (fallback ? "unmatched-" : "") + via + "-" + viewport.width,
    })),
  ),
);

test.each(cases)(
  "First signup on Source / $scene",
  async ({ viewport, title, fallback, via, scene }) => {
    await withMemberPublication(
      async ({ page: staff, owner, password, origin, openViewer, mailUrl }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        const saved = await staff.request.put(settings, {
          data: { settings: [{ key: "title", value: title }] },
        });
        expect(saved.status()).toBe(200);
        const { newsletters } = await json(
          await staff.request.get(admin + "newsletters/"),
          200,
          "Default newsletter",
        );
        expect(newsletters).toHaveLength(1);
        const [{ id: newsletterId, name }] = newsletters;
        assert(newsletterId && name);
        const list = async () =>
          (
            await json(
              await staff.request.get(admin + "members/", {
                params: { filter: "email:'" + readerEmail + "'" },
              }),
              200,
              "Owner's subscriber list",
            )
          ).members;
        const mail = () => memberMail(mailUrl, [readerEmail, fixture.email]);
        // Separate the existing owner setup message and Ghost's staff alert from
        // the reader's only action link. Staff notifications remain open.
        const ownerMail = [fixture.email, null];
        const before = worker ? [] : [ownerMail];
        const pending = [...before, [readerEmail, "signup"]];
        const complete = worker ? pending : [...pending, ownerMail];

        const reader = await openViewer();
        await reader.setViewportSize(viewport);
        await routeAssets(reader, pinnedPortal);
        const visit = { landings: 0 };
        const requests: string[] = [];
        const profiles: number[] = [];
        reader.on("response", (response) => {
          if (response.url() === origin + "/members/api/member/") profiles.push(response.status());
        });
        reader.on("request", (req) => {
          const url = new URL(req.url());
          if (url.origin !== origin) return;
          if (
            url.pathname === "/" &&
            req.isNavigationRequest() &&
            req.frame() === reader.mainFrame()
          )
            visit.landings++;
          if (url.pathname === "/members/" || !["GET", "HEAD", "OPTIONS"].includes(req.method()))
            requests.push(req.method() + " " + url.pathname);
        });
        async function capture(step: string) {
          if (!changed)
            await reader.screenshot({
              animations: step === "welcome" ? "allow" : "disabled",
              path: "test-results/source-signup/" + client + "-" + step + "-" + scene + ".png",
            });
        }
        await freshOpen(reader, "/", true);
        await identity(reader, false);
        expect(await guestLinks(reader)).toEqual(["Sign in", "Subscribe"]);
        expect(await list()).toEqual([]);
        expect(await mail()).toEqual(before);
        await requestLink(reader, "signup", readerEmail);
        await expect.poll(mail).toEqual(pending);
        await identity(reader, false);
        expect.soft(changed ? 1 : (await list()).length, "No member before exchange").toBe(0);

        const [exchange] = await Promise.all([
          reader.waitForResponse(
            (r) => new URL(r.url()).pathname === "/members/" && r.request().isNavigationRequest(),
          ),
          followLink(reader, mailUrl, "signup", 1, readerEmail),
        ]);
        expect(exchange.status()).toBe(302);
        const home = await exchange.request().redirectedTo()?.response();
        assert(home && home.status() === 200);
        if (worker) {
          expect(home.headers()["cache-control"]).toBe("private, no-store");
          expect(home.headers()["x-ghostflare-cache"]).toBe("BYPASS");
        }
        const result = new URL(exchange.headers().location, origin);
        expect
          .soft(
            !changed &&
              result.href === reader.url() &&
              result.origin === origin &&
              result.pathname === "/" &&
              !result.hash &&
              result.searchParams.size === 2 &&
              result.searchParams.get("action") === "signup" &&
              result.searchParams.get("success") === "true",
            "Signup redirect and landing",
          )
          .toBe(true);
        const { message, dismiss, account } = await inspectWelcome(reader, result, visit);
        // Portal's interpolator returns the entire message as plain text on an unmatched tag.
        const displayed = fallback ? "<strong>" + title + "</strong>" : title;
        expect
          .soft(changed ? "" : await message.innerText(), "Signup message")
          .toBe("You've successfully subscribed to " + displayed);
        expect
          .soft(changed ? 2 : await message.locator("*").count(), "No title markup")
          .toBe(fallback ? 0 : 1);
        if (!fallback) {
          const strong = message.locator("strong");
          expect
            .soft(changed ? fixture.site : await strong.innerText(), "Publication title")
            .toBe(title);
          expect(await strong.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
        }
        await capture("welcome");
        expect(profiles).toEqual(worker ? [] : [204, 200]);
        await dismiss(via);

        const uuid = await identity(reader, true, readerEmail);
        const records = await list();
        expect(records).toHaveLength(1);
        const [{ id }] = records;
        assert(id && uuid && uuid !== owner.id);
        const expected = {
          uuid,
          email: readerEmail,
          name: null,
          status: "free",
          subscriptions: [],
          newsletters: [{ id: newsletterId, name }],
          enable_comment_notifications: true,
          enable_updates_and_announcements: null,
          email_suppression: { suppressed: false, info: null },
        };
        async function check(step: string) {
          expect(await identity(reader, true, readerEmail)).toBe(uuid);
          const profile = await json(
            await reader.request.get("/members/api/member/"),
            200,
            "Signed-in reader",
          );
          expect(profile).toMatchObject({
            ...expected,
            firstname: null,
            paid: false,
            subscribed: false,
          });
          expect
            .soft(changed ? [] : profile.newsletters, step + " defaults")
            .toMatchObject(expected.newsletters);
          expect
            .soft(changed ? [] : await list(), step + " Admin")
            .toMatchObject([{ ...expected, id, subscribed: true }]);
          expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
          const me = await json(
            await staff.request.get(admin + "users/me/"),
            200,
            "Independent owner",
          );
          expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
          await identity(staff, false);
          expect.soft(changed ? [] : await mail(), step + " inboxes").toEqual(complete);
        }
        await check("Dismissed");
        if (!worker) await expect.poll(() => profiles.length).toBe(3);
        expect(profiles).toEqual(worker ? [] : [204, 200, 200]);
        await account();
        await capture("dismissed");
        expect((await reader.reload())?.status()).toBe(200);
        await check("Reload");
        await account();
        await capture("reload");
        if (!worker) await expect.poll(() => profiles.length).toBe(4);
        expect(profiles).toEqual(worker ? [] : [204, 200, 200, 200]);
        expect(visit.landings).toBe(3);
        expect
          .soft(
            !changed &&
              reader.url() === origin + "/" &&
              !(await sourceNotice(reader).notice.isVisible()) &&
              !(await portalRoot(reader).isVisible()),
            "Quiet reload",
          )
          .toBe(true);
        expect
          .soft(changed ? [] : requests, "One request and exchange")
          .toEqual(["POST /members/api/send-magic-link/", "GET /members/"]);

        const guest = await openViewer();
        await guest.setViewportSize(viewport);
        await routeAssets(guest, pinnedPortal);
        const exposed = (body: string) =>
          body.includes(readerEmail) || body.includes(uuid) || body.includes(id);
        for (const [index, url] of [result.href, origin + "/", origin + "/"].entries()) {
          const res = await guest.request.get(url);
          expect(res.status()).toBe(200);
          if (worker && index === 2) expect(res.headers()["x-ghostflare-cache"]).toBe("HIT");
          expect.soft(changed || exposed(await res.text()), "Guest HTML").toBe(false);
        }
        await freshOpen(guest, "/", true);
        expect(await guestLinks(guest)).toEqual(["Sign in", "Subscribe"]);
        expect.soft(changed || exposed(await guest.content()), "Guest document").toBe(false);
        await identity(guest, false);
        await check("After guest");
      },
      { port: 3039 },
    );
  },
);
