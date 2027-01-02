import { randomUUID } from "node:crypto";
import { chromium, type APIRequestContext, type Browser, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";

const setupPath = "/ghost/api/admin/authentication/setup/";
const sessionPath = "/ghost/api/admin/session/";
const verifyPath = "/ghost/api/admin/session/verify/";
const mePath = "/ghost/api/admin/users/me/";
const postsPath = "/ghost/api/admin/posts/";
const protectedScreen = "/ghost/#/posts?type=draft";
const signinScreen = /\/ghost\/#\/signin\/?$/;
const staffCookie = "ghost-admin-api-session";

async function adminPage(browser: Browser, origin: string) {
  const page = await browser.newPage({
    baseURL: origin,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 800 },
    extraHTTPHeaders: { Origin: origin },
  });
  page.setDefaultTimeout(12_000);
  await page
    .context()
    .route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
  return page;
}

async function authResponse(page: Page, method: string, path: string, act: () => Promise<unknown>) {
  // Chrome can discard a successful session body on reload, even while
  // response.text() is pending. Read it before releasing the original reply.
  const endpoint = new URL(path, page.url()).href;
  const cdp = await page.context().newCDPSession(page);
  try {
    const capture = new Promise<string>((resolve, reject) => {
      cdp.on("Fetch.requestPaused", async ({ requestId, request, responseStatusCode }) => {
        try {
          if (request.method !== method || request.url !== endpoint) {
            await cdp.send("Fetch.continueRequest", { requestId });
            return;
          }
          let body = "";
          if (responseStatusCode !== 204) {
            const result = await cdp.send("Fetch.getResponseBody", { requestId });
            body = result.base64Encoded
              ? Buffer.from(result.body, "base64").toString()
              : result.body;
          }
          await cdp.send("Fetch.continueRequest", { requestId });
          resolve(body);
        } catch {
          reject(new Error("Could not read and release the original session response"));
        }
      });
    });
    await cdp.send("Fetch.enable", {
      patterns: [{ urlPattern: endpoint, requestStage: "Response" }],
    });
    const [response, body] = await Promise.all([
      page.waitForResponse((r) => r.url() === endpoint && r.request().method() === method),
      capture,
      act(),
    ]);
    return { status: response.status(), body, contentType: response.headers()["content-type"] };
  } finally {
    await cdp.detach();
  }
}

async function enterSecret(page: Page, label: string, value: string) {
  try {
    await page.getByLabel(label, { exact: true }).fill(value);
  } catch {
    // Playwright can include entered values in its action log on failure.
    throw new Error(`Could not fill the ${label} field`);
  }
}

async function signIn(page: Page, password: string) {
  await page.waitForURL(signinScreen);
  await page.getByRole("textbox", { name: "Email address" }).fill(fixture.email);
  await enterSecret(page, "Password", password);
  return authResponse(page, "POST", sessionPath, () =>
    page.getByRole("button", { name: /^(Sign in|Retry)/ }).click(),
  );
}

function expectChallenge(challenge: Awaited<ReturnType<typeof signIn>>, changeCode = false) {
  const challengeError = JSON.parse(challenge.body).errors[0];
  const code = changeCode ? "CHANGED_RESULT" : challengeError.code;
  expect({ ...challengeError, code }, "New device challenge error").toMatchObject({
    type: "Needs2FAError",
    code: "2FA_NEW_DEVICE_DETECTED",
    message: "User must verify session to login.",
  });
}

async function seePosts(page: Page) {
  await page.waitForURL(/\/ghost\/#\/posts\/?\?type=draft$/);
  await page.getByRole("heading", { level: 1, name: "Posts", exact: true }).waitFor();
}

async function signOut(page: Page) {
  const response = await authResponse(page, "DELETE", sessionPath, () =>
    page.goto("/ghost/#/signout"),
  );
  expect(response.status, "DELETE session").toBe(204);
  await page.waitForURL(signinScreen);
  await page.getByRole("button", { name: /^Sign in/ }).waitFor();
}

async function sessionCookie(page: Page) {
  const cookies = await page.context().cookies(new URL(sessionPath, page.url()).href);
  const cookie = cookies.find(({ name }) => name === staffCookie);
  assert(cookie, "The browser must receive the Ghost Admin session cookie");
  const { value, ...metadata } = cookie;
  expect(metadata).toMatchObject({
    domain: "127.0.0.1",
    path: "/ghost",
    httpOnly: true,
    sameSite: "Lax",
    secure: false,
  });
  return value;
}

async function ownerIdentity(client: APIRequestContext, id: string) {
  const response = await client.get(mePath);
  expect(response.status(), "Staff identity lookup").toBe(200);
  const { users } = await response.json();
  expect(users).toHaveLength(1);
  expect(users[0]).toMatchObject({ id, name: fixture.name, email: fixture.email });
}

async function denyStaff(
  client: APIRequestContext,
  state: string,
  headers?: Record<string, string>,
) {
  const read = await client.get(mePath, { headers });
  expect(read.status(), `${state} identity lookup`).toBe(403);
  expect((await read.json()).errors[0].type).toBe("NoPermissionError");
  const write = await client.post(postsPath, {
    headers,
    data: { posts: [{ title: "Denied staff draft", status: "draft" }] },
  });
  expect(write.status(), `${state} draft creation`).toBe(403);
  expect((await write.json()).errors[0].type).toBe("NoPermissionError");
}

async function verificationMail(mailUrl: string, count: number) {
  // Assert mail count and subject shape without putting the verification code
  // itself in an assertion diff, including if message delivery fails.
  const response = await fetch(mailUrl, { signal: AbortSignal.timeout(5_000) });
  expect(response.status, "Read the isolated mailbox").toBe(200);
  const inbox: { to: string; subject: string }[] = await response.json();
  const messages = inbox.filter(({ subject }) => subject.includes("sign in verification code"));
  expect(messages.length, "Verification emails delivered during staff sign-in").toBe(count);
  const latest = messages[count - 1];
  expect(latest.to).toBe(fixture.email);
  const code = latest.subject.match(/^(\d{6}) is your Ghost sign in verification code$/)?.[1];
  assert(code, "The staff verification email must supply a six-digit code in its subject");
  return code;
}

test("Staff sign in, verify a new device, and lose Admin API access on sign-out", async () => {
  let mail: Awaited<ReturnType<typeof startMailCapture>> | undefined;
  let target: { origin: string; stop: () => void | Promise<void> } | undefined;
  let mailUrl: string;
  let browser: Browser | undefined;
  try {
    if (process.env.PARITY_WORKER === "1") {
      const { workerPublication } = await import("../worker-target");
      mail = await startMailCapture();
      mailUrl = mail.url;
      target = await workerPublication({
        STAFF_MAIL_URL: mailUrl,
        STAFF_DEVICE_VERIFICATION: "true",
      });
    } else {
      const ghost = staffGhostPublication();
      target = ghost;
      mailUrl = ghost.mailUrl;
      ghost.start();
    }
    const { origin } = target;
    browser = await chromium.launch({ channel: "chrome" });
    const first = await adminPage(browser, origin);
    const password = randomUUID();
    const setup = await first.request.post(setupPath, {
      data: {
        setup: [{ name: fixture.name, email: fixture.email, blogTitle: fixture.site, password }],
      },
    });
    expect(setup.status(), "POST owner setup").toBe(201);
    const { users } = await setup.json();
    const ownerId = users?.[0]?.id;
    assert(typeof ownerId === "string" && ownerId.length > 0, "Owner setup must return an ID");

    await first.goto(protectedScreen);
    await first.waitForURL(signinScreen);
    const invalid = await signIn(first, randomUUID());
    expect(invalid.status, "Wrong owner password").toBe(422);
    const error = JSON.parse(invalid.body).errors[0];
    expect(error).toMatchObject({
      type: "ValidationError",
      code: null,
      message: "Your email or password is incorrect.",
    });
    await first.getByText("Your email or password is incorrect.", { exact: true }).waitFor();
    await denyStaff(first.request, "Invalid credentials");

    const created = await signIn(first, password);
    expect(created.status, "POST first staff session").toBe(201);
    expect(created.contentType).toMatch(/^text\/plain\b/);
    expect(created.body, "Successful sign-in response body").toBe("Created");
    const firstToken = await sessionCookie(first);
    await seePosts(first);
    await ownerIdentity(first.request, ownerId);
    await signOut(first);
    await denyStaff(first.request, "Signed out");
    await denyStaff(first.request, "Revoked session", { Cookie: `${staffCookie}=${firstToken}` });

    const returning = await adminPage(browser, origin);
    await returning.goto(protectedScreen);
    await returning.waitForURL(signinScreen);
    const challenge = await signIn(returning, password);
    expect(challenge.status, "New device sign-in").toBe(403);
    expectChallenge(challenge, import.meta.env.MODE === "changed");

    const pendingToken = await sessionCookie(returning);
    await returning.getByRole("textbox", { name: "Verification code" }).waitFor();
    await denyStaff(returning.request, "Pending verification");
    const token = await verificationMail(mailUrl, 1);
    const wrong = await returning.request.put(verifyPath, { data: { token: "invalid" } });
    expect(wrong.status(), "Incorrect verification code").toBe(401);
    expect(await wrong.text()).toBe("Unauthorized");
    await denyStaff(returning.request, "Rejected verification");

    const verified = await authResponse(returning, "PUT", verifyPath, () =>
      enterSecret(returning, "Verification code", token),
    );
    expect(verified.status, "Valid verification code").toBe(200);
    expect(verified.body).toBe("OK");
    const verifiedToken = await sessionCookie(returning);
    expect(verifiedToken !== pendingToken, "Verification must rotate the pending cookie").toBe(
      true,
    );
    await seePosts(returning);
    await ownerIdentity(returning.request, ownerId);
    await signOut(returning);
    await denyStaff(returning.request, "Signed out after verification");

    await returning.goto(protectedScreen);
    const returned = { ...(await signIn(returning, password)) };
    if (import.meta.env.MODE === "changed-return") returned.status = 403;
    expect(returned.status, "Verified browser returning after logout").toBe(201);
    expect(returned.contentType).toMatch(/^text\/plain\b/);
    expect(returned.body === "Created", "Returning session created").toBe(true);
    await seePosts(returning);
    await ownerIdentity(returning.request, ownerId);
    await verificationMail(mailUrl, 1);
    await denyStaff(first.request, "Original browser during return");

    const fresh = await adminPage(browser, origin);
    await fresh.goto(protectedScreen);
    await fresh.waitForURL(signinScreen);
    await denyStaff(fresh.request, "Fresh browser during verified return");

    await signOut(returning);
    await denyStaff(returning.request, "Signed out after return");

    const observed = { ...(await signIn(fresh, password)) };
    if (import.meta.env.MODE === "changed-fresh") observed.status = 201;
    expect(observed.status, "Fresh browser after verified return").toBe(403);
    expectChallenge(observed);
    await fresh.getByRole("textbox", { name: "Verification code" }).waitFor();
    await verificationMail(mailUrl, 2);
    await denyStaff(fresh.request, "Fresh browser pending verification");
    await denyStaff(returning.request, "Verified browser during fresh challenge");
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
