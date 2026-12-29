import { expect } from "vitest";
import { json, readerEmail, staffLogin } from "./comment-fixture";
import { fixture } from "./fixture";
import { admin, identity, signOut, type MemberFixture, worker } from "./member-helpers";
import { memberMail, subscribeToDigest } from "./portal-email";
import { freshOpen, portalRoot, routeAssets } from "./portal-fixture";
import { singlePostFixture } from "./publication";
import { pinnedPortal } from "./subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
const sendPath = "/members/api/send-magic-link/";

export async function directSignIn(
  { page: staff, password, owner, openViewer, mailUrl, origin }: MemberFixture,
  viewport: { width: number; height: number },
  savedName?: { name: string; firstname: string },
) {
  await staffLogin(staff, fixture.email, password);
  await singlePostFixture(staff.request, origin);
  const reader = await openViewer();
  await reader.setViewportSize(viewport);
  const { uuid, newsletters, id, list } = await subscribeToDigest(staff, reader, mailUrl);
  if (savedName) {
    const saved = await reader.request.put(memberPath, { data: { name: savedName.name } });
    expect(saved.status(), "Save the name before signing out").toBe(200);
  }
  const mail = () => memberMail(mailUrl, [readerEmail, fixture.email]);
  const initialMail = await mail();
  expect(initialMail.filter(([to, action]) => to !== fixture.email || action !== null)).toEqual([
    [readerEmail, "signup"],
  ]);
  const delivery = [...initialMail, [readerEmail, "signin"], [readerEmail, "signin"]];
  const expected = {
    uuid,
    email: readerEmail,
    name: savedName?.name ?? null,
    status: "free",
    subscriptions: [],
    newsletters,
    enable_comment_notifications: true,
    email_suppression: { suppressed: false, info: null },
  };
  async function check(step: string, signedIn: boolean, requests: 0 | 1 | 2) {
    if (signedIn) {
      expect(await identity(reader, true, readerEmail)).toBe(uuid);
      const profile = await json(await reader.request.get(memberPath), 200, "Reader profile");
      expect(profile).toMatchObject({
        ...expected,
        firstname: savedName?.firstname ?? null,
        paid: false,
        subscribed: false,
      });
      expect
        .soft(changed ? [] : profile.newsletters, step + " selection")
        .toMatchObject(newsletters);
    } else {
      await identity(reader, false);
    }
    expect((await reader.request.get(admin + "users/me/")).status()).toBe(403);
    const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
    expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
    await identity(staff, false);
    expect(await list(readerEmail)).toMatchObject([{ ...expected, id, subscribed: true }]);
    const inboxes = await mail();
    expect
      .soft(changed ? [] : inboxes, step + " inboxes")
      .toEqual(delivery.slice(0, initialMail.length + requests));
  }

  await check("Before sign-out", true, 0);
  await signOut(reader);
  await check("Signed out", false, 0);
  const requests: string[] = [];
  const profiles: number[] = [];
  let landings = 0;
  reader.on("request", (req) => {
    const url = new URL(req.url());
    if (url.origin !== origin) return;
    if (url.pathname === "/" && req.isNavigationRequest() && req.frame() === reader.mainFrame())
      landings++;
    if (url.pathname === "/members/" || !["GET", "HEAD", "OPTIONS"].includes(req.method()))
      requests.push(req.method() + " " + url.pathname);
  });
  reader.on("response", (res) => {
    if (res.url() === origin + memberPath) profiles.push(res.status());
  });
  await routeAssets(reader, pinnedPortal);
  await reader.bringToFront();
  await freshOpen(reader, "/#/portal/signin");
  const portal = portalRoot(reader);

  async function requestCode() {
    await portal.getByRole("textbox", { name: /^Email/ }).fill(readerEmail);
    const [sent] = await Promise.all([
      reader.waitForResponse(
        (r) => r.url() === origin + sendPath && r.request().method() === "POST",
      ),
      portal.getByRole("button", { name: "Continue", exact: true }).click(),
    ]);
    expect(sent.status()).toBe(201);
    const input = sent.request().postDataJSON();
    expect([input.email, input.emailType]).toEqual([readerEmail, "signin"]);

    return sent;
  }
  const notice = worker
    ? reader.locator(".member-email-notice")
    : reader.frameLocator('iframe[title="portal-notification"]').locator(".gh-portal-notification");
  const close = worker
    ? notice.getByRole("button", { name: "Close notification", exact: true })
    : notice.locator('.gh-portal-notification-closeicon[alt="Close"]');

  return {
    reader,
    portal,
    requestCode,
    check,
    notice,
    close,
    profiles,
    requests,
    get landings() {
      return landings;
    },
  };
}
