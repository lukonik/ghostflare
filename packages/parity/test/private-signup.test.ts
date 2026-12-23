import type { Page, Route } from "playwright";
import { assert, expect, test } from "vitest";
import { json, postPath, readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin } from "../member-helpers";
import { captureReader, securePublication, setupPrivateArticle } from "../secure-publication";

const integrityPath = "/members/api/integrity-token/";
const subscribePath = "/members/api/send-magic-link/";
const returnPath = postPath + "?utm_source=reader&edition=morning";
const gatePath = "/private/?r=" + encodeURIComponent(returnPath);
const changed = import.meta.env.MODE === "changed";

type CapturedMessage = { to: string; memberLink?: string };

async function mailbox(mailUrl: string): Promise<CapturedMessage[]> {
  const response = await fetch(mailUrl);
  expect(response.status).toBe(200);
  const messages: CapturedMessage[] = await response.json();
  return messages.filter(({ to }) => to === readerEmail);
}

async function assertGated(page: Page, origin: string) {
  const location = new URL(page.url());
  expect(location.origin + location.pathname).toBe(origin + "/private/");
  expect(location.searchParams.get("r")).toBe(returnPath);
  const html = await page.content();
  expect(html.includes(fixture.title) || html.includes(fixture.body)).toBe(false);
  expect((await page.context().cookies(origin)).some(({ name }) => name === "ghost-private")).toBe(
    false,
  );
}

test("Anonymous subscription creates a member session and still requires the private site code", async () => {
  await using site = await securePublication(2498);
  const { origin, viewer, mailUrl } = site;
  const owner = await viewer();
  const code = await setupPrivateArticle(owner, origin);

  const reader = await viewer();
  const requests: string[] = [];
  reader.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === integrityPath || path === subscribePath) requests.push(path);
  });
  await reader.goto(returnPath);
  await assertGated(reader, origin);
  expect(new URL(reader.url()).search).toBe(new URL(gatePath, origin).search);
  expect((await reader.request.get("/members/api/member/")).status()).toBe(204);

  const email = reader.getByRole("textbox", { name: "Your email address" });
  const subscribe = reader.getByRole("button", { name: "Subscribe", exact: true });
  expect(await email.isVisible(), "Anonymous reader sees inline subscription").toBe(true);
  await email.fill("not-an-email");
  await subscribe.click();
  expect(
    await reader.getByText("Please enter a valid email address", { exact: true }).isVisible(),
  ).toBe(true);
  expect(await email.evaluate((element) => element === document.activeElement)).toBe(true);
  expect(requests).toEqual([]);

  await email.fill(readerEmail);
  const failIntegrity = (route: Route) => route.fulfill({ status: 503 });
  await reader.route("**" + integrityPath, failIntegrity);
  await subscribe.click();
  const generic = reader.getByText("Something went wrong, please try again.", { exact: true });
  await generic.waitFor();
  expect(requests.splice(0)).toEqual([integrityPath]);
  expect(await email.isEnabled()).toBe(true);
  await reader.unroute("**" + integrityPath, failIntegrity);

  const simulated = [
    {
      status: 429,
      body: { errors: [{ type: "TooManyRequestsError", message: "Try again soon" }] },
      message: "Too many sign-up attempts, try again later",
    },
    {
      status: 403,
      body: { errors: [{ type: "BadRequestError", message: "Domain currently restricted" }] },
      message: "Signups from this email domain are currently restricted.",
    },
    {
      status: 429,
      body: { errors: [{ type: "TooManyRequestsError" }] },
      message: "Something went wrong, please try again.",
    },
    {
      status: 400,
      body: { errors: [{ type: "BadRequestError", message: "Email is not valid" }] },
      message: "Please enter a valid email address",
    },
    {
      status: 500,
      body: "Unavailable",
      message: "Something went wrong, please try again.",
    },
  ];
  for (const { status, body, message } of simulated) {
    const refuse = (route: Route) =>
      route.fulfill(typeof body === "string" ? { status, body } : { status, json: body });
    await reader.route("**" + subscribePath, refuse);
    await subscribe.click();
    await reader.getByText(message, { exact: true }).waitFor();
    expect(await email.inputValue()).toBe(readerEmail);
    expect(await email.isEnabled()).toBe(true);
    expect(requests.splice(0)).toEqual([integrityPath, subscribePath]);
    await reader.unroute("**" + subscribePath, refuse);
  }
  expect(await mailbox(mailUrl), "Failed attempts send no mail").toEqual([]);

  const [sent] = await Promise.all([
    reader.waitForResponse((response) => new URL(response.url()).pathname === subscribePath),
    subscribe.click(),
  ]);
  expect(sent.status(), "Successful subscription sends a confirmation").toBe(201);
  const payload = sent.request().postDataJSON();
  expect(payload.email).toBe(readerEmail);
  const observed = { ...payload };
  if (changed) observed.emailType = "signin";
  expect(observed.emailType, "Private signup uses the subscribe action").toBe("subscribe");
  expect(payload.autoRedirect).toBe(true);
  expect(Array.isArray(payload.labels) && payload.labels.length === 0).toBe(true);
  expect(typeof payload.integrityToken === "string" && payload.integrityToken.length > 0).toBe(
    true,
  );
  expect(requests).toEqual([integrityPath, subscribePath]);
  await reader.getByText("Thanks! Now check your email to confirm.", { exact: true }).waitFor();
  expect(await email.inputValue()).toBe("");
  await expect
    .poll(() => email.isEnabled(), { timeout: 3000, message: "The signup form resets" })
    .toBe(true);
  expect((await reader.request.get("/members/api/member/")).status()).toBe(204);

  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const messages = await mailbox(mailUrl);
        if (messages.length === 1 && messages[0].to === readerEmail) link = messages[0].memberLink;
        return !!link;
      },
      { message: "Synthetic mailbox captures the confirmation link" },
    )
    .toBe(true);
  assert(link, "Missing subscription link");
  const confirmation = new URL(link);
  expect(confirmation.origin + confirmation.pathname).toBe(origin + "/members/");
  expect(confirmation.searchParams.get("action")).toBe("subscribe");
  try {
    await reader.goto(confirmation.href, { waitUntil: "domcontentloaded" });
  } catch {
    throw new Error("Could not complete browser confirmation");
  }
  await assertGated(reader, origin);
  const landing = new URL(reader.url());
  expect(landing.searchParams.has("token")).toBe(false);
  expect(landing.searchParams.get("success")).toBe("true");
  expect(landing.searchParams.get("action")).toBe("subscribe");
  const account = await json(
    await reader.request.get("/members/api/member/"),
    200,
    "Member account",
  );
  expect(account).toMatchObject({ email: readerEmail, status: "free" });
  const adminMembers = await json(
    await owner.request.get(admin + "members/"),
    200,
    "Read Admin members after confirmation",
  );
  expect(
    adminMembers.members.some((member: { email: string }) => member.email === readerEmail),
  ).toBe(true);

  expect(await email.count(), "Signed-in member sees no subscribe form").toBe(0);
  expect(await reader.getByRole("link", { name: "Subscribe", exact: true }).count()).toBe(0);
  expect(await reader.getByRole("link", { name: "Enter access code" }).count()).toBe(0);
  expect(await reader.locator("dialog").count()).toBe(0);
  const access = reader.getByPlaceholder("Access code", { exact: true });
  expect(await access.isVisible(), "Signed-in member gets the inline access form").toBe(true);
  await captureReader(reader, "member");

  const memberTab = await reader.context().newPage();
  const gate = await memberTab.goto(returnPath);
  assert(gate, "Read the fresh private page");
  expect(gate.status()).toBe(200);
  expect(gate.headers()["cache-control"]).toContain("no-store");
  const gatedBody = await gate.text();
  expect(gatedBody.includes(fixture.title) || gatedBody.includes(fixture.body)).toBe(false);
  await assertGated(memberTab, origin);
  expect(await memberTab.getByPlaceholder("Access code", { exact: true }).isVisible()).toBe(true);
  expect(await memberTab.getByRole("textbox", { name: "Your email address" }).count()).toBe(0);
  expect(await memberTab.getByRole("link", { name: "Subscribe", exact: true }).count()).toBe(0);
  expect(await memberTab.locator("dialog").count()).toBe(0);
  await memberTab.close();

  await access.fill("incorrect-fixture-code");
  await reader.getByRole("button", { name: /^Enter/ }).click();
  await reader.getByText("Incorrect access code.", { exact: true }).waitFor();
  await assertGated(reader, origin);
  await access.fill(code);
  await reader.getByRole("button", { name: /^Enter/ }).click();
  await reader.waitForURL(origin + returnPath);
  await reader.getByText(fixture.body, { exact: true }).first().waitFor();
  const grant = (await reader.context().cookies(origin)).find(
    ({ name }) => name === "ghost-private",
  );
  expect(grant && grant.secure && grant.httpOnly && grant.sameSite === "None").toBe(true);
  await reader.reload();
  expect(reader.url()).toBe(origin + returnPath);
  expect(await reader.getByText(fixture.body, { exact: true }).first().isVisible()).toBe(true);
});
