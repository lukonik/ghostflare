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
import { freshOpen, portalRoot, routeAssets } from "./portal-fixture";
import { singlePostFixture } from "./publication";
import { inspectWelcome, sourceNotice } from "./source-notice";
import { pinnedPortal } from "./subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
const sendPath = "/members/api/send-magic-link/";

export const sequence = ["GET /members/api/integrity-token/", "POST " + sendPath, "GET /members/"];

export async function signupVisit(
  { page: staff, owner, password, openViewer, mailUrl, origin }: MemberFixture,
  viewport: { width: number; height: number },
  {
    portalName = true,
    expectedName = portalName
      ? { submitted: readerName, saved: readerName, first: "Harbor" }
      : { submitted: "", saved: null, first: null },
  }: {
    portalName?: boolean;
    expectedName?: { submitted: string; saved: string | null; first: string | null };
  } = {},
) {
  await staffLogin(staff, fixture.email, password);
  await singlePostFixture(staff.request, origin);
  if (!portalName) {
    const saved = await staff.request.put(settings, {
      data: { settings: [{ key: "portal_name", value: false }] },
    });
    await json(saved, 200, "Disable Name as Owner");
  }
  const site = await json(await staff.request.get(settings), 200, "Open signup");
  const access = site.settings.find(({ key }: { key: string }) => key === "members_signup_access");
  expect(access?.value).toBe("all");
  const nameField = site.settings.find(({ key }: { key: string }) => key === "portal_name");
  expect(nameField?.value).toBe(portalName);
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
      name: expectedName.saved,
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
    expect.soft(changed ? {} : profile, step + " free profile").toMatchObject({
      ...expectedMember,
      firstname: expectedName.first,
      paid: false,
      subscribed: false,
    });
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
    portalName,
    expectedName,
    requests,
    check,
    exchange,
    get landings() {
      return landings;
    },
  };
}

type SignupVisit = Awaited<ReturnType<typeof signupVisit>>;

// Exercise the same replacement link and fresh reads with or without a rejected submission.
export async function signupRetry(
  visit: SignupVisit,
  expired: Awaited<ReturnType<SignupVisit["exchange"]>>,
  capture: (step: string) => Promise<void>,
) {
  const { reader, check, profiles, requests, portalName } = visit;
  const { origin } = expired.result;
  const { notice } = sourceNotice(reader);
  const portal = portalRoot(reader);
  const name = portal.getByRole("textbox", { name: "Name", exact: true });
  const email = portal.getByRole("textbox", { name: /^Email/ });
  const submit = portal.getByRole("button", { name: "Sign up", exact: true });
  await submit.waitFor();
  expect
    .soft(
      !changed &&
        reader.url() === origin + (worker ? "/members/portal/" : "/") + "#/portal/signup" &&
        (portalName
          ? (await name.isEditable()) && (await name.inputValue()) === ""
          : (await name.count()) === 0) &&
        (await email.isEditable()) &&
        (await email.inputValue()) === "" &&
        !(await notice.isVisible()) &&
        !(await portal.locator('input[name="otc"]').count()),
      "Blank signup form",
    )
    .toBe(true);
  await check("Retry", "first");
  expect(visit.landings).toBe(3);
  expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
  await capture("retry");

  async function finish(dismiss?: () => Promise<void>) {
    const [integrity, sent] = await Promise.all([
      reader.waitForResponse((res) => res.url() === origin + "/members/api/integrity-token/"),
      reader.waitForResponse(
        (res) => res.url() === origin + sendPath && res.request().method() === "POST",
      ),
      submit.click(),
    ]);
    expect([integrity.status(), sent.status()]).toEqual([200, 201]);
    const input = sent.request().postDataJSON();
    expect
      .soft(changed ? [] : [input.name, input.email, input.emailType], "Replacement signup")
      .toEqual([visit.expectedName.submitted, readerEmail, "signup"]);
    if (!portalName) {
      const fields = ["autoRedirect", "email", "emailType", "integrityToken", "name", "requestSrc"];
      if (!worker) fields.push("urlHistory");
      const keys = Object.keys(input).sort();
      expect
        .soft(changed ? keys.filter((key) => key !== "name") : keys, "Request fields")
        .toEqual(fields);
      expect
        .soft(changed ? [] : [input.requestSrc, input.autoRedirect], "Signup source and return")
        .toEqual(["portal", true]);
      expect
        .soft(
          !changed && !!input.integrityToken && input.integrityToken === (await integrity.text()),
          "Replacement integrity",
        )
        .toBe(true);
      // Source records visit history in Ghost. The Worker does not collect this attribution.
      const history = await reader.evaluate(() => sessionStorage.getItem("ghost-history"));
      expect
        .soft(
          !changed &&
            (worker
              ? history === null && !("urlHistory" in input)
              : input.urlHistory?.length === 1 && JSON.stringify(input.urlHistory) === history),
          "Source history",
        )
        .toBe(true);
    }
    const title = portal.getByRole("heading", { name: /check your email/i });
    await title.waitFor();
    // The dismissal visit checks the title alongside the rest of the prompt.
    if (!dismiss) expect(await title.innerText()).toBe("Now check your email!");
    await capture("sent");
    await check("Before replacement exchange", "replacement");
    await dismiss?.();
    const fresh = await visit.exchange("fresh");
    const original = new URL(expired.response.url()).searchParams.get("token");
    expect
      .soft(
        !changed && new URL(fresh.response.url()).searchParams.get("token") !== original,
        "Distinct link",
      )
      .toBe(true);
    // Closing the standalone Worker document first loads the guest homepage.
    const welcomeLanding = worker && dismiss ? 5 : 4;
    const welcome = await inspectWelcome(reader, fresh.result, visit, welcomeLanding);
    expect
      .soft(changed ? "" : await welcome.message.innerText(), "Recovered signup")
      .toBe("You've successfully subscribed to " + fixture.site);
    expect(await welcome.message.locator("strong").innerText()).toBe(fixture.site);
    await capture("welcome");
    expect(profiles).toEqual(worker ? [204] : [204, 204, 204, 200]);
    await welcome.dismiss("close");
    const member = await check("Recovered", "complete");
    assert(member);
    if (!worker) await expect.poll(() => profiles.length).toBe(5);
    expect(profiles).toEqual(worker ? [204] : [204, 204, 204, 200, 200]);
    await welcome.account();
    await capture("recovered");
    expect((await reader.reload())?.status()).toBe(200);
    expect(await check("Recovered reload", "complete")).toEqual(member);
    await welcome.account();
    await capture("reload");
    if (!worker) await expect.poll(() => profiles.length).toBe(6);
    expect
      .soft(
        !changed &&
          reader.url() === origin + "/" &&
          visit.landings === welcomeLanding + 1 &&
          !(await notice.isVisible()) &&
          !(await portal.isVisible()),
        "Quiet member reload",
      )
      .toBe(true);
    expect
      .soft(changed ? [] : profiles, "Reads through recovery")
      .toEqual(worker ? [204] : [204, 204, 204, 200, 200, 200]);
    expect
      .soft(changed ? [] : requests, "One request and exchange per link")
      .toEqual([...sequence, ...sequence]);
  }
  return { name, email, submit, finish };
}
