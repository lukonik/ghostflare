import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { worker } from "../member-helpers";
import { openHelp, withSupportVisits } from "../portal-support";

const changed = import.meta.env.MODE === "changed";
async function checkLink(page: Page, link: Locator, address: string, scene: string) {
  await link.waitFor();
  const destination = await link.getAttribute("href");
  expect
    .soft(changed ? "mailto:other@example.test" : destination, "Destination / " + scene)
    .toBe("mailto:" + address);

  // Traverse the dialog or Portal iframe by keyboard. Never activate mailto links.
  const focused = () =>
    link.evaluate(
      (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus-visible"),
    );
  for (let tabs = 0; tabs < 16 && !(await focused()); tabs++) await page.keyboard.press("Tab");
  expect(await focused(), "Reach / " + scene).toBe(true);
  await page.keyboard.press("Shift+Tab");
  expect(await focused()).toBe(false);
  await page.keyboard.press("Tab");
  const returned = await focused();
  expect.soft(changed ? !returned : returned, "Return focus / " + scene).toBe(true);
  const { width, height } = page.viewportSize()!;
  await expect
    .poll(
      async () => {
        const box = await link.boundingBox();
        return (
          box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width &&
          box.y + box.height <= height
        );
      },
      { message: "Focused link fits / " + scene },
    )
    .toBe(true);
  if (!changed) {
    await link.evaluate((el) => el.ownerDocument.fonts.ready.then(() => true));
    await page.screenshot({
      path: "test-results/portal-support/" + (worker ? "worker-" : "ghost-") + scene + ".png",
      animations: "disabled",
    });
  }
}

test("Account and newsletter help use the saved recipient without changing the sender", async () => {
  await withSupportVisits(2975, async ({ reader, portal, address, scene }) => {
    await checkLink(
      reader,
      portal.getByRole("link", { name: "Contact support", exact: true }),
      address,
      "account-" + scene,
    );
    await openHelp(portal);
    for (const heading of ["Create a new contact", "Check with your mail provider"]) {
      const paragraph = portal
        .getByText(heading, { exact: true })
        .locator("xpath=following-sibling::*[1]");
      const sender = await paragraph.locator("strong").innerText();
      expect.soft(changed ? address : sender, heading + " / " + scene).toBe("test@example.com");
    }
    const help = portal.locator('a[href^="mailto:"]');
    const text = await help.innerText();
    expect.soft(changed ? readerEmail : text, "Displayed address / " + scene).toBe(address);
    await checkLink(reader, help, address, "help-" + scene);
  });
});
