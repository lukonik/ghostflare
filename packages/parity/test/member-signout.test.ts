import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { json, postPath, readerEmail, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import {
  admin,
  entitlementChecks,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { digest, guestLinks, memberMail, signOutFromAccount } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const pinnedPortal = worker ? undefined : process.env.PARITY_PORTAL_BUNDLE;
const site = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const otherEmail = "passenger@example.test";
const teaser = "A new sailing starts on Sunday.";

async function publish(staff: Page) {
  const { root } = JSON.parse(content(teaser).lexical);
  const { children } = JSON.parse(content(fixture.body).lexical).root;
  root.children.push({ type: "paywall", version: 1 }, ...children);
  const post = {
    title: fixture.title,
    lexical: JSON.stringify({ root }),
    status: "published",
    visibility: "members",
  };
  const created = await staff.request.post(admin + "posts/", { data: { posts: [post] } });
  const [saved] = (await json(created, 201, "Publish for members")).posts;
  expect(saved).toMatchObject({ slug: fixture.slug, status: "published", visibility: "members" });
}

async function addSubscriber(
  staff: Page,
  email: string,
  newsletters: { id: string; name: string }[],
) {
  const created = await staff.request.post(admin + "members/", {
    data: { members: [{ email, newsletters: newsletters.map(({ id }) => ({ id })) }] },
  });
  const [{ id, uuid }] = (await json(created, 201, "Add subscriber")).members;
  assert(id && uuid);
  return {
    id,
    profile: { uuid, email, newsletters, status: "free", enable_comment_notifications: true },
  };
}

async function article(page: Page, full: boolean, scene: string) {
  const response = await page.goto(postPath, { waitUntil: "load" });
  assert(response);
  expect(response.status(), scene).toBe(200);
  expect(response.request().redirectedFrom(), scene).toBeNull();
  if (worker && full) {
    expect(response.headers()["x-ghostflare-cache"]).toBe("BYPASS");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  const raw = await response.text();
  expect(raw.includes(teaser), scene).toBe(true);
  const marker = full ? fixture.body : "The morning ferry";
  const observed = changed ? (full ? teaser : raw + fixture.body) : raw;
  expect.soft(observed.includes(marker), scene + " article HTML").toBe(full);
  expect((await page.content()).includes(marker), scene + " DOM").toBe(full);
  const body = page.locator(".gh-content");
  expect(await body.getByText(teaser, { exact: true }).isVisible()).toBe(true);
  expect(await body.getByText(fixture.body, { exact: true }).isVisible(), scene).toBe(full);
  const prompt = body.locator(".gh-post-upgrade-cta");
  expect(await prompt.count()).toBe(full ? 0 : 1);
  if (!full) {
    for (const [name, action] of [
      ["Sign in", "signin"],
      ["Subscribe now", "signup"],
    ]) {
      const link = prompt.getByRole("link", { name, exact: true });
      expect(await link.isVisible()).toBe(true);
      expect(await link.getAttribute("href")).toBe("#/portal/" + action);
    }
  }
}

test.each(["default", "single", "all", "portal"])(
  "Member sign-out across browsers / %s",
  async (choice) => {
    await withMemberPublication(
      async ({ page: staff, owner, password, origin, mailUrl, openViewer, read }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        await publish(staff);
        const created = await staff.request.post(admin + "newsletters/", {
          data: { newsletters: [{ name: digest, subscribe_on_signup: false }] },
        });
        const [optional] = (await json(created, 201, "Add Sunday digest")).newsletters;
        const member = await addSubscriber(staff, readerEmail, [{ id: optional.id, name: digest }]);
        const other = await addSubscriber(staff, otherEmail, []);
        expect(other.id).not.toBe(member.id);
        expect(other.profile.uuid).not.toBe(member.profile.uuid);

        const first = await openViewer();
        const second = await openViewer();
        const unrelated = await openViewer();
        const entitlements = entitlementChecks();
        const delivery: string[][] = [];
        async function signIn(page: Page, email: string) {
          await page.goto("/");
          await identity(page, false);
          await requestLink(page, "signin", email);
          delivery.push([email, "signin"]);
          await followLink(page, mailUrl, "signin", delivery.length, email);
        }
        await signIn(first, readerEmail);
        await signIn(second, readerEmail);
        await signIn(unrelated, otherEmail);

        async function capture(page: Page, scene: string) {
          if (changed) return;
          await page.evaluate(() => document.fonts.ready.then(() => true));
          await page.screenshot({
            path: `test-results/member-signout/${site}-${choice}-${scene}.png`,
            animations: "disabled",
          });
        }

        async function anonymous(warm: boolean) {
          const response = await read(postPath);
          expect(response.status).toBe(200);
          const html = await response.text();
          expect(html.includes(teaser) && !html.includes("The morning ferry")).toBe(true);
          if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
        }

        async function check(stage: "before" | "after" | "return") {
          // Read the article first. An account lookup can clear an ended session on Ghost.
          const viewers = [
            ["second", second, stage === "before" || choice !== "all" ? member : undefined],
            ["first", first, stage === "after" ? undefined : member],
            ["unrelated", unrelated, other],
            ["owner", staff, undefined],
          ] as const;
          for (const [label, page, subscriber] of viewers) {
            const scene = stage + "-" + label;
            const expected = subscriber?.profile;
            await article(page, !!expected, scene);
            if (page === first || page === second) await capture(page, scene);
            const uuid = await identity(page, !!expected, expected?.email);
            expect
              .soft(
                changed ? (expected ? undefined : member.profile.uuid) : uuid,
                scene + " identity",
              )
              .toBe(expected?.uuid);
            if (expected) {
              const profile = await json(
                await page.request.get("/members/api/member/"),
                200,
                scene,
              );
              expect(profile).toMatchObject({ ...expected, paid: false, subscriptions: [] });
            }
            await entitlements(page, scene, expected);
            const me = await page.request.get(admin + "users/me/");
            if (page === staff) {
              const { users } = await json(me, 200, "Staff session retained");
              expect(users).toMatchObject([{ id: owner.id, email: fixture.email }]);
            } else {
              expect(me.status(), scene).toBe(403);
            }
          }
          await anonymous(true);
          const { members } = await json(await staff.request.get(admin + "members/"), 200, stage);
          expect(members).toHaveLength(2);
          for (const { id, profile } of [member, other]) {
            const record = members.find((row: { id: string }) => row.id === id);
            expect(record).toMatchObject({ id, ...profile });
            expect
              .soft(
                changed ? !record.subscribed : record.subscribed,
                stage + " " + profile.email + " subscription",
              )
              .toBe(profile.newsletters.length > 0);
          }
          expect(await memberMail(mailUrl, [readerEmail, otherEmail])).toEqual(delivery);
        }

        await anonymous(false);
        await anonymous(true);
        await check("before");
        if (choice === "portal") {
          await routeAssets(first, pinnedPortal);
          await freshOpen(first, "/#/portal/account");
          await portalRoot(first).getByText(readerEmail, { exact: true }).waitFor();
          await capture(first, "account");
          await signOutFromAccount(first, member.profile.uuid);
          expect(await guestLinks(first)).toEqual(["Sign in", "Subscribe"]);
          await capture(first, "guest");
        } else {
          const result = await first.evaluate(async (mode) => {
            const response = await fetch("/members/api/session/", {
              method: "DELETE",
              redirect: "error",
              ...(mode === "default"
                ? {}
                : {
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ all: mode === "all" }),
                  }),
            });
            return [response.status, (await response.text()).length];
          }, choice);
          expect(result).toEqual([204, 0]);
        }
        await check("after");
        await signIn(first, readerEmail);
        await check("return");
      },
      { port: 2997, secondReader: true },
    );
  },
);
