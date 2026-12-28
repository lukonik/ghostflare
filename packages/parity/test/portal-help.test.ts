import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
import { json, loadLocalComments, postPath, readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { freshOpen } from "../portal-fixture";
import { openHelp, withSupportVisits } from "../portal-support";

const changed = import.meta.env.MODE === "changed";

function focused(action: Locator) {
  return action.evaluate(
    (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus-visible"),
  );
}

async function tabTo(page: Page, action: Locator) {
  await action.waitFor();
  for (let count = 0; count < 16 && !(await focused(action)); count++) {
    await page.keyboard.press("Tab");
  }
  expect(await focused(action), "Keyboard focus on the profile action").toBe(true);
}

async function publishArticle(owner: Page, reader: Page) {
  await loadLocalComments(reader, process.env.PARITY_COMMENTS_BUNDLE);
  const response = await owner.request.post(admin + "posts/", {
    data: { posts: [{ title: fixture.title, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  expect((await json(response, 201, "Publish a public article")).posts).toMatchObject([
    { slug: fixture.slug, status: "published", visibility: "public" },
  ]);
}

test("Back from account settings remembers newsletter help or Account Home", async () => {
  await withSupportVisits(
    2979,
    async ({ reader, portal, scene, address }) => {
      const home = portal.getByText("Your account", { exact: true });
      const back = portal.getByRole("button", { name: "Back", exact: true });
      const close = portal.getByRole("button", { name: "Close popup", exact: true });
      const edit = portal.getByRole("button").filter({ hasText: "Edit" });
      const shortcut = portal.getByRole("button", { name: "account settings area", exact: true });
      const key = reader.viewportSize()!.width === 1280 ? "Enter" : "Space";

      async function capture(step: string) {
        if (changed) return;
        await portal.evaluate((el) => el.ownerDocument.fonts.ready.then(() => true));
        await reader.screenshot({
          path:
            "test-results/portal-help/" +
            (worker ? "worker-" : "ghost-") +
            step +
            "-" +
            scene +
            ".png",
          animations: "disabled",
        });
      }
      async function checkHelp() {
        await portal.getByText("Get in touch for help", { exact: true }).waitFor();
        const instruction = (label: string) =>
          portal.getByText(label, { exact: true }).locator("xpath=following-sibling::*[1]");
        const verify = instruction("Verify your email address is correct");
        expect(await verify.locator("strong").innerText()).toBe(readerEmail);
        expect(await verify.getByRole("button").innerText()).toBe("account settings area");
        for (const label of ["Create a new contact", "Check with your mail provider"]) {
          expect(await instruction(label).locator("strong").innerText()).toBe("test@example.com");
        }
        const support = portal.locator('a[href^="mailto:"]');
        expect(await support.innerText()).toBe(address);
        expect(await support.getAttribute("href")).toBe("mailto:" + address);
      }

      async function profile(from: "help" | "account") {
        const action = from === "help" ? shortcut : edit;
        if (from === "help") {
          for (const control of [back, close, shortcut]) {
            await reader.keyboard.press("Tab");
            expect(await focused(control), "Back, Close, then the help shortcut").toBe(true);
          }
          await reader.keyboard.press("Tab");
          expect(await focused(portal.locator('a[href^="mailto:"]'))).toBe(true);
          await reader.keyboard.press("Shift+Tab");
          const returned = await focused(action);
          expect.soft(changed ? !returned : returned, "Shortcut focus / " + scene).toBe(true);
          await capture("shortcut");
        } else {
          await tabTo(reader, action);
        }
        expect(await focused(action)).toBe(true);
        await reader.keyboard.press(key);
        await portal.getByText("Account settings", { exact: true }).waitFor();
        const name = portal.getByRole("textbox", { name: "Name", exact: true });
        const email = portal.getByRole("textbox", { name: "Email", exact: true });
        expect(await name.inputValue()).toBe("");
        expect(await name.getAttribute("placeholder")).toBe("Jamie Larson");
        const memberAddress = await email.inputValue();
        expect
          .soft(changed ? address : memberAddress, "Profile email / " + from + " / " + scene)
          .toBe(readerEmail);
        // Updating the address is still a separate G16 difference.
        expect(await email.isEditable()).toBe(!worker);
        expect(await portal.getByRole("button", { name: "Save", exact: true }).isEnabled()).toBe(
          true,
        );
        await reader.keyboard.press("Tab");
        expect(await focused(back), "First Tab in profile").toBe(true);
        await capture("profile-" + from);
        await reader.keyboard.press("Tab");
        expect(await focused(close)).toBe(true);
        await reader.keyboard.press("Shift+Tab");
        expect(await focused(back)).toBe(true);
        await reader.keyboard.press("Enter");
        await portal.getByText(/^(Your account|Get in touch for help)$/).waitFor();
        const destination = (await home.isVisible()) ? "account" : "help";
        expect.soft(changed ? "other" : destination, "Back / " + from + " / " + scene).toBe(from);
      }

      await openHelp(portal);
      await checkHelp();
      await profile("help");
      await checkHelp();
      await capture("returned");
      // Ghost retains the previous page after profile Back. A second Back
      // from help now leads home, unlike Back on a fresh help visit.
      await back.click();
      await home.waitFor();
      await profile("account");
      await home.waitFor();
      expect(await portal.getByRole("link", { name: "Contact support" }).getAttribute("href")).toBe(
        "mailto:" + address,
      );
      await openHelp(portal);
      await back.click();
      await portal.getByText("Email preferences", { exact: true }).waitFor();
      await portal.getByRole("button", { name: /Get help/ }).click();
      await checkHelp();
      await close.click();
      await portal.waitFor({ state: "hidden" });
      await reader.waitForURL((url) => url.pathname === "/" && !url.hash);

      // Source also links to Account directly from an article.
      await freshOpen(reader, postPath, true);
      if (reader.viewportSize()!.width === 390) await reader.locator(".gh-burger").click();
      await reader
        .locator(".gh-navigation-members")
        .getByRole("link", { name: "Account", exact: true })
        .click();
      await home.waitFor();
      await openHelp(portal);
      await shortcut.click();
      await portal.getByText("Account settings", { exact: true }).waitFor();
      await back.click();
      await checkHelp();
      await close.click();
      await portal.waitFor({ state: "hidden" });
      await reader.waitForURL((url) => url.pathname === postPath && !url.hash);
      const body = await reader.locator(".gh-content").innerText();
      expect.soft(changed ? "" : body, "Article after Close / " + scene).toContain(fixture.body);
    },
    publishArticle,
  );
});
