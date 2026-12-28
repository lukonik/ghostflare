import type { Page, Response } from "playwright";
import { assert, expect } from "vitest";
import { portalRoot } from "./portal-fixture";

const changed = import.meta.env.MODE === "changed";
const verifyPath = "/members/api/verify-otc/";

export async function returnByCode(
  reader: Page,
  mailUrl: string,
  address: string,
  sent: Response,
  destination: "/" | "/#/portal/account/",
) {
  const origin = new URL(reader.url()).origin;
  const portal = portalRoot(reader);
  const field = portal.getByRole("textbox", { name: "Code", exact: true });
  expect(sent.request().postDataJSON().includeOTC, "Request a code").toBe(true);
  const { otc_ref: ref } = await sent.json();
  assert(typeof ref === "string" && !!ref, "Expected a code reference");
  await portal.getByRole("heading", { name: "Now check your email!" }).waitFor();
  await portal
    .getByText(
      "If you have an account, an email has been sent to " +
        address +
        ". Click the link inside or enter your code below.",
      { exact: true },
    )
    .waitFor();
  const properties = await field.evaluate((node: HTMLInputElement) => [
    node.type,
    node.inputMode,
    node.maxLength,
    node.autocomplete,
    node.matches(":focus"),
  ]);
  expect
    .soft(changed ? [] : properties, "Code field")
    .toEqual(["text", "numeric", 6, "one-time-code", true]);
  expect(await portal.getByRole("button", { name: "Continue", exact: true }).isEnabled()).toBe(
    true,
  );

  const messages: { to: string; memberCode?: string; memberLink?: string }[] = await (
    await fetch(mailUrl)
  ).json();
  const codes = messages.filter((m) => m.memberCode);
  const { to, memberCode, memberLink } = codes[0] ?? {};
  assert(memberCode && /^\d{6}$/.test(memberCode), "Missing six-digit code");
  expect.soft(changed ? [] : codes.map((m) => m.to), "Code recipient").toEqual([address]);
  assert(
    to === address && memberLink && new URL(memberLink).searchParams.get("action") === "signin",
  );

  // Read the response while the popup still exists. Keep both the submitted
  // credentials and the intermediate redirect out of assertion diagnostics.
  let verification = "";
  let posts = 0;
  await reader.route("**" + verifyPath, async (route) => {
    posts++;
    const response = await route.fetch({ maxRedirects: 0 });
    if (response.status() === 200) verification = (await response.json()).redirectUrl;
    await route.fulfill({ response });
  });
  const [verified, exchange] = await Promise.all([
    reader.waitForResponse(
      (r) => r.url() === origin + verifyPath && r.request().method() === "POST",
    ),
    reader.waitForResponse(
      (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
    ),
    field.fill(memberCode).catch(() => {
      throw new Error("Code entry failed");
    }),
  ]);
  const { otc, otcRef, integrityToken } = verified.request().postDataJSON();
  expect.soft(changed ? 0 : posts, "Automatic verification").toBe(1);
  expect(otc === memberCode && otcRef === ref && !!integrityToken, "Sign-in confirmation").toBe(
    true,
  );
  expect([verified.status(), exchange.status()]).toEqual([200, 302]);
  const url = new URL(exchange.url());
  expect
    .soft(
      !changed &&
        exchange.url() === verification &&
        url.origin === origin &&
        !!url.searchParams.get("token") &&
        !!url.searchParams.get("otc_verification") &&
        url.searchParams.get("action") === "signin",
      "Verification navigation",
    )
    .toBe(true);
  await reader.waitForURL(
    (next) => next.origin === origin && next.pathname === "/" && next.searchParams.has("success"),
    { waitUntil: "domcontentloaded" },
  );
  expect(url.searchParams.get("r") === origin + destination, "Sign-in return path").toBe(true);
}
