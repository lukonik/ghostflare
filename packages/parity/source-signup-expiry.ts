import { assert, expect } from "vitest";
import { json, readerEmail, readerName, settings, staffLogin } from "./comment-fixture";
import { fixture } from "./fixture";
import {
  admin,
  followLink,
  identity,
  openMemberLink,
  type MemberFixture,
  worker,
} from "./member-helpers";
import { guestLinks, memberMail } from "./portal-email";
import { freshOpen, routeAssets } from "./portal-fixture";
import { singlePostFixture } from "./publication";
import { pinnedPortal } from "./subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
export const sendPath = "/members/api/send-magic-link/";

export async function signupVisit(
  { page: staff, owner, password, openViewer, mailUrl, origin }: MemberFixture,
  viewport: { width: number; height: number },
) {
  await staffLogin(staff, fixture.email, password);
  await singlePostFixture(staff.request, origin);
  const site = await json(await staff.request.get(settings), 200, "Open signup");
  const access = site.settings.find(({ key }: { key: string }) => key === "members_signup_access");
  expect(access?.value).toBe("all");
  const { newsletters } = await json(
    await staff.request.get(admin + "newsletters/"),
    200,
    "Default newsletter",
  );
  expect(newsletters).toHaveLength(1);
  const [{ id, name }] = newsletters;
  assert(id && name);

  const reader = await openViewer();
  await reader.setViewportSize(viewport);
  await routeAssets(reader, pinnedPortal);
  const requests: string[] = [];
  const profiles: number[] = [];
  let landings = 0;
  reader.on("request", (req) => {
    const url = new URL(req.url());
    if (url.origin !== origin) return;
    if (url.pathname === "/" && req.isNavigationRequest() && req.frame() === reader.mainFrame())
      landings++;
    if (
      url.pathname === "/members/" ||
      url.pathname === "/members/api/integrity-token/" ||
      !["GET", "HEAD", "OPTIONS"].includes(req.method())
    )
      requests.push(req.method() + " " + url.pathname);
  });
  reader.on("response", (res) => {
    if (res.url() === origin + memberPath) profiles.push(res.status());
  });

  // Only Ghost sends owner setup mail and the new-member alert.
  const mail = () => memberMail(mailUrl, [readerEmail, fixture.email]);
  const ownerMail = [fixture.email, null];
  const signup = [readerEmail, "signup"];
  const initial = worker ? [] : [ownerMail];
  const first = [...initial, signup];
  const replacement = [...first, signup];
  const complete = worker ? replacement : [...replacement, ownerMail];

  async function check(step: string, state: "initial" | "first" | "replacement" | "complete") {
    const saved = await json(await staff.request.get(admin + "members/"), 200, "Subscriber list");
    const me = await json(await staff.request.get(admin + "users/me/"), 200, "Independent owner");
    expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
    await identity(staff, false);
    expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
    const expected = { initial, first, replacement, complete }[state];
    await expect.poll(mail, { timeout: 5000 }).toEqual(expected);
    expect
      .soft(changed ? [...expected, signup] : await mail(), step + " inboxes")
      .toEqual(expected);
    if (state !== "complete") {
      await identity(reader, false);
      const cookies = await reader.context().cookies();
      const hasMemberCookie = cookies.some(({ name }) => name.startsWith("ghost-members-ssr"));
      expect.soft(changed || hasMemberCookie, step + " member cookies").toBe(false);
      expect.soft(changed ? 1 : saved.meta.pagination.total, step + " subscribers").toBe(0);
      expect(saved.members).toEqual([]);
      return;
    }
    const uuid = await identity(reader, true, readerEmail);
    assert(uuid && uuid !== owner.id);
    const expectedMember = {
      uuid,
      email: readerEmail,
      name: readerName,
      status: "free",
      subscriptions: [],
      newsletters: [{ id, name }],
      enable_comment_notifications: true,
      enable_updates_and_announcements: null,
      email_suppression: { suppressed: false, info: null },
    };
    expect(saved.meta.pagination.total).toBe(1);
    expect
      .soft(changed ? [] : saved.members, step + " single subscriber")
      .toMatchObject([{ ...expectedMember, subscribed: true }]);
    const profile = await json(await reader.request.get(memberPath), 200, "Reader profile");
    expect
      .soft(changed ? {} : profile, step + " free profile")
      .toMatchObject({ ...expectedMember, firstname: "Harbor", paid: false, subscribed: false });
    const memberId = saved.members[0].id;
    assert(memberId);
    return { uuid, memberId };
  }

  async function exchange(link: "expired" | "fresh") {
    const expired = link === "expired";
    const open = expired ? openMemberLink : followLink;
    const [response] = await Promise.all([
      reader.waitForResponse(
        (res) => new URL(res.url()).pathname === "/members/" && res.request().isNavigationRequest(),
      ),
      open(reader, mailUrl, "signup", expired ? 1 : 2, readerEmail),
    ]);
    const home = await response.request().redirectedTo()?.response();
    assert(home);
    expect([response.status(), home.status()]).toEqual([302, 200]);
    const result = new URL(response.headers().location, origin);
    const expected =
      origin +
      "/?action=signup&" +
      (expired ? "errorCode=TOKEN_EXPIRED&success=false" : "success=true");
    expect
      .soft(
        !changed &&
          result.href === expected &&
          home.url() === expected &&
          reader.url() === expected,
        expired ? "Expired signup redirect" : "Fresh signup redirect",
      )
      .toBe(true);
    if (expired) {
      expect
        .soft(
          changed || (await response.headerValue("set-cookie")) !== null,
          "No session on refusal",
        )
        .toBe(false);
    } else if (worker) {
      expect(home.headers()["cache-control"]).toBe("private, no-store");
      expect(home.headers()["x-ghostflare-cache"]).toBe("BYPASS");
    }
    if (worker) expect(response.headers()["cache-control"]).toContain("no-store");
    return { result, response };
  }

  await freshOpen(reader, "/", true);
  expect(await guestLinks(reader)).toEqual(["Sign in", "Subscribe"]);
  await check("Before signup", "initial");
  return {
    reader,
    profiles,
    requests,
    check,
    exchange,
    get landings() {
      return landings;
    },
  };
}
