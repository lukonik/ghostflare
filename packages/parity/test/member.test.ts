import { createPublicKey, randomUUID, verify, type JsonWebKey } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";

const admin = "/ghost/api/admin/";
const worker = process.env.PARITY_WORKER === "1";

// Run the same browser requests on both sites. The isolated Ghost fixture
// cannot load Portal's external bundle, so also exercise the Worker UI below.
async function requestLink(page: Page, action: "signup" | "signin") {
  const sent = await page.evaluate(
    async ({ email, action }) => {
      const integrity = await fetch("/members/api/integrity-token/");
      const response = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, emailType: action, integrityToken: await integrity.text() }),
      });
      return [integrity.status, response.status, (await response.text()) === "{}"];
    },
    { email: fixture.email, action },
  );
  expect(sent, "Request a magic link").toEqual([200, 201, true]);
}

async function followLink(page: Page, mailUrl: string, action: string, expectedCount: number) {
  let href: string | undefined;
  await expect
    .poll(
      async () => {
        const mail = await fetch(mailUrl);
        const messages: { to: string; memberLink?: string }[] = await mail.json();
        const links = messages.filter((message) => message.memberLink);
        const last = links.at(-1);
        if (last?.to === fixture.email) href = last.memberLink;
        return links.length;
      },
      { timeout: 5000 },
    )
    .toBe(expectedCount);
  assert(href, "Expected one magic link for the synthetic owner email");
  const url = new URL(href);
  assert(url.origin === new URL(page.url()).origin && url.pathname === "/members/");
  assert(!!url.searchParams.get("token") && url.searchParams.get("action") === action);
  try {
    await page.goto(href, { waitUntil: "domcontentloaded" });
  } catch {
    throw new Error("Member link navigation failed");
  }
  const result = new URL(page.url());
  expect(result.searchParams.has("token")).toBe(false);
  expect(result.searchParams.get("success")).toBe("true");
  expect(result.searchParams.get("action")).toBe(action);
  const cookies = await page.context().cookies(page.url());
  for (const name of ["ghost-members-ssr", "ghost-members-ssr.sig"]) {
    const cookie = cookies.find((item) => item.name === name);
    assert(cookie, "Member session cookie is missing");
    const { path, sameSite, httpOnly, secure } = cookie;
    expect({ path, sameSite, httpOnly, secure }).toEqual({
      path: "/",
      sameSite: "Lax",
      httpOnly: true,
      secure: false,
    });
  }
}

async function identity(page: Page, signedIn: boolean) {
  const account = await page.request.get("/members/api/member/");
  const session = await page.request.get("/members/api/session/");
  expect([account.status(), session.status()]).toEqual(signedIn ? [200, 200] : [204, 204]);
  if (!signedIn) return;
  const member = await account.json();
  const { email, status, paid } = member;
  expect({ email, status, paid }).toEqual({ email: fixture.email, status: "free", paid: false });
  let claims;
  try {
    const [header, payload, signature] = (await session.text()).split(".");
    const { alg: algorithm, kid } = JSON.parse(Buffer.from(header, "base64url").toString());
    const { sub, scope, exp, iat, aud, iss } = JSON.parse(
      Buffer.from(payload, "base64url").toString(),
    );
    const response = await page.request.get("/members/.well-known/jwks.json");
    const keys: (JsonWebKey & { kid: string })[] = (await response.json()).keys;
    const key = keys.find((entry) => entry.kid === kid);
    if (!key) throw new Error("Member signing key missing");
    const valid = verify(
      "RSA-SHA512",
      Buffer.from(header + "." + payload),
      createPublicKey({ key, format: "jwk" }),
      Buffer.from(signature, "base64url"),
    );
    claims = { algorithm, sub, scope, lifetime: exp - iat, valid, aud, iss };
  } catch {
    throw new Error("Invalid member identity response");
  }
  expect(claims).toEqual({
    algorithm: "RS512",
    sub: fixture.email,
    scope: "members:identity",
    lifetime: 600,
    valid: true,
    aud: new URL(page.url()).origin + "/members/api",
    iss: new URL(page.url()).origin + "/members/api",
  });
  return member.uuid;
}

async function signOut(page: Page) {
  const status = await page.evaluate(
    async () => (await fetch("/members/api/session/", { method: "DELETE" })).status,
  );
  expect(status).toBe(204);
  await identity(page, false);
}

test("A member sharing a staff email cannot edit, and member logout preserves staff access", async () => {
  let target: { origin: string; stop: () => void | Promise<void> } | undefined;
  let mail: Awaited<ReturnType<typeof startMailCapture>> | undefined;
  let mailUrl: string;
  let browser: Browser | undefined;
  try {
    if (worker) {
      const { workerPublication } = await import("../worker-target");
      mail = await startMailCapture();
      mailUrl = mail.url;
      target = await workerPublication({ STAFF_MAIL_URL: mailUrl });
    } else {
      const ghost = staffGhostPublication();
      target = ghost;
      mailUrl = ghost.mailUrl;
      ghost.start();
    }
    const { origin } = target;
    browser = await chromium.launch({ channel: "chrome" });
    const page = await browser.newPage({
      baseURL: origin,
      serviceWorkers: "block",
      extraHTTPHeaders: { Origin: origin },
    });
    page.setDefaultTimeout(10_000);
    await page
      .context()
      .route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );
    const password = randomUUID();
    const setup = await page.request.post(admin + "authentication/setup/", {
      data: {
        setup: [{ email: fixture.email, password, name: fixture.name, blogTitle: fixture.site }],
      },
    });
    expect(setup.status()).toBe(201);
    const owner = (await setup.json()).users[0];
    await page.goto("/");
    await identity(page, false);
    await requestLink(page, "signup");
    await identity(page, false);
    await followLink(page, mailUrl, "signup", 1);
    const id = await identity(page, true);
    assert(typeof id === "string" && id.length > 0 && id !== owner.id);
    await signOut(page);

    await requestLink(page, "signin");
    await followLink(page, mailUrl, "signin", 2);
    expect(await identity(page, true)).toBe(id);
    const draft = await page.request.post(admin + "posts/", {
      data: { posts: [{ title: "Denied member draft", status: "draft" }] },
    });
    const status = import.meta.env.MODE === "changed" ? 201 : draft.status();
    expect(status, "Member-only draft creation").toBe(403);
    expect((await draft.json()).errors[0].type).toBe("NoPermissionError");
    expect((await page.request.get(admin + "users/me/")).status()).toBe(403);

    const staff = await page.request.post(admin + "session/", {
      data: { username: fixture.email, password },
    });
    expect(staff.status()).toBe(201);
    const staffRead = async () => {
      const response = await page.request.get(admin + "users/me/");
      expect(response.status()).toBe(200);
      expect((await response.json()).users[0].id).toBe(owner.id);
    };
    await staffRead();
    expect(await identity(page, true)).toBe(id);
    await signOut(page);
    await staffRead();

    if (worker) {
      await page.goto("/#/portal/signin");
      await page.getByRole("textbox", { name: "Email address" }).fill(fixture.email);
      await page.getByRole("dialog").getByRole("button", { name: "Sign in" }).click();
      await page.getByText("Check your email").waitFor();
      await followLink(page, mailUrl, "signin", 3);
      await page.getByRole("button", { name: "Account", exact: true }).click();
      await page.getByText(fixture.email, { exact: true }).waitFor();
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
      await identity(page, false);
      await staffRead();
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        await target?.stop();
      } finally {
        await mail?.stop();
      }
    }
  }
});
