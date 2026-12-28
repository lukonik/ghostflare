import type { Page, Response } from "playwright";
import { assert, expect } from "vitest";
import { worker } from "./member-helpers";
import { portalRoot } from "./portal-fixture";

const changed = import.meta.env.MODE === "changed";
const verifyPath = "/members/api/verify-otc/";

export async function submitSignInCode(
  reader: Page,
  mailUrl: string,
  address: string,
  sent: Response,
  destination: "/" | "/#/portal/account/",
  options: {
    afterRefusal?: () => Promise<"retry" | "dismissed">;
    beforeEntry?: () => Promise<void>;
    replacement?: boolean;
  } = {},
) {
  const { afterRefusal, beforeEntry, replacement } = options;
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
  const { to, memberCode, memberLink } = codes.at(-1) ?? {};
  assert(memberCode && /^\d{6}$/.test(memberCode), "Missing six-digit code");
  expect
    .soft(changed ? [] : codes.map((m) => m.to), "Code recipient")
    .toEqual(replacement ? [address, address] : [address]);
  assert(
    to === address && memberLink && new URL(memberLink).searchParams.get("action") === "signin",
  );

  // Advance only after reading the unchanged message from the local inbox.
  await beforeEntry?.();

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
  async function enter(value: string) {
    const [response] = await Promise.all([
      reader.waitForResponse(
        (r) => r.url() === origin + verifyPath && r.request().method() === "POST",
      ),
      field.fill(value).catch(() => {
        throw new Error("Code entry failed");
      }),
    ]);
    const { otc, otcRef, integrityToken } = response.request().postDataJSON();
    expect(otc === value && otcRef === ref && !!integrityToken, "Sign-in confirmation").toBe(true);
    return response;
  }

  if (afterRefusal) {
    const before = reader.url();
    const typo = memberCode === "000000" ? "111111" : "000000";
    const refused = await enter(typo);
    const body = await refused.json();
    const error = body.errors?.[0];
    expect.soft(changed ? 0 : posts, "One refused submission").toBe(1);
    expect
      .soft(
        !changed &&
          refused.status() === 400 &&
          body.errors?.length === 1 &&
          error?.type === "BadRequestError" &&
          error.code === "INVALID_OTC" &&
          error.message === "Invalid verification code." &&
          !("redirectUrl" in body),
        "Incorrect code response",
      )
      .toBe(true);
    const message = "Failed to verify code, please try again";
    const notice = portal.getByText(message, { exact: true });
    const submit = portal.getByRole("button", { name: "Continue", exact: true });
    await notice.waitFor();
    expect.soft(!changed && (await notice.isVisible()), "Code refusal message").toBe(true);
    expect
      .soft(
        !changed &&
          (await field.inputValue()) === typo &&
          (await field.isEditable()) &&
          (await field.evaluate((node) => node.matches(":focus"))) &&
          (await submit.isEnabled()),
        "Ready to correct the entry",
      )
      .toBe(true);
    const input = await field.boundingBox();
    const label = await notice.boundingBox();
    const button = await submit.boundingBox();
    assert(input && label && button);
    expect
      .soft(
        !changed && input.y + input.height <= label.y && label.y + label.height <= button.y,
        "Refusal between code and Continue",
      )
      .toBe(true);
    expect(reader.url() === before, "Stay on the same page").toBe(true);
    await reader.keyboard.press("Tab");
    expect(await submit.evaluate((node) => node.matches(":focus")), "Tab to Continue").toBe(true);
    await reader.keyboard.press("Shift+Tab");
    expect(await field.evaluate((node) => node.matches(":focus")), "Return to Code").toBe(true);
    if (worker) {
      expect(await field.getAttribute("aria-invalid")).toBe("true");
      const id = await notice.getAttribute("id");
      assert(id, "Expected a description for the invalid code field");
      expect(await field.getAttribute("aria-describedby")).toBe(id);
      expect(await notice.getAttribute("role")).toBe("alert");
      const focused = await field.evaluate((node) => {
        const style = getComputedStyle(node);
        return (
          style.outlineStyle !== "none" &&
          style.outlineColor !== "rgba(0, 0, 0, 0)" &&
          parseFloat(style.outlineWidth) > 0
        );
      });
      expect(focused, "Keep the keyboard focus ring on the invalid field").toBe(true);
    }
    // Tabbing back selects the digits. Collapse the selection before the
    // screenshot so the browser cannot paint selected text over the mask.
    await field.press("End");
    if ((await afterRefusal()) === "dismissed") {
      expect.soft(changed ? 2 : posts, "No retry on dismissal").toBe(1);
      return;
    }
    await field.press("Backspace");
    expect
      .soft(
        !changed &&
          (await field.inputValue()) === typo.slice(0, 5) &&
          (await notice.isVisible()) &&
          posts === 1,
        "Keep the refusal during a partial edit",
      )
      .toBe(true);
  }

  const [, exchange] = await Promise.all([
    enter(memberCode).then((response) => {
      expect(response.status(), "Code verification status").toBe(200);
    }),
    reader.waitForResponse(
      (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/members/",
    ),
  ]);
  expect.soft(changed ? 0 : posts, "Automatic verification").toBe(afterRefusal ? 2 : 1);
  expect(exchange.status()).toBe(302);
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
  return exchange;
}
