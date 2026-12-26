import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import {
  body,
  capture as screenshot,
  preview,
  proofDraft,
  viewports,
} from "../newsletter-editor-helpers";

const changed = import.meta.env.MODE === "changed";
const title = "Autumn sailing dates";
const output = "test-results/newsletter-editor-test";
const capture = (page: Page, scene: string) => screenshot(page, output, scene);

test("Owner sends a draft proof from Preview while the Author can only preview", async () => {
  await withMemberPublication(
    async (site) => {
      const { page, password, mailUrl, openViewer, origin } = site;
      const owner = page.request;
      expect(
        (
          await owner.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const staff = await openViewer();
      const writer = await inviteAuthor(page, staff, mailUrl, origin);
      const { draft, path, primary, secondary, checkState, checkMail } = await proofDraft(
        site,
        title,
        [staff, page],
        writer.id,
      );
      const recipients: string[] = [];
      await checkState();
      const trigger = { name: "Test", exact: true };
      for (const size of viewports) {
        await staff.setViewportSize(size);
        const modal = await preview(staff, draft.id);
        expect(await modal.getByRole("button", trigger).count()).toBe(0);
        await capture(staff, "author");
        await modal.getByRole("button", { name: /^Close/ }).click();
        await modal.waitFor({ state: "hidden" });
      }
      await checkMail(recipients);
      for (const size of viewports) {
        await page.setViewportSize(size);
        const modal = await preview(page, draft.id);
        const select = modal.getByRole("combobox", { name: "Newsletter" });
        const option = /^Dockside Dispatch(?:\s|$)/;
        if (await select.evaluate((node) => node.tagName === "SELECT")) {
          const label = (await select.locator("option").allTextContents()).find((text) =>
            option.test(text),
          );
          assert(label);
          await select.selectOption({ label });
        } else {
          await select.click();
          await page.getByRole("option", { name: option }).click();
        }
        await modal
          .getByTestId("post-preview-email-frame")
          .contentFrame()
          .getByText(body, { exact: true })
          .filter({ visible: true })
          .waitFor();
        const button = modal.getByRole("button", trigger);
        await button.press("Enter");
        const address = page.getByLabel("Send test email", { exact: true });
        await address.waitFor();
        await expect
          .poll(() => address.evaluate((node) => node === document.activeElement))
          .toBe(true);
        expect((await address.inputValue()) === fixture.email, "Default staff address").toBe(true);
        await page.getByText("You’ll receive this as a free member.", { exact: true }).waitFor();
        await capture(page, "default");
        const invalid = page.getByText("Please enter a valid email", { exact: true });
        for (const value of ["bad-address", "a".repeat(65) + "@example.test"]) {
          await address.fill(value);
          await address.press("Enter");
          await invalid.waitFor();
          if (value === "bad-address") await capture(page, "invalid");
          await invalid.waitFor({ state: "hidden" });
          await checkMail(recipients);
        }
        const recipient = "proof-" + size.width + "@example.test";
        await address.fill("  " + recipient + "  ");
        // Hold the browser request so the second Enter lands while Send is disabled.
        let release!: () => void;
        const pending = new Promise<void>((resolve) => (release = resolve));
        await page.route(
          (url) => url.pathname === path,
          async (route) => {
            await pending;
            await route.continue();
          },
          { times: 1 },
        );
        const sent = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === path && response.request().method() === "POST",
        );
        try {
          await address.press("Enter");
          const sending = page.getByRole("button", { name: "Sending...", exact: true });
          await sending.waitFor();
          expect(await sending.isDisabled()).toBe(true);
          await address.press("Enter");
          await capture(page, "pending");
        } finally {
          release();
        }
        const response = await sent;
        expect(response.status()).toBe(204);

        const data = response.request().postDataJSON();
        if (changed && size.width === 390) data.newsletter = primary.slug;
        expect(data, "Selected newsletter and audience").toEqual({
          emails: [recipient],
          newsletter: secondary.slug,
          member_status: "free",
        });
        recipients.push(recipient);
        const success = page.getByText("Test email sent to " + recipient, { exact: true });
        await success.waitFor();
        expect((await address.inputValue()).trim() === recipient, "Proof address retained").toBe(
          true,
        );
        await capture(page, "sent");
        await success.waitFor({ state: "hidden" });
        await address.press("Escape");
        await address.waitFor({ state: "hidden" });
        await modal.waitFor();
        await expect
          .poll(() => button.evaluate((node) => node === document.activeElement))
          .toBe(true);
        await capture(page, "closed");
        await modal.getByRole("button", { name: /^Close/ }).click();
        await modal.waitFor({ state: "hidden" });
        await checkState();
        await checkMail(recipients);
      }
    },
    { port: 37530, controlClock: true, bulkMail: true, acceptBulk: true },
  );
});
