import type { Page } from "playwright";
import { assert, expect } from "vitest";
import { worker } from "./member-helpers";
import { portalRoot } from "./portal-fixture";

const changed = import.meta.env.MODE === "changed";

export function sourceNotice(reader: Page) {
  const notice = worker
    ? reader.locator(".member-email-notice")
    : reader.frameLocator('iframe[title="portal-notification"]').locator(".gh-portal-notification");
  const close = worker
    ? notice.getByRole("button", { name: "Close notification", exact: true })
    : notice.locator('.gh-portal-notification-closeicon[alt="Close"]');

  return { notice, close };
}

// Both first signup and direct sign-in return to the same Source homepage.
export async function inspectWelcome(
  reader: Page,
  result: URL,
  visit: { readonly landings: number },
  expectedLandings = 2,
) {
  const { notice, close } = sourceNotice(reader);
  const portal = portalRoot(reader);
  const viewport = reader.viewportSize();
  assert(viewport);
  const { width } = viewport;
  const origin = result.origin;
  await notice.waitFor({ timeout: 4000 });
  const shown = Date.now();
  const historyLength = await reader.evaluate(() => history.length);
  // Ghost slides in horizontally on desktop and vertically on a phone.
  await notice.evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((a) => a.finished));
  });
  const box = await notice.boundingBox();
  assert(box);
  expect([box.y, box.height]).toEqual([12, 74]);
  expect.soft(changed ? 0 : box.width, "Welcome width").toBe(Math.min(380, width - 24));
  expect.soft(changed ? 0 : width - box.x - box.width, "Right inset").toBe(12);
  const message = notice.locator(worker ? '[role="status"]' : "p");

  expect
    .soft(
      !changed && (await close.isVisible()) && (await notice.locator("a").count()) === 0,
      "Dismiss without a link",
    )
    .toBe(true);
  expect(await portal.isVisible()).toBe(false);
  expect(reader.url() === result.href, "Flags while visible").toBe(true);

  const hit = await close.boundingBox();
  assert(hit);
  expect
    .soft(
      changed ? [] : [hit.width, hit.height, hit.y - box.y, box.x + box.width - hit.x - hit.width],
      "Close target",
    )
    .toEqual([32, 32, 10, 10]);
  const navigation = reader.locator(".gh-navigation-members");
  expect((await navigation.locator("a").allTextContents()).map((text) => text.trim())).toEqual([
    "Account",
  ]);

  expect(visit.landings).toBe(expectedLandings);
  async function dismiss(via: string) {
    // A broken Close must not pass by waiting for the automatic timeout.
    if (via === "close") await close.click({ timeout: 1000 });
    const timeout = via === "close" ? 1000 : 6000;
    await notice.waitFor({ state: "hidden", timeout });
    const elapsed = Date.now() - shown;
    expect
      .soft(!changed && (via === "close" ? elapsed < 2400 : elapsed >= 2400), "Dismissal path")
      .toBe(true);
    await expect.poll(() => reader.url() === origin + "/", { timeout: 1000 }).toBe(true);
    expect.soft(changed ? "?action=stale" : new URL(reader.url()).search, "Flags removed").toBe("");
    expect
      .soft(changed ? expectedLandings + 1 : visit.landings, "Clean up in place")
      .toBe(expectedLandings);
    const cleanedLength = await reader.evaluate(() => history.length);
    expect
      .soft(changed ? cleanedLength + 1 : cleanedLength, "Replace history entry")
      .toBe(historyLength);
  }
  async function account() {
    if (width === 390) await reader.getByRole("button", { name: "Menu", exact: true }).click();
    await navigation.getByRole("link", { name: "Account", exact: true }).waitFor();
    expect((await navigation.locator("a").allTextContents()).map((text) => text.trim())).toEqual([
      "Account",
    ]);
  }

  return { message, dismiss, account };
}
