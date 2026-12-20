import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";

const setupPath = "/ghost/api/admin/authentication/setup/";
const sessionPath = "/ghost/api/admin/session/";
const verifyPath = "/ghost/api/admin/session/verify/";
const mePath = "/ghost/api/admin/users/me/";

async function verificationCode(mailUrl: string, count: number) {
  const response = await fetch(mailUrl, { signal: AbortSignal.timeout(5_000) });
  expect(response.status, "Read the isolated mailbox").toBe(200);
  const inbox: { to: string; subject: string }[] = await response.json();
  const messages = inbox.filter(({ subject }) => subject.includes("sign in verification code"));
  expect(messages.length, "Verification emails delivered").toBe(count);
  const latest = messages[count - 1];
  expect(latest.to).toBe(fixture.email);
  const code = latest.subject.match(/^(\d{6}) is your Ghost sign in verification code$/)?.[1];
  assert(code, "Expected a six-digit verification code in the email subject");
  return code;
}

test("Staff API rejects invalid requests and issues one verified session per challenge", async () => {
  let mail: Awaited<ReturnType<typeof startMailCapture>> | undefined;
  let target: { origin: string; stop: () => void | Promise<void> } | undefined;
  let mailUrl: string;
  const clients: APIRequestContext[] = [];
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
    async function staffClient(
      storageState?: Awaited<ReturnType<APIRequestContext["storageState"]>>,
    ) {
      const client = await request.newContext({
        baseURL: origin,
        extraHTTPHeaders: { Origin: origin },
        storageState,
        timeout: 12_000,
      });
      clients.push(client);
      return client;
    }

    const first = await staffClient();
    const password = randomUUID();
    const credentials = { username: fixture.email, password };
    const setup = await first.post(setupPath, {
      data: {
        setup: [{ name: fixture.name, email: fixture.email, blogTitle: fixture.site, password }],
      },
    });
    expect(setup.status(), "POST owner setup").toBe(201);

    const wrongType = await first.post(sessionPath, {
      headers: { "Content-Type": "text/plain" },
      data: JSON.stringify(credentials),
    });
    expect(wrongType.status(), "Credentials with wrong Content-Type").toBe(415);
    expect((await wrongType.json()).errors[0].type).toBe("UnsupportedMediaTypeError");

    const tooLarge = await first.post(sessionPath, {
      data: { ...credentials, padding: "a".repeat(100 * 1024) },
    });
    expect(tooLarge.status(), "Anonymous JSON body over 100 KiB").toBe(413);
    expect((await tooLarge.json()).errors[0]).toMatchObject({
      type: "InternalServerError",
      message: "An unexpected error occurred, please try again.",
    });
    expect((await first.get(mePath)).status(), "Rejected requests did not sign in").toBe(403);

    expect((await first.post(sessionPath, { data: credentials })).status()).toBe(201);
    expect((await first.get(mePath)).status(), "Valid staff session").toBe(200);
    const malformed = await first.get(mePath, { headers: { Authorization: "Bearer invalid" } });
    expect(malformed.status(), "Malformed Authorization with a valid staff cookie").toBe(401);
    expect((await malformed.json()).errors[0]).toMatchObject({
      type: "UnauthorizedError",
      code: "INVALID_AUTH_HEADER",
    });
    expect((await first.get(mePath)).status(), "Cookie remains valid without the header").toBe(200);

    const pending = await staffClient();
    const challenged = await pending.post(sessionPath, { data: credentials });
    expect(challenged.status(), "Sign in on a fresh device").toBe(403);
    expect((await challenged.json()).errors[0].code).toBe("2FA_NEW_DEVICE_DETECTED");
    const oldCode = await verificationCode(mailUrl, 1);

    const wrongOrigin = await pending.put(verifyPath, {
      data: { token: oldCode },
      headers: { Origin: "http://127.0.0.1:1" },
    });
    expect(wrongOrigin.status(), "Verify from a different origin").toBe(400);
    expect((await wrongOrigin.json()).errors[0].type).toBe("BadRequestError");
    expect((await pending.get(mePath)).status(), "Wrong-origin request did not verify").toBe(403);

    const resent = await pending.post(verifyPath);
    expect(resent.status(), "Resend verification code").toBe(200);
    expect(await resent.text()).toBe("OK");
    const code = await verificationCode(mailUrl, 2);
    expect(code !== oldCode, "Resent challenge uses a different code").toBe(true);
    const outdated = await pending.put(verifyPath, { data: { token: oldCode } });
    expect(outdated.status(), "Reject the replaced code").toBe(401);
    expect(await outdated.text()).toBe("Unauthorized");
    expect((await pending.get(mePath)).status(), "Replaced code did not verify").toBe(403);

    // Both requests must carry the same pending cookie, regardless of which
    // response arrives first. Only the successful client can read staff data.
    const second = await staffClient(await pending.storageState());
    const attempts = await Promise.all(
      [pending, second].map(async (client) => {
        const result = await client.put(verifyPath, { data: { token: code } });
        return { client, status: result.status() };
      }),
    );
    attempts.sort((left, right) => left.status - right.status);
    expect(
      attempts.map(({ status }) => status),
      "Overlapping verification statuses",
    ).toEqual([200, 401]);
    const [verified, rejected] = attempts;
    const owner = await verified.client.get(mePath);
    expect(owner.status(), "Verified client gained access").toBe(200);
    expect((await owner.json()).users[0].email).toBe(fixture.email);
    expect((await rejected.client.get(mePath)).status(), "Losing client remains unverified").toBe(
      403,
    );
  } finally {
    try {
      await Promise.all(clients.map((client) => client.dispose()));
    } finally {
      try {
        await target?.stop();
      } finally {
        await mail?.stop();
      }
    }
  }
});
