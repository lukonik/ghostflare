import type { Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { json, postPath, readerEmail, settings } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, requestLink } from "../member-helpers";
import { captureReader, securePublication, setupPrivateArticle } from "../secure-publication";

const article = postPath + "?utm_source=harbor&edition=morning";
const gate = "/private/?r=" + encodeURIComponent(article);
const codeError = "Incorrect access code.";
const changed = import.meta.env.MODE === "changed";

async function existingMember(page: Page, owner: Page, mailUrl: string) {
  const created = await owner.request.post(admin + "members/", {
    data: { members: [{ email: readerEmail, newsletters: [] }] },
  });
  expect(created.status()).toBe(201);
  await page.goto(article);
  await requestLink(page, "signin", readerEmail);
  // The shared followLink checks HTTP cookies. This fixture uses HTTPS.
  let link: string | undefined;
  await expect
    .poll(async () => {
      const messages: { to: string; memberLink?: string }[] = await (await fetch(mailUrl)).json();
      link = messages.find(
        (message) => message.to === readerEmail && message.memberLink,
      )?.memberLink;
      return !!link;
    })
    .toBe(true);
  assert(
    link && new URL(link).origin === new URL(page.url()).origin,
    "Expected a local sign-in link",
  );
  try {
    await page.goto(link, { waitUntil: "domcontentloaded" });
  } catch {
    throw new Error("Could not confirm the local member sign-in");
  }
  const account = await json(
    await page.request.get("/members/api/member/"),
    200,
    "Signed-in reader",
  );
  expect(account).toMatchObject({ email: readerEmail, status: "free" });
}

async function publicSignup(page: Page) {
  await page.goto(article);
  expect(await page.getByRole("textbox", { name: "Your email address" }).isVisible()).toBe(true);
  expect(await page.getByRole("link", { name: "Enter access code" }).isVisible()).toBe(true);
  expect(await page.locator("dialog").count()).toBe(1);
}

async function inlineGate(page: Page, response: Response | null, origin: string, code: string) {
  assert(response, "Read the private gate");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(page.url()).toBe(origin + gate);
  const html = await response.text();
  expect([code, fixture.title, fixture.body].some((value) => html.includes(value))).toBe(false);
  if (changed) {
    await page.evaluate(() => {
      const email = document.createElement("input");
      email.type = "email";
      document.body.append(email);
    });
  }
  const signup = page.locator(
    'input[type="email"], dialog, a[href="#access"], a[href*="#/portal/signup"]',
  );
  expect(await signup.count(), "Restricted gate omits email, dialog and trigger").toBe(0);
  expect(await page.getByText("Subscribe", { exact: true }).count()).toBe(0);
  expect(await page.locator("form").count()).toBe(1);
  expect(await page.locator('form[method="post"] input[type="password"]').count()).toBe(1);
  expect(await page.getByPlaceholder("Access code", { exact: true }).isVisible()).toBe(true);
  expect(await page.getByRole("link", { name: "Site owner login" }).getAttribute("href")).toMatch(
    /\/ghost\/?$/,
  );
  expect((await page.context().cookies()).some(({ name }) => name === "ghost-private")).toBe(false);
}

async function formPositions(page: Page, rejected: boolean) {
  const positions = [];
  for (const size of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    const input = await page.getByPlaceholder("Access code", { exact: true }).boundingBox();
    const button = await page.getByRole("button", { name: /^Enter/ }).boundingBox();
    assert(input && button, "The reader can see the access field and button");
    positions.push({ field: input.y, button: button.y });
    if (rejected) {
      // Measure the text, since the enclosing paragraph can span the whole field.
      const error = await page.getByText(codeError, { exact: true }).evaluate((message) => {
        const range = document.createRange();
        range.selectNodeContents(message);
        const { top, right } = range.getBoundingClientRect();
        return { top, right };
      });
      expect(error.top).toBeGreaterThanOrEqual(input.y + input.height);
      expect(error.right, "Error aligns with the field's right edge").toBeCloseTo(
        input.x + input.width,
        0,
      );
    }
  }
  return positions;
}

for (const [index, policy] of (["paid", "invite", "none"] as const).entries()) {
  test(`Private access under ${policy} requires an inline code for both guests and members`, async () => {
    await using site = await securePublication(2584 + index * 2);
    const { origin, viewer, mailUrl } = site;
    const owner = await viewer();
    const code = await setupPrivateArticle(owner, origin);
    const guest = await viewer();
    const member = await viewer();
    await publicSignup(guest);
    await existingMember(member, owner, mailUrl);

    async function save(value: string) {
      const key = "members_signup_access";
      const saved = await owner.request.put(settings, { data: { settings: [{ key, value }] } });
      const result = await json(saved, 200, "Save subscription access on a private site");
      expect(result.settings.find((row: { key: string }) => row.key === key)?.value).toBe(value);
    }
    await save(policy);
    for (const reader of [guest, member]) {
      await inlineGate(reader, await reader.goto(article), origin, code);
      expect(await reader.getByText(codeError, { exact: true }).count()).toBe(0);
      const positions = await formPositions(reader, false);
      if (reader === guest) await captureReader(reader, `restricted-${policy}`);
      const field = reader.getByPlaceholder("Access code", { exact: true });
      await field.fill("incorrect-fixture-code");
      const [denied] = await Promise.all([
        reader.waitForResponse((r) => r.request().method() === "POST" && r.url() === origin + gate),
        field.press("Enter"),
      ]);
      await reader.locator("form").getByText(codeError, { exact: true }).waitFor();
      await inlineGate(reader, denied, origin, code);
      expect(await formPositions(reader, true), "Code error keeps both controls in place").toEqual(
        positions,
      );
      if (reader === guest) await captureReader(reader, `restricted-${policy}-error`);

      await field.fill(code);
      await field.press("Enter");
      await reader.waitForURL(origin + article);
      const body = reader.getByText(fixture.body, { exact: true }).first();
      await body.waitFor();
      await reader.reload();
      expect(reader.url()).toBe(origin + article);
      expect(await body.isVisible()).toBe(true);
      const grants = (await reader.context().cookies(origin)).filter(
        (c) => c.name === "ghost-private",
      );
      expect(grants.length).toBe(1);
      const { httpOnly, secure, sameSite, path } = grants[0];
      expect({ httpOnly, secure, sameSite, path }).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: "None",
        path: "/",
      });
      const account = await reader.request.get("/members/api/member/");
      expect(account.status()).toBe(reader === guest ? 204 : 200);
    }
    const other = await viewer();
    await inlineGate(other, await other.goto(article), origin, code);
    await save("all");
    await publicSignup(other);
  });
}
