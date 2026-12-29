import type { Locator, Request } from "playwright";
import { assert, expect } from "vitest";
import { json, readerEmail, readerName, settings, staffLogin } from "./comment-fixture";
import { fixture } from "./fixture";
import {
  admin,
  followLink,
  identity,
  openMemberLink,
  requestLink,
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

  async function attempt(send: () => Promise<void>, status: 201 | 500) {
    const [integrity, sent] = await Promise.all([
      reader.waitForResponse((res) => res.url() === origin + "/members/api/integrity-token/"),
      reader.waitForResponse(
        (res) => res.url() === origin + sendPath && res.request().method() === "POST",
      ),
      send(),
    ]);
    expect([integrity.status(), sent.status()]).toEqual([200, status]);
    const input = sent.request().postDataJSON();
    expect
      .soft(changed ? [] : [input.name, input.email, input.emailType], "Replacement signup")
      .toEqual([visit.expectedName.submitted, readerEmail, "signup"]);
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
    if (!portalName) {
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
  }

  const failed: string[] = [];
  async function fail() {
    await reader.route(
      origin + sendPath,
      async (route) => {
        expect(route.request().method()).toBe("POST");
        await route.fulfill({ status: 500, json: {} });
      },
      { times: 1 },
    );
    await attempt(() => submit.click(), 500);
    failed.push(...sequence.slice(0, 2));
    expect(requests).toEqual([...sequence, ...failed]);
  }

  async function finish(dismiss?: () => Promise<void>, send = () => submit.click()) {
    await attempt(send, 201);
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
      .soft(changed ? [] : requests, "Signup attempts and exchanges")
      .toEqual([...sequence, ...failed, ...sequence]);
  }
  return { name, email, submit, finish, fail };
}

const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const nameWarning = "Enter your name";
const emailWarning = "Enter your email address";
const red = "rgb(240, 37, 37)";

function focused(control: Locator) {
  return control.evaluate((el) => document.hasFocus() && document.activeElement === el);
}

export async function emptySignupRetry(
  publication: MemberFixture,
  viewport: { width: number; height: number },
  scenario: "empty" | "keyboard",
) {
  const { origin, setMemberTime } = publication;
  assert(setMemberTime);
  const visit = await signupVisit(publication, viewport);
  const { reader, check, requests, profiles } = visit;
  const { notice } = sourceNotice(reader);
  const portal = portalRoot(reader);
  const warnings = portal.locator(worker ? '[role="alert"]' : ".gh-portal-input-labelcontainer p");
  const calls: string[] = [];
  function record(request: Request) {
    const url = new URL(request.url());
    if (url.origin === origin) calls.push(request.method() + " " + url.pathname);
  }
  async function capture(step: string) {
    if (step === "sent") {
      reader.off("request", record);
      expect.soft(changed ? [] : calls, "Only one replacement").toEqual(sequence.slice(0, 2));
      expect.soft(changed ? 1 : await warnings.count(), "Warnings cleared").toBe(0);
      expect.soft(changed ? 1 : await portal.locator("input").count(), "No code entry").toBe(0);
      const close = portal.getByRole("button", { name: "Close", exact: true });
      expect.soft(!changed && (await close.isVisible()), "Signup confirmation").toBe(true);
      expect
        .soft(
          !changed &&
            (await portal.evaluate(
              () => document.hasFocus() && document.activeElement === document.body,
            )),
          "Confirmation focus",
        )
        .toBe(true);
    }
    if (
      !changed &&
      ["empty", "typed", "email-only", "name-only", "corrected", "sent"].includes(step)
    ) {
      await reader.screenshot({
        animations: "disabled",
        path: `test-results/source-signup-${scenario}/${client}-${step}-${viewport.width}.png`,
      });
    }
  }

  await requestLink(reader, "signup", readerEmail);
  await check("Awaiting first use", "first");
  await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
  const expired = await visit.exchange("expired");
  await check("Refused", "first");
  expect(requests).toEqual(sequence);
  await notice.getByRole("link", { name: "Click here to retry", exact: true }).click();
  const { name, email, submit, finish } = await signupRetry(visit, expired, capture);
  expect.soft(!changed && (await focused(name)), "Initial Name focus").toBe(true);
  expect(await warnings.count()).toBe(0);
  expect(await name.getAttribute("aria-invalid")).toBeNull();
  expect(await email.getAttribute("aria-invalid")).toBeNull();
  const formUrl = reader.url();
  reader.on("request", record);

  async function rejected(
    step: string,
    active: Locator,
    values: [string, string],
    missing: "name" | "email" | "both",
  ) {
    await check(step, "first");
    const fields = [
      missing === "email" ? null : nameWarning,
      missing === "name" ? null : emailWarning,
    ];
    const expected = fields.filter(Boolean);
    const messages = await warnings.evaluateAll((items) =>
      items.map((el) => [
        el.textContent,
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        getComputedStyle(el).color,
      ]),
    );
    expect
      .soft(
        changed ? (missing === "both" ? [...messages].reverse() : []) : messages,
        step + " warnings",
      )
      .toEqual(expected.map((text) => [text, true, red]));
    expect.soft(!changed && (await focused(active)), step + " focus").toBe(true);
    expect
      .soft(changed ? [] : [await name.inputValue(), await email.inputValue()], step + " values")
      .toEqual(values);
    for (const [index, field] of [name, email].entries()) {
      const warning = fields[index];
      const state = await field.evaluate(async (el, errorColor) => {
        // Wait for the border transition when a warning appears or clears.
        await Promise.all(el.getAnimations().map((animation) => animation.finished));
        return [el.getAttribute("aria-invalid"), getComputedStyle(el).borderColor === errorColor];
      }, red);
      expect
        .soft(changed ? [] : state, step + (index ? " Email" : " Name"))
        .toEqual(warning ? ["true", true] : [null, false]);
      if (worker) {
        const alert = await field.evaluate((el) => {
          const id = el.getAttribute("aria-describedby");
          if (id === null) return null;
          const description = document.getElementById(id);
          return description?.getAttribute("role") === "alert" && description.textContent;
        });
        expect.soft(alert, step + " linked alert").toBe(warning ?? null);
      }
    }
    expect(
      (await name.isEditable()) && (await email.isEditable()) && (await submit.isEnabled()),
    ).toBe(true);
    expect(reader.url() === formUrl && visit.landings === 3).toBe(true);
    expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
    expect(requests).toEqual(sequence);
    expect.soft(changed ? ["extra"] : calls, step + " browser requests").toEqual([]);
    await capture(step);
  }

  return { reader, name, email, submit, rejected, finish };
}
