import type { Page } from "playwright";
import { expect, test } from "vitest";
import { postPath, settings } from "../comment-fixture";
import { fixture } from "../fixture";
import { captureReader, securePublication, setupPrivateArticle } from "../secure-publication";

const changed = import.meta.env.MODE === "changed";
const article = postPath + "?utm_source=harbor&edition=morning";
const gate = "/private/?r=" + encodeURIComponent(article);

async function gated(page: Page, origin: string, code: string) {
  const response = await page.goto(article);
  expect(page.url()).toBe(origin + gate);
  expect(response?.headers()["cache-control"]).toContain("no-store");
  const html = await response!.text();
  expect([code, fixture.title, fixture.body].some((value) => html.includes(value))).toBe(false);
  expect(
    await page.getByRole("textbox", { name: "Your email address" }).isVisible(),
    "An anonymous reader can subscribe inline",
  ).toBe(true);
  expect(await page.getByRole("link", { name: "Site owner login" }).getAttribute("href")).toMatch(
    /\/ghost\/?$/,
  );
}

test("Anonymous readers enter a code in the private site dialog and return to the article", async () => {
  await using site = await securePublication(2500);
  const { origin, viewer } = site;
  const owner = await viewer();
  const code = await setupPrivateArticle(owner, origin);
  const reader = await viewer();
  await gated(reader, origin, code);
  const trigger = reader.getByRole("link", { name: "Enter access code" });
  const dialog = reader.getByRole("dialog", { name: "Enter access code" });
  const field = reader.getByPlaceholder("Access code", { exact: true });
  expect(await field.isVisible()).toBe(false);
  await captureReader(reader, "signup");
  async function opened() {
    await dialog.waitFor();
    expect(await field.evaluate((el) => document.activeElement === el)).toBe(true);
  }
  await trigger.press("Enter");
  await opened();
  await captureReader(reader, "dialog");
  await field.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  expect(await trigger.evaluate((el) => document.activeElement === el)).toBe(true);
  await trigger.click();
  await opened();
  await dialog.getByRole("button", { name: "Close" }).click();
  await dialog.waitFor({ state: "hidden" });
  await trigger.click();
  await opened();
  await reader.mouse.click(10, 10);
  await dialog.waitFor({ state: "hidden" });
  await reader.setViewportSize({ width: 390, height: 844 });
  await trigger.click();
  await opened();
  await field.fill("incorrect");
  await dialog.getByRole("button", { name: /Enter/ }).click();
  await dialog.getByText("Incorrect access code.", { exact: true }).waitFor();
  await opened();
  expect(reader.url()).toBe(origin + gate);
  const grants = async () =>
    (await reader.context().cookies(origin)).filter((c) => c.name === "ghost-private");
  expect((await grants()).length).toBe(0);
  await captureReader(reader, "error");
  await field.fill(code);
  await field.press("Enter");
  await reader.waitForURL(origin + article);
  const returned = new URL(reader.url());
  if (changed) returned.searchParams.delete("edition");
  expect(returned.href, "Code entry preserves the article and both query parameters").toBe(
    origin + article,
  );
  const cookies = await grants();
  expect(cookies.length).toBe(1);
  const { httpOnly, secure, sameSite, path } = cookies[0];
  expect({ httpOnly, secure, sameSite, path }).toEqual({
    httpOnly: true,
    secure: true,
    sameSite: "None",
    path: "/",
  });
  expect((await reader.request.get("/members/api/member/")).status()).toBe(204);
  await reader.getByText(fixture.body, { exact: true }).first().waitFor();
  await reader.reload();
  await reader.getByText(fixture.body, { exact: true }).first().waitFor();
  const tab = await reader.context().newPage();
  await tab.goto(article);
  await tab.getByText(fixture.body, { exact: true }).first().waitFor();
  await gated(await viewer(), origin, code);

  // An older browser without native modal support can still enter the code.
  const fallback = await viewer();
  await fallback.addInitScript(() => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { value: undefined });
  });
  await fallback.goto(article);
  const inline = fallback.getByPlaceholder("Access code", { exact: true });
  expect(await inline.isVisible()).toBe(true);
  await inline.fill(code);
  await inline.press("Enter");
  await fallback.waitForURL(origin + article);
  await fallback.getByText(fixture.body, { exact: true }).first().waitFor();

  expect((await owner.request.post(settings + "access_code/regenerate/")).status()).toBe(200);
  await gated(reader, origin, code);
  await gated(tab, origin, code);
});
