import { randomBytes } from "node:crypto";
import {
  addNewsletter,
  browseMembers,
  editMember,
  getMemberByUuid,
  registerMember,
} from "@ghostflare/database/members";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import {
  databaseRuntime,
  migratePosts,
  type TestDatabase,
} from "../../../packages/database/test/d1";
import { readSession, staffContext } from "../src/auth/staff";
import { handleMembers } from "../src/members";
import { members, verifyIdentity } from "../src/members/session";

const runtime = databaseRuntime();
let DB: TestDatabase;
const origin = "http://127.0.0.1:3000";
const settings = {
  ADMIN_ORIGIN: origin,
  STAFF_MAIL_URL: "http://127.0.0.1:3001/",
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
};
const oldEmail = "owner@example.test";
const newEmail = "new@example.test";
const mail: { to: string; subject: string; text: string }[] = [];

beforeAll(async () => {
  DB = await runtime.getD1Database("DB");
  await migratePosts(DB);
  await DB.prepare("INSERT INTO publication (id, title) VALUES (1, 'Harbor')").run();
});

beforeEach(async () => {
  await DB.batch([
    DB.prepare("DELETE FROM member_verification"),
    DB.prepare("DELETE FROM member_user"),
    DB.prepare("DELETE FROM newsletters WHERE slug = 'digest'"),
    DB.prepare("DELETE FROM staff_session"),
    DB.prepare("DELETE FROM staff_limit"),
  ]);
  mail.length = 0;
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    if (url.href !== settings.STAFF_MAIL_URL || init.redirect !== "manual")
      throw new Error("Unexpected mail transport");
    mail.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 201 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
afterAll(() => runtime.dispose());

async function request(
  path: string | URL,
  data?: object,
  headers?: Record<string, string>,
  method = data ? "POST" : "GET",
) {
  const response = await handleMembers(
    new Request(new URL(path, origin), {
      method,
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(data),
    }),
    { ...settings, DB },
  );
  if (!response) throw new Error("Missing member handler");
  expect(response.headers.get("Cache-Control")).toContain("private");
  return response;
}

function lastLink() {
  const value = mail
    .at(-1)
    ?.text.split("\n")
    .find((line) => line.startsWith(origin + "/members/?"));
  if (!value) throw new Error("Missing local member link");
  return new URL(value);
}

async function link(emailType: "signup" | "subscribe" | "signin", email = oldEmail) {
  const integrityToken = await (await request("/members/api/integrity-token/")).text();
  const before = mail.length;
  expect(
    (await request("/members/api/send-magic-link/", { email, emailType, integrityToken })).status,
  ).toBe(201);
  expect(mail.length).toBe(before + 1);
  return lastLink();
}

function cookies(response: Response) {
  const parts = response.headers.getSetCookie();
  expect(parts.length).toBe(2);
  return parts.map((value) => value.split(";")[0]).join("; ");
}

async function token(cookie: string) {
  const response = await request("/members/api/session/", undefined, { cookie });
  expect(response.status).toBe(200);
  return response.text();
}

async function signup() {
  const original = await link("signup");
  const cookie = cookies(await request(original));
  const {
    members: [reader],
  } = await browseMembers(DB, { email: oldEmail, limit: 1, offset: 0 });
  return { original, reader, cookie, identity: await token(cookie) };
}

function change(identity: string, email = newEmail, headers?: Record<string, string>) {
  return request("/members/api/member/email/", { identity, email }, headers);
}

async function refuse(link: URL) {
  const response = await request(link);
  expect(response.status).toBe(400);
  expect(response.headers.has("Location")).toBe(false);
  expect(response.headers.has("Set-Cookie")).toBe(false);
}

async function askForCode(emailType = "signin", includeOTC: boolean | string = true) {
  const integrityToken = await (await request("/members/api/integrity-token/")).text();
  const sent = await request("/members/api/send-magic-link/", {
    email: oldEmail,
    emailType,
    includeOTC,
    integrityToken,
  });
  expect(sent.status).toBe(201);
  const { otc_ref: ref } = await sent.json();
  return ref as string | undefined;
}

const verifyRoute = "/members/api/verify-otc/";

async function codeChallenge() {
  const otcRef = await askForCode();
  const email = mail.at(-1);
  const otc = email?.text.match(/Your verification code for Harbor: (\d{6})\b/)?.[1];
  if (!otc || !otcRef || !email) throw new Error("Missing sign-in code or reference");
  expect(email.subject === "🔑 Sign in to Harbor with code " + otc).toBe(true);
  const verify = async (fields?: object, headers?: Record<string, string>) => {
    const integrityToken = await (await request("/members/api/integrity-token/")).text();
    return request(verifyRoute, { otcRef, otc, integrityToken, ...fields }, headers);
  };
  const redirect = async (destination?: string) => {
    const response = await verify({ redirect: destination });
    expect(response.status).toBe(200);
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const { redirectUrl } = await response.json();
    return new URL(redirectUrl);
  };
  return {
    verify,
    redirect,
    companion: lastLink(),
    wrong: String((Number(otc) + 1) % 1_000_000).padStart(6, "0"),
  };
}

test("staff-only sign-in conceals membership and only explicit member sign-in offers a code", async () => {
  const ref = await askForCode();
  expect(typeof ref === "string" && /^[a-f0-9-]{36}$/.test(ref)).toBe(true);
  expect(mail.length).toBe(0);
  expect(await DB.prepare("SELECT count(*) n FROM member_verification").first("n")).toBe(0);
  expect(await askForCode("signup")).toBeUndefined();
  cookies(await request(lastLink()));
  expect(await askForCode("subscribe")).toBeUndefined();
  expect(await askForCode("signin", false)).toBeUndefined();
  expect(mail.some(({ text }) => text.includes("Your verification code"))).toBe(false);
  expect(typeof (await askForCode("signin", "true"))).toBe("string");
  const { verify } = await codeChallenge();
  expect((await verify({ otcRef: ref })).status).toBe(400);
  expect((await verify({ integrityToken: "" })).status).toBe(400);
  expect((await verify({}, { Origin: "https://other.example.test" })).status).toBe(400);
});

async function invalidCodeReturn(url: URL, cookie?: string) {
  const response = await request(url, undefined, cookie ? { cookie } : undefined);
  expect(response.status).toBe(302);
  expect(response.headers.has("Set-Cookie")).toBe(false);
  const destination = new URL(response.headers.get("Location")!);
  expect(destination.searchParams.get("errorCode") === "INVALID_TOKEN").toBe(true);
  expect(destination.searchParams.get("success") === "false").toBe(true);
}

test("a missing signup challenge cannot produce the expired link notice", async () => {
  await invalidCodeReturn(new URL("/members/?action=signup&token=missing", origin));
  expect(await DB.prepare("SELECT count(*) n FROM member_session").first("n")).toBe(0);
  expect(await DB.prepare("SELECT count(*) n FROM member_user").first("n")).toBe(0);
  expect(mail).toHaveLength(0);
});

async function checkInvalidProof(url: URL) {
  const proof = url.searchParams.get("otc_verification");
  if (!proof) throw new Error("Missing code return proof");
  const changed = proof.slice(0, -1) + (proof.endsWith("0") ? "1" : "0");
  for (const replacement of [null, changed, ""]) {
    const invalid = new URL(url);
    if (replacement === null) invalid.searchParams.delete("otc_verification");
    else invalid.searchParams.set("otc_verification", replacement);
    await invalidCodeReturn(invalid);
  }
}

test("only one code return succeeds and it retires the link without granting a staff session", async () => {
  await registerMember(DB, { email: oldEmail, name: "" });
  const { verify, redirect, companion } = await codeChallenge();
  const url = await redirect(origin + "/#/portal/account/");
  expect(url.origin === origin && url.pathname === "/members/").toBe(true);
  await checkInvalidProof(url);
  const returns = await Promise.all([request(url), request(url)]);
  const winners = returns.filter((response) => response.headers.has("Set-Cookie"));
  expect(winners.length).toBe(1);
  expect(
    winners[0].headers.get("Location") === origin + "/?action=signin&success=true#/portal/account/",
  ).toBe(true);
  const cookie = cookies(winners[0]);
  const profile = await request("/members/api/member/", undefined, { cookie });
  expect((await profile.json()).email === oldEmail).toBe(true);
  expect(await DB.prepare("SELECT count(*) n FROM staff_session").first("n")).toBe(0);
  expect((await verify()).status).toBe(400);
  expect((await request(companion)).headers.has("Set-Cookie")).toBe(false);
});

test("ordinary link use and time limits stay independent of code expiry", async () => {
  await registerMember(DB, { email: oldEmail, name: "" });
  const first = await codeChallenge();
  for (let i = 0; i < 7; i++) cookies(await request(first.companion));
  expect((await request(first.companion)).headers.has("Set-Cookie")).toBe(false);
  cookies(await request(await first.redirect()));
  const second = await codeChallenge();
  cookies(await request(second.companion));
  const redirect = await second.redirect();
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 601_000);
  try {
    expect((await request(second.companion)).headers.has("Set-Cookie")).toBe(false);
    expect((await request(redirect)).headers.has("Set-Cookie")).toBe(false);
    const outside = await second.redirect("https://other.example.test/");
    expect(outside.searchParams.has("r")).toBe(false);
    cookies(await request(outside));
  } finally {
    clock.mockRestore();
  }
  const third = await codeChallenge();
  cookies(await request(third.companion));
  const expired = await third.redirect();
  await DB.prepare("UPDATE member_verification SET expires_at = 0").run();
  // A previously opened link is outside the unused-code expiry flow.
  expect((await third.verify()).status).toBe(400);
  expect((await request(expired)).headers.has("Set-Cookie")).toBe(false);
});

test("an unused expired code returns private failure feedback and a new code signs in", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    await registerMember(DB, { email: oldEmail, name: "" });
    const first = await codeChallenge();
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    const url = await first.redirect(origin + "/#/portal/account/");
    const response = await request(url);
    expect(response.status).toBe(302);
    expect(
      response.headers.get("Location") ===
        origin + "/?action=signin&errorCode=TOKEN_EXPIRED&success=false#/portal/account/",
    ).toBe(true);
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect((await request(first.companion)).headers.has("Set-Cookie")).toBe(false);
    expect(await DB.prepare("SELECT uses FROM member_verification").first("uses")).toBe(0);
    expect(await DB.prepare("SELECT count(*) n FROM member_session").first("n")).toBe(0);
    expect(await DB.prepare("SELECT count(*) n FROM staff_session").first("n")).toBe(0);
    const replacement = await codeChallenge();
    expect((await first.verify()).status).toBe(400); // The new request pruned the old record.
    await invalidCodeReturn(url);
    const cookie = cookies(await request(await replacement.redirect()));
    const account = await request("/members/api/member/", undefined, { cookie });
    expect((await account.json()).email === oldEmail).toBe(true);
    expect(mail.map(({ to }) => to)).toEqual([oldEmail, oldEmail]);
  } finally {
    vi.useRealTimers();
  }
});

test("expiry feedback needs the correct code, an intact proof and the same current member", async () => {
  await registerMember(DB, { email: oldEmail, name: "" });
  const cookie = cookies(await request(await link("signup", "another@example.test")));
  const { verify, redirect, wrong } = await codeChallenge();
  const fresh = await redirect();
  await DB.prepare("UPDATE member_verification SET expires_at = 0").run();
  await invalidCodeReturn(fresh);
  expect((await verify({ otc: wrong })).status).toBe(400);
  expect((await verify({}, { cookie })).status).toBe(409);
  const expired = await redirect();
  await invalidCodeReturn(expired, cookie);
  for (const field of ["token", "action", "otc_verification"]) {
    const duplicate = new URL(expired);
    duplicate.searchParams.append(field, duplicate.searchParams.get(field)!);
    await invalidCodeReturn(duplicate);
  }
  await checkInvalidProof(expired);
  // Even if a deadline changes between requests, a failure proof cannot sign in.
  await DB.prepare("UPDATE member_verification SET expires_at = ?")
    .bind(Date.now() + 60_000)
    .run();
  await invalidCodeReturn(expired);
  await DB.prepare("UPDATE member_verification SET expires_at = 0").run();
  await DB.prepare("UPDATE member_user SET email = ? WHERE email = ?")
    .bind(newEmail, oldEmail)
    .run();
  await registerMember(DB, { email: oldEmail, name: "Replacement" });
  await invalidCodeReturn(expired);
  expect((await verify()).status).toBe(400);
  expect(await DB.prepare("SELECT count(*) n FROM member_session").first("n")).toBe(1);
});

test("a code cannot replace another active member or follow a reassigned address", async () => {
  const { identity } = await signup();
  const { verify, redirect } = await codeChallenge();
  const url = await redirect();
  const cookie = cookies(await request(await link("signup", "other@example.test")));
  expect((await verify({}, { cookie })).status).toBe(409);
  expect((await request(url, undefined, { cookie })).headers.has("Set-Cookie")).toBe(false);
  expect((await change(identity)).status).toBe(201);
  cookies(await request(lastLink()));
  await registerMember(DB, { email: oldEmail, name: "Replacement" });
  expect((await request(url)).headers.has("Set-Cookie")).toBe(false);
});

test("code attempts are limited across networks per reference and across references per network", async () => {
  await registerMember(DB, { email: oldEmail, name: "" });
  const { verify, wrong } = await codeChallenge();
  for (let i = 1; i <= 5; i++)
    expect((await verify({ otc: wrong }, { "CF-Connecting-IP": "10.0.0." + i })).status).toBe(400);
  expect((await verify({}, { "CF-Connecting-IP": "10.0.0.6" })).status).toBe(429);
  for (let i = 1; i <= 9; i++)
    expect(
      (await verify({ otcRef: crypto.randomUUID() }, { "CF-Connecting-IP": "2001:db8::" + i }))
        .status,
    ).toBe(400);
  expect(
    (await verify({ otcRef: crypto.randomUUID() }, { "CF-Connecting-IP": "2001:db8::a" })).status,
  ).toBe(429);
});

test("the publication's read-only entitlement response is separate from member identity", async () => {
  const { reader, cookie, identity } = await signup();
  const path = "/members/api/entitlements";
  const response = await request(path, undefined, { cookie });
  expect(response.status).toBe(200);
  expect(response.headers.has("Content-Type")).toBe(false);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  const ctx = members(new Request(origin), { ...settings, DB });
  expect(await verifyIdentity(ctx, identity)).toEqual({ uuid: reader.uuid, email: oldEmail });
  expect(await verifyIdentity(ctx, await response.text())).toBeUndefined();
  expect(mail.length).toBe(1);
  expect(
    (await request("/members/api/session/", { all: false }, { cookie }, "DELETE")).status,
  ).toBe(204);
  const guest = await request(path, undefined, { cookie });
  expect(guest.status).toBe(204);
  expect(guest.headers.get("Cache-Control")).toContain("no-store");
  expect((await guest.text()).length).toBe(0);
});

const suppression = "/members/api/member/suppression/";

test("re-enabling email clears only the signed-in reader's flag and keeps the session and consent", async () => {
  const { reader, cookie } = await signup();
  await DB.prepare("UPDATE member_profile SET email_disabled = 1 WHERE uuid = ?")
    .bind(reader.uuid)
    .run();
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  const restore = await request(suppression, undefined, headers, "DELETE");
  expect(restore.status).toBe(204);
  expect(await restore.text()).toBe("");
  expect(restore.headers.has("Content-Type")).toBe(false);
  expect(restore.headers.has("Set-Cookie")).toBe(false);
  expect(restore.headers.get("Cache-Control")).toContain("no-store");
  const account = await request("/members/api/member/", undefined, { cookie });
  expect(await account.json()).toMatchObject({
    uuid: reader.uuid,
    email: oldEmail,
    newsletters: reader.newsletters.map(({ id }) => ({ id })),
    enable_comment_notifications: true,
    email_suppression: { suppressed: false, info: null },
  });
  expect((await request(suppression, undefined, { cookie }, "DELETE")).status).toBe(204);
  expect(mail.length).toBe(1);
});

test("anonymous, staff-only and signed-out requests cannot restore a member's email", async () => {
  const { reader, cookie, identity } = await signup();
  await DB.prepare("UPDATE member_profile SET email_disabled = 1").run();
  const owner = staffContext(new Request(origin), { ...settings, DB });
  const { headers } = await owner.auth.api.verifiedSession({
    body: { userId: "owner" },
    returnHeaders: true,
  });
  const staff = headers.get("set-cookie")!.split(";")[0];
  const checkOwner = () =>
    readSession(
      staffContext(new Request(origin, { headers: { cookie: staff } }), { ...settings, DB }),
    );
  expect((await checkOwner())?.user.email).toBe(oldEmail);
  expect(
    (await request("/members/api/session/", { all: false }, { cookie }, "DELETE")).status,
  ).toBe(204);
  for (const active of [undefined, staff, cookie]) {
    const credentials = active ? { cookie: active } : undefined;
    const denied = await request(
      suppression,
      { identity, uuid: reader.uuid },
      credentials,
      "DELETE",
    );
    expect(denied.status).toBe(401);
    expect(await denied.json()).toMatchObject({
      errors: [{ type: "UnauthorizedError", message: "You must be signed in to do this." }],
    });
    expect(denied.headers.has("Set-Cookie")).toBe(false);
  }
  expect((await checkOwner())?.user.id).toBe("owner");
  expect((await getMemberByUuid(DB, reader.uuid))?.email_suppression.suppressed).toBe(true);
});

test("a switched session, cross-origin request or reassigned address cannot target another reader", async () => {
  const { reader, cookie, identity } = await signup();
  expect((await change(identity)).status).toBe(201);
  cookies(await request(lastLink()));
  const replacement = cookies(await request(await link("signup", oldEmail)));
  await DB.prepare("UPDATE member_profile SET email_disabled = 1").run();
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  expect(
    (await request(suppression, undefined, { ...headers, cookie: replacement }, "DELETE")).status,
  ).toBe(409);
  expect(
    (
      await request(
        suppression,
        undefined,
        { ...headers, Origin: "https://other.example.test" },
        "DELETE",
      )
    ).status,
  ).toBe(400);
  expect(await DB.prepare("SELECT sum(email_disabled) n FROM member_profile").first("n")).toBe(2);
  const other = await request("/members/api/member/", undefined, { cookie: replacement });
  const { uuid } = await other.json();
  const path = suppression + "?uuid=" + uuid;
  expect((await request(path, { uuid, email: oldEmail, identity }, headers, "DELETE")).status).toBe(
    204,
  );
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    email: newEmail,
    email_suppression: { suppressed: false },
  });
  expect(await getMemberByUuid(DB, uuid)).toMatchObject({
    email: oldEmail,
    email_suppression: { suppressed: true },
  });
});

test("a configured bulk provider or missing member profile cannot report successful removal", async () => {
  const { reader, cookie } = await signup();
  await DB.prepare("UPDATE member_profile SET email_disabled = 1").run();
  const configured = await handleMembers(
    new Request(new URL(suppression, origin), {
      method: "DELETE",
      headers: { cookie, Origin: origin },
    }),
    { ...settings, DB, BULK_MAIL_URL: "http://127.0.0.1:3001/bulk-mail/" },
  );
  expect(configured?.status).toBe(503);
  expect((await getMemberByUuid(DB, reader.uuid))?.email_suppression.suppressed).toBe(true);
  expect(mail.length).toBe(1);
  await DB.prepare("DELETE FROM member_profile WHERE uuid = ?").bind(reader.uuid).run();
  expect((await request(suppression, undefined, { cookie }, "DELETE")).status).toBe(401);
});

test("only confirmation changes the same free identity and old sign-in and signup links never follow a reassigned address", async () => {
  const { original, reader, cookie, identity } = await signup();
  const signin = await link("signin");
  await editMember(DB, reader.uuid, { newsletters: [] });
  cookies(await request(original));
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  const sent = await change(identity, "  " + newEmail + "  ", headers);
  expect(sent.status).toBe(201);
  expect(await sent.text()).toBe("Created.");
  expect(mail.map(({ to }) => to)).toEqual([oldEmail, oldEmail, newEmail]);
  expect(mail.at(-1)?.subject).toBe("📫 Confirm your email update for Harbor!");
  const confirmation = lastLink();
  expect(confirmation.searchParams.get("action")).toBe("updateEmail");
  expect(confirmation.searchParams.has("r")).toBe(false);
  const person = () => getMemberByUuid(DB, reader.uuid);
  expect(await person()).toMatchObject({ id: reader.id, email: oldEmail, newsletters: [] });
  confirmation.searchParams.set("r", origin + "/ghost/");
  const done = await request(confirmation, undefined, { cookie });
  expect(done.status).toBe(302);
  expect(done.headers.get("Location") === origin + "/?action=updateEmail&success=true").toBe(true);
  for (const active of [cookie, cookies(done)]) {
    const account = await request("/members/api/member/", undefined, { cookie: active });
    expect(await account.json()).toMatchObject({
      uuid: reader.uuid,
      email: newEmail,
      newsletters: [],
    });
  }
  expect(await person()).toMatchObject({ id: reader.id, email: newEmail, newsletters: [] });
  expect(await DB.prepare("SELECT email FROM staff_user WHERE id = 'owner'").first("email")).toBe(
    oldEmail,
  );
  await registerMember(DB, { email: oldEmail, name: "Replacement" });
  await refuse(confirmation);
  expect((await change(identity)).status).toBe(401);
  for (const previous of [signin, original]) {
    const stale = await request(previous);
    expect(stale.headers.has("Set-Cookie")).toBe(false);
    expect(new URL(stale.headers.get("Location")!).searchParams.get("success")).toBe("false");
  }
  expect(mail.length).toBe(3);
});

test("an expired email link keeps the session and a fresh request works", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { reader, cookie, identity } = await signup();
    expect((await change(identity)).status).toBe(201);
    const expired = lastLink();
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    const response = await request(expired, undefined, { cookie });
    expect(response.status).toBe(302);
    expect(
      response.headers.get("Location") ===
        origin + "/?action=updateEmail&errorCode=TOKEN_EXPIRED&success=false",
    ).toBe(true);
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await DB.prepare("SELECT count(*) n FROM member_session").first("n")).toBe(1);
    const account = await request("/members/api/member/", undefined, { cookie });
    expect(await account.json()).toMatchObject({ uuid: reader.uuid, email: oldEmail });
    const person = () => getMemberByUuid(DB, reader.uuid);
    expect(await person()).toMatchObject({ id: reader.id, email: oldEmail });
    expect(mail.map(({ to }) => to)).toEqual([oldEmail, newEmail]);

    expect((await change(await token(cookie))).status).toBe(201);
    const replacement = lastLink();
    expect(replacement.href !== expired.href).toBe(true);
    await refuse(expired); // The next request prunes expired challenges.
    cookies(await request(replacement, undefined, { cookie }));
    expect(await person()).toMatchObject({ id: reader.id, email: newEmail });
    expect(mail.map(({ to }) => to)).toEqual([oldEmail, newEmail, newEmail]);
  } finally {
    vi.useRealTimers();
  }
});

test("only a well-formed, unused and current email change can report expiry", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { reader, identity } = await signup();
    const signin = await link("signin");
    signin.searchParams.set("action", "updateEmail");
    expect((await change(identity)).status).toBe(201);
    const used = lastLink();
    const duplicate = new URL(used);
    duplicate.searchParams.append("action", "updateEmail");
    await refuse(duplicate);
    expect((await change(identity)).status).toBe(201);
    const pending = lastLink();
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    await refuse(used);
    await refuse(signin);
    const unknown = new URL(pending);
    unknown.searchParams.set("token", "unknown");
    await refuse(unknown);
    for (const field of ["token", "action", "otc_verification"]) {
      const malformed = new URL(pending);
      malformed.searchParams.append(field, "invalid");
      await refuse(malformed);
    }
    await editMember(DB, reader.uuid, { name: "Reader" });
    await refuse(pending);
    expect((await getMemberByUuid(DB, reader.uuid))?.email).toBe(oldEmail);
  } finally {
    vi.useRealTimers();
  }
});

test("a name save keeps the original email link and does not revive a competing change", async () => {
  const { reader, cookie, identity } = await signup();
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  const rename = (name: string) => request("/members/api/member/", { name }, headers, "PUT");
  expect((await change(identity, "other@example.test")).status).toBe(201);
  const competing = lastLink();
  expect((await change(identity)).status).toBe(201);
  const original = lastLink();
  for (const name of ["Harbor", "Harbor Reader"]) {
    const saved = await rename(name);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ uuid: reader.uuid, name, email: oldEmail });
  }
  expect(mail.length).toBe(3);
  const confirmed = await request(original, undefined, { cookie });
  expect(confirmed.status).toBe(302);
  const updated = await token(cookies(confirmed));
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    id: reader.id,
    name: "Harbor Reader",
    email: newEmail,
  });
  expect((await change(updated, oldEmail)).status).toBe(201);
  cookies(await request(lastLink()));
  expect((await rename("Returned")).status).toBe(200);
  await refuse(competing);
  await refuse(original);
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    name: "Returned",
    email: oldEmail,
  });
});

test("adding a newsletter keeps the pending email change and both selections", async () => {
  const digest = await addNewsletter(
    DB,
    { name: "Sunday digest", slug: "digest", description: null, subscribe_on_signup: false },
    "owner",
  );
  if (!digest) throw new Error("Missing optional newsletter");
  const { reader, cookie, identity } = await signup();
  const [primary] = reader.newsletters;
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  const select = (...ids: string[]) =>
    request("/members/api/member/", { newsletters: ids.map((id) => ({ id })) }, headers, "PUT");
  expect((await select(digest.id)).status).toBe(200);
  expect((await change(identity)).status).toBe(201);
  const original = lastLink();
  const saved = await select(digest.id, primary.id);
  expect(saved.status).toBe(200);
  const newsletters = [{ id: primary.id }, { id: digest.id }];
  expect(await saved.json()).toMatchObject({ uuid: reader.uuid, email: oldEmail, newsletters });
  expect(mail.map(({ to }) => to)).toEqual([oldEmail, newEmail]);
  const result = await request(original, undefined, { cookie });
  expect(result.status).toBe(302);
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    id: reader.id,
    email: newEmail,
    newsletters,
  });
});

test("only the signed-in single switch needs the public newsletter record", async () => {
  const { cookie, reader } = await signup();
  const [primary] = reader.newsletters;
  const directory = async (session?: string) => {
    const response = await request(
      "/members/portal/newsletters/",
      undefined,
      session ? { cookie: session } : undefined,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    return (await response.json()).newsletters;
  };
  const compact = [
    {
      id: primary.id,
      uuid: primary.uuid,
      name: primary.name,
      description: null,
      sort_order: 0,
      subscribe_on_signup: true,
    },
  ];
  expect(await directory(cookie)).toEqual(compact);
  await DB.prepare("UPDATE publication SET comments_enabled = 'off'").run();
  try {
    expect(await directory()).toEqual(compact);
    expect(await directory(cookie)).toEqual([
      {
        ...compact[0],
        slug: primary.slug,
        visibility: primary.visibility,
        sender_email: null,
        created_at: expect.any(String),
        updated_at: expect.any(String),
      },
    ]);
    expect(await directory()).toEqual(compact);
  } finally {
    await DB.prepare("UPDATE publication SET comments_enabled = 'all'").run();
  }
});

test.each(["off", "on"])(
  "turning %s comment notifications preserves the pending change and newsletter selection",
  async (direction) => {
    const { reader, cookie, identity } = await signup();
    expect(reader.enable_comment_notifications).toBe(true);
    const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
    const save = (enabled: boolean) =>
      request("/members/api/member/", { enable_comment_notifications: enabled }, headers, "PUT");
    const enabled = direction === "on";
    if (enabled) {
      const initial = await save(false);
      expect(initial.status).toBe(200);
      expect(await initial.json()).toMatchObject({ enable_comment_notifications: false });
    }
    expect((await change(identity)).status).toBe(201);
    const pending = lastLink();
    const saved = await save(enabled);
    expect(saved.status).toBe(200);
    const expected = {
      enable_comment_notifications: enabled,
      uuid: reader.uuid,
      newsletters: [{ id: reader.newsletters[0].id }],
    };
    expect(await saved.json()).toMatchObject({ ...expected, email: oldEmail });
    const result = await request(pending, undefined, { cookie });
    expect(result.status).toBe(302);
    expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
      ...expected,
      id: reader.id,
      email: newEmail,
    });
    expect(mail.map(({ to }) => to)).toEqual([oldEmail, newEmail]);
  },
);

const unsubscribeAll = { newsletters: [], enable_comment_notifications: false };

test("unsubscribing from all emails keeps the pending address change and both opt-outs", async () => {
  const { reader, cookie, identity } = await signup();
  expect(reader.newsletters).toHaveLength(1);
  expect(reader.enable_comment_notifications).toBe(true);
  expect((await change(identity)).status).toBe(201);
  const pending = lastLink();
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  const saved = await request("/members/api/member/", unsubscribeAll, headers, "PUT");
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({
    uuid: reader.uuid,
    email: oldEmail,
    ...unsubscribeAll,
  });
  expect((await request(pending, undefined, { cookie })).status).toBe(302);
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    id: reader.id,
    email: newEmail,
    ...unsubscribeAll,
  });
  expect(mail.map(({ to }) => to)).toEqual([oldEmail, newEmail]);
});

test("a failed unsubscribe rolls back the comment flag and pending email version", async () => {
  const { reader, identity } = await signup();
  expect((await change(identity)).status).toBe(201);
  const pending = lastLink();
  const session = await DB.prepare("SELECT id FROM member_session").first<string>("id");
  if (!session) throw new Error("Missing member session");
  await DB.prepare(`CREATE TRIGGER reject_unsubscribe BEFORE DELETE ON member_newsletters BEGIN
    SELECT RAISE(ABORT, 'rejected unsubscribe'); END`).run();
  try {
    await expect(editMember(DB, reader.uuid, unsubscribeAll, session)).rejects.toThrow(
      /rejected unsubscribe/,
    );
  } finally {
    await DB.prepare("DROP TRIGGER reject_unsubscribe").run();
  }
  cookies(await request(pending));
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    email: newEmail,
    enable_comment_notifications: true,
    newsletters: reader.newsletters,
  });
});

test.each(["signed link", "retained newsletter", "comments on", "extra field"])(
  "unsubscribe cannot restore an email link invalidated by a different edit / %s",
  async (edit) => {
    const { reader, cookie, identity } = await signup();
    expect((await change(identity)).status).toBe(201);
    const stale = lastLink();
    const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
    const save = (fields: object) => request("/members/api/member/", fields, headers, "PUT");
    if (edit === "signed link") {
      expect(await editMember(DB, reader.uuid, unsubscribeAll)).toBe(true);
    } else {
      const other = {
        "retained newsletter": { newsletters: [{ id: reader.newsletters[0].id }] },
        "comments on": { enable_comment_notifications: true },
        "extra field": { name: "Reader" },
      }[edit];
      expect((await save({ ...unsubscribeAll, ...other })).status).toBe(200);
    }
    expect((await save(unsubscribeAll)).status).toBe(200);
    await refuse(stale);
    expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
      email: oldEmail,
      ...unsubscribeAll,
    });
  },
);

test("a failed comment preference write rolls back the pending email version", async () => {
  const { reader, identity } = await signup();
  expect((await change(identity)).status).toBe(201);
  const pending = lastLink();
  const session = await DB.prepare("SELECT id FROM member_session").first<string>("id");
  if (!session) throw new Error("Missing member session");
  await DB.prepare(`CREATE TRIGGER reject_comment_preference BEFORE UPDATE OF enable_comment_notifications
    ON member_profile BEGIN SELECT RAISE(ABORT, 'rejected preference'); END`).run();
  try {
    await expect(
      editMember(DB, reader.uuid, { enable_comment_notifications: false }, session),
    ).rejects.toThrow(/rejected preference/);
  } finally {
    await DB.prepare("DROP TRIGGER reject_comment_preference").run();
  }
  cookies(await request(pending));
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    email: newEmail,
    enable_comment_notifications: true,
    newsletters: reader.newsletters,
  });
});

test("a comment preference save cannot restore an email link invalidated by another write", async () => {
  const { reader, cookie, identity } = await signup();
  expect((await change(identity)).status).toBe(201);
  const stale = lastLink();
  const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
  const fields = { enable_comment_notifications: false };
  // A signed-link edit has no account session and must not advance a pending change.
  expect(await editMember(DB, reader.uuid, fields)).toBe(true);
  expect((await request("/members/api/member/", fields, headers, "PUT")).status).toBe(200);
  await refuse(stale);
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({ email: oldEmail, ...fields });
});

test("a failed subscription insert rolls back the pending email version with the selection", async () => {
  const { reader, identity } = await signup();
  await editMember(DB, reader.uuid, { newsletters: [] });
  expect((await change(identity)).status).toBe(201);
  const pending = lastLink();
  const session = await DB.prepare("SELECT id FROM member_session").first<string>("id");
  if (!session) throw new Error("Missing member session");
  await DB.prepare(`CREATE TRIGGER reject_membership BEFORE INSERT ON member_newsletters BEGIN
    SELECT RAISE(ABORT, 'rejected subscription'); END`).run();
  try {
    await expect(
      editMember(DB, reader.uuid, { newsletters: [reader.newsletters[0].id] }, session),
    ).rejects.toThrow(/rejected subscription/);
  } finally {
    await DB.prepare("DROP TRIGGER reject_membership").run();
  }
  cookies(await request(pending));
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    email: newEmail,
    newsletters: [],
  });
});

test("a newsletter edit cannot revive a pending address invalidated by a combined edit", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { reader, cookie, identity } = await signup();
    const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
    expect((await change(identity)).status).toBe(201);
    const stale = lastLink();
    const edit = (fields: object) => request("/members/api/member/", fields, headers, "PUT");
    expect((await edit({ name: "Reader", newsletters: [] })).status).toBe(200);
    const newsletters = [{ id: reader.newsletters[0].id }];
    expect((await edit({ newsletters })).status).toBe(200);
    await refuse(stale);
    expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({ email: oldEmail, newsletters });
  } finally {
    vi.useRealTimers();
  }
});

test("a rejected newsletter edit leaves the pending email and selection intact", async () => {
  const { reader, cookie, identity } = await signup();
  expect((await change(identity)).status).toBe(201);
  const pending = lastLink();
  const wrong = { cookie, "X-Ghostflare-Member": "other" };
  const edit = await request("/members/api/member/", { newsletters: [] }, wrong, "PUT");
  expect(edit.status).toBe(409);
  await DB.prepare("UPDATE member_session SET expires_at = 1").run();
  const session = await DB.prepare("SELECT id FROM member_session").first<string>("id");
  if (!session) throw new Error("Missing member session");
  expect(await editMember(DB, reader.uuid, { newsletters: [] }, session)).toBe(false);
  cookies(await request(pending));
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
    id: reader.id,
    email: newEmail,
    newsletters: reader.newsletters,
  });
});

test("a name save cannot restore a stale link after a combined preference edit", async () => {
  // A profile version must advance even when the writes share a millisecond.
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { reader, cookie, identity } = await signup();
    const headers = { cookie, "X-Ghostflare-Member": reader.uuid };
    expect((await change(identity)).status).toBe(201);
    const stale = lastLink();
    const edit = (fields: object) => request("/members/api/member/", fields, headers, "PUT");
    expect((await edit({ name: "First", newsletters: [] })).status).toBe(200);
    expect((await edit({ name: "Second" })).status).toBe(200);
    await refuse(stale);
    expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({
      name: "Second",
      email: oldEmail,
      newsletters: [],
    });
  } finally {
    vi.useRealTimers();
  }
});

test("a rejected name save leaves the pending email and member untouched", async () => {
  const { reader, cookie, identity } = await signup();
  expect((await change(identity)).status).toBe(201);
  const confirmation = lastLink();
  const wrong = { cookie, "X-Ghostflare-Member": "other" };
  expect((await request("/members/api/member/", { name: "Wrong" }, wrong, "PUT")).status).toBe(409);
  await DB.prepare("UPDATE member_session SET expires_at = 1").run();
  const session = await DB.prepare("SELECT id FROM member_session").first<string>("id");
  if (!session) throw new Error("Missing member session");
  expect(await editMember(DB, reader.uuid, { name: "Expired" }, session)).toBe(false);
  cookies(await request(confirmation));
  expect(await getMemberByUuid(DB, reader.uuid)).toMatchObject({ name: null, email: newEmail });
});

test.each(["signup", "subscribe"] as const)(
  "two pending %s links confirm one reader without resetting preferences",
  async (action) => {
    const first = await link(action);
    const second = await link(action);
    cookies(await request(first));
    const {
      members: [reader],
    } = await browseMembers(DB, { limit: 1, offset: 0 });
    expect(reader.newsletters.length).toBe(1);
    await editMember(DB, reader.uuid, { newsletters: [] });
    const cookie = cookies(await request(second));
    const response = await request("/members/api/member/", undefined, { cookie });
    const { uuid, newsletters } = await response.json();
    expect({ uuid, newsletters }).toEqual({ uuid: reader.uuid, newsletters: [] });
    const pending = await link("signup", newEmail);
    expect((await change(await token(cookie), "New@Example.Test")).status).toBe(201);
    expect(mail.at(-1)?.to).toBe("New@Example.Test");
    const updated = cookies(await request(lastLink()));
    expect((await getMemberByUuid(DB, reader.uuid))?.email).toBe("New@Example.Test");
    expect((await request(pending)).headers.has("Set-Cookie")).toBe(false);
    await registerMember(DB, { email: oldEmail, name: "Replacement" });
    expect((await request(second)).headers.has("Set-Cookie")).toBe(false);
    const count = mail.length;
    expect((await change(await token(updated), oldEmail.toUpperCase())).status).toBe(201);
    expect(mail.length).toBe(count);
    cookies(await request(await link("signin", newEmail)));
  },
);

test("pre-upgrade links work until a change retires outstanding challenges for both addresses", async () => {
  const before = await link("signup");
  const unbind = () =>
    DB.prepare("UPDATE member_verification SET value = json_remove(value, '$.uuid')").run();
  await unbind();
  const cookie = cookies(await request(before));
  cookies(await request(before));
  const existing = await link("signin");
  const pending = await link("signin");
  const other = await link("signup", newEmail);
  await unbind();
  cookies(await request(existing));
  expect((await change(await token(cookie))).status).toBe(201);
  cookies(await request(lastLink()));
  await registerMember(DB, { email: oldEmail, name: "Other" });
  for (const previous of [existing, pending, other, before]) {
    const stale = await request(previous);
    expect(stale.headers.has("Set-Cookie")).toBe(false);
  }
});

test("only a verified member spends their email budget and changing address does not reset it", async () => {
  const { identity, cookie } = await signup();
  const route = "/members/api/member/email/";
  expect((await request(route, { email: newEmail }, { cookie })).status).toBe(403);
  expect((await change("invalid", newEmail, { cookie })).status).toBe(401);
  expect((await change(identity, newEmail, { Origin: "https://other.example.test" })).status).toBe(
    400,
  );
  expect(
    (await change(identity, newEmail, { cookie, "X-Ghostflare-Member": "other" })).status,
  ).toBe(409);
  expect(mail.length).toBe(1);
  for (let i = 0; i < 5; i++) {
    expect(
      (
        await change(identity, "change-" + i + "@example.test", {
          "CF-Connecting-IP": "10.0.0." + i,
        })
      ).status,
    ).toBe(201);
  }
  const fresh = await token(cookies(await request(lastLink())));
  const blocked = await change(fresh);
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(mail.length).toBe(6);
});

test("an occupied destination, a competing confirmation or a new billing relationship cannot grant access", async () => {
  const { identity, reader } = await signup();
  expect((await change(identity)).status).toBe(201);
  const occupied = lastLink();
  await registerMember(DB, { name: "Other", email: newEmail });
  await refuse(occupied);
  expect((await change(identity)).status).toBe(201);
  expect(mail.length).toBe(2);
  expect((await change(identity, "first@example.test")).status).toBe(201);
  const first = lastLink();
  expect((await change(identity, "second@example.test")).status).toBe(201);
  const second = lastLink();
  const current = cookies(await request(second));
  await refuse(first);
  const updated = await token(current);
  expect((await change(updated, "next@example.test")).status).toBe(201);
  await DB.prepare("INSERT INTO stripe_customers (customer_id, member_id) VALUES ('local', ?)")
    .bind(reader.id)
    .run();
  await refuse(lastLink());
  expect((await change(updated, "other@example.test")).status).toBe(401);
  expect((await getMemberByUuid(DB, reader.uuid))?.email).toBe("second@example.test");
});
