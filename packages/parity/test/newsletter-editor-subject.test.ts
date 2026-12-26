import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import { body, capture, json, preview, proofDraft, viewports } from "../newsletter-editor-helpers";

const title = "An unusually long title for this week’s newsletter";
const proof = "The autumn ferry timetable";
const output = "test-results/newsletter-editor-subject";

test("Owner edits the draft subject in desktop preview and sends the saved subject", async () => {
  await withMemberPublication(
    async (site) => {
      const { page, password } = site;
      const owner = page.request;
      expect(
        (
          await owner.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const { draft, checkState, checkMail } = await proofDraft(site, title, [page]);
      const path = admin + "posts/" + draft.id + "/";
      const validation = "Email subject cannot be longer than 300 characters.";
      const writes: (string | null)[] = [];
      const revisions: (string | null)[] = [];
      page.on("request", (request) => {
        if (request.method() === "PUT" && new URL(request.url()).pathname === path) {
          writes.push(request.postDataJSON().posts[0].email_subject);
          revisions.push(new URL(request.url()).searchParams.get("save_revision"));
        }
      });

      let saved: string | null = null;
      let revision = draft.updated_at;
      const modal = page.getByTestId("post-preview-modal");
      const field = modal.getByRole("textbox", { name: "Email subject" });
      const button = modal.getByRole("button", { name: "Test", exact: true });
      async function close() {
        await modal.getByRole("button", { name: /^Close/ }).click();
        await modal.waitFor({ state: "hidden" });
      }
      async function save(value: string, key: "Tab" | "Enter", newer?: string, recovering = false) {
        await field.fill(value);
        if (recovering) expect(await button.count()).toBe(0);
        else expect(await button.isDisabled()).toBe(true);
        if (!value) {
          expect(await field.getAttribute("placeholder")).toBe(
            "An unusually long title for this week...",
          );
          await capture(page, output, "empty");
        }
        // Keep the first PUT pending while checking Test and staging the next edit.
        let release!: () => void;
        const pending = new Promise<void>((resolve) => (release = resolve));
        const count = writes.length;
        await page.route(
          (url) => url.pathname === path,
          async (route) => {
            await pending;
            await route.continue();
          },
          { times: 1 },
        );
        const response = page.waitForResponse(
          (r) => new URL(r.url()).pathname === path && r.request().method() === "PUT",
        );
        try {
          await field.press(key);
          await expect.poll(() => writes.length).toBe(count + 1);
          if (recovering) expect(await button.count()).toBe(0);
          else expect(await button.isDisabled()).toBe(true);
          if (newer) {
            await field.fill(newer);
            await field.press("Enter");
            expect(await button.isDisabled()).toBe(true);
            await capture(page, output, "pending");
          }
        } finally {
          release();
        }
        const first = await response;
        expect(first.status()).toBe(200);
        await expect.poll(() => button.isEnabled(), { timeout: 10000 }).toBe(true);
        expect(writes.slice(count)).toEqual(newer ? [value, newer] : [value || null]);
        // Reopening after failed preparation retries the explicit preview save.
        expect(revisions.slice(count)).toEqual(newer ? [null, null] : [recovering ? "true" : null]);
        saved = newer || value || null;
        expect(await field.inputValue()).toBe(saved ?? title);
        expect(await field.getAttribute("aria-invalid")).toBe("false");
        const [post] = (await json(await owner.get(path))).posts;
        expect(post.email_subject).toBe(saved);
        revision = post.updated_at;
      }
      await checkState(saved, revision);
      for (const size of viewports) {
        await page.setViewportSize(size);
        await preview(page, draft.id);
        expect(await field.inputValue()).toBe(title);
        await capture(page, output, "fallback");
        await save("The first crossing", "Tab", proof);
        await close();
        await preview(page, draft.id);
        expect(await field.inputValue()).toBe(proof);
        await capture(page, output, "reopened");
        // Choose the preview device while the switch is visible, then resize the browser.
        if (size.width === 1280) {
          await modal.getByLabel("Mobile", { exact: true }).click();
          for (const viewport of viewports) {
            await page.setViewportSize(viewport);
            expect(await field.count()).toBe(0);
            expect(await modal.getByTestId("post-preview-email-subject").innerText()).toBe(proof);
            await modal
              .getByTestId("post-preview-email-frame")
              .contentFrame()
              .getByText(body, { exact: true })
              .filter({ visible: true })
              .waitFor();
            await capture(page, output, "mobile");
          }
          await page.setViewportSize(size);
          await modal.getByLabel("Desktop", { exact: true }).click();
          expect(await field.inputValue()).toBe(proof);
        }
        await checkState(saved, revision);
        await checkMail([]);
        await save("", "Tab");
        const before = writes.length;
        const longest = "a".repeat(299) + "🚢";
        await field.fill(longest + "!");
        await field.press("Enter");
        const error = modal.getByText(validation, { exact: true });
        await error.waitFor();
        expect(await field.getAttribute("aria-invalid")).toBe("true");
        expect(await button.isDisabled()).toBe(true);
        await capture(page, output, "invalid");
        await modal.getByRole("tab", { name: "Web" }).click();
        expect(await field.count()).toBe(0);
        await modal.getByRole("button", { name: "Publish", exact: true }).click();
        await error.waitFor();
        expect(await field.inputValue()).toBe(longest + "!");
        await checkState(null, revision);
        expect(writes.length).toBe(before);
        await save(longest, "Enter");
        await error.waitFor({ state: "hidden" });
        await capture(page, output, "corrected");
        await save("", "Enter");
        await close();
        await checkState(null, revision);
      }
      await preview(page, draft.id);
      expect(await field.inputValue()).toBe(title);
      const before = writes.length;
      const invalid = "b".repeat(301);
      await field.fill(invalid);
      await modal.getByRole("tab", { name: "Web" }).click();
      await close();
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      await modal.getByTestId("post-preview-save-failed").waitFor();
      expect(await field.inputValue()).toBe(invalid);
      expect(await field.getAttribute("aria-invalid")).toBe("true");
      expect(await modal.locator("iframe").count()).toBe(0);
      expect(await button.count()).toBe(0);
      expect(writes.length).toBe(before);
      await capture(page, output, "recovery");
      await save(proof, "Enter", undefined, true);
      await checkState(proof, revision);
      await checkMail([]);
      await button.press("Enter");
      const address = page.getByLabel("Send test email", { exact: true });
      const recipient = "proof-subject@example.test";
      await address.fill(recipient);
      await address.press("Enter");
      await page.getByText("Test email sent to " + recipient, { exact: true }).waitFor();
      await capture(page, output, "sent");
      await address.press("Escape");
      await close();
      await checkState(proof, revision);
      await checkMail([recipient], { subject: proof });
      expect(writes).toHaveLength(11);
    },
    { port: 37532, controlClock: true, bulkMail: true, acceptBulk: true },
  );
});
