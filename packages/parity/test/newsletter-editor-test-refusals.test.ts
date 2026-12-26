import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import { capture, preview, proofDraft, viewports } from "../newsletter-editor-helpers";

const output = "test-results/newsletter-editor-test-refusals";
const recipient = "proof-retry@example.test";
const message = "Email could not be sent, verify mail settings";

for (const size of viewports) {
  test("Owner retries a refused proof and tests a deleted draft at " + size.width, async () => {
    await withMemberPublication(
      async (site) => {
        const { page, password } = site;
        const owner = page.request;
        await page.setViewportSize(size);
        expect(
          (
            await owner.post(admin + "session/", { data: { username: fixture.email, password } })
          ).status(),
        ).toBe(201);
        const proof = await proofDraft(site, "October timetable", [page]);
        const { checkMail, createDraft } = proof;
        const removed = await createDraft("November timetable");
        await proof.checkState();
        const expected = {
          emails: [recipient],
          newsletter: proof.primary.slug,
          member_status: "free",
        };
        const refusals = [
          {
            scene: "deleted",
            error: { type: "NotFoundError", message: "Post not found.", context: null },
          },
          {
            scene: "context",
            error: { message: "Validation failed.", context: "Check the test recipient." },
          },
          { scene: "refused", error: { message } },
        ] as const;
        for (const [index, { scene, error }] of refusals.entries()) {
          const deleted = scene === "deleted";
          const { draft, path, checkState } = deleted ? removed : proof;
          await page.goto("about:blank");
          const modal = await preview(page, draft.id);
          const button = modal.getByRole("button", { name: "Test", exact: true });
          if (deleted) {
            const post = admin + "posts/" + draft.id + "/";
            const field = modal.getByRole("textbox", { name: "Email subject" });
            // Delete through Admin only once the browser's subject update is in flight.
            await page.route(
              (url) => url.pathname === post,
              async (route) => {
                if (route.request().method() !== "PUT") return route.continue();
                expect((await owner.delete(post)).status()).toBe(204);
                await route.continue();
              },
              { times: 1 },
            );
            const pending = page.waitForResponse(
              (response) =>
                response.request().method() === "PUT" && new URL(response.url()).pathname === post,
            );
            await field.fill("First subject");
            await field.press("Enter");
            expect((await pending).status()).toBe(404);
            await modal.getByRole("alert").waitFor();
            expect(await button.isDisabled()).toBe(true);
            await field.fill("");
            await field.press("Enter");
            await expect.poll(() => button.isEnabled()).toBe(true);
            expect(await field.inputValue()).toBe(draft.title);
            await checkState(undefined, null);
          } else {
            // Match the pinned modal test. The context case separately checks error precedence.
            await page.route(
              (url) => url.pathname === path,
              async (route) => {
                if (route.request().method() !== "POST") return route.continue();
                await route.fulfill({ status: 422, json: { errors: [error] } });
              },
              { times: 1 },
            );
            await checkState();
          }
          await checkMail([], { browserPosts: index });
          await button.press("Enter");
          const address = page.getByLabel("Send test email", { exact: true });
          const send = page.getByRole("button", { name: "Send", exact: true });
          await address.fill(recipient);
          const submission = () =>
            page.waitForResponse(
              (response) =>
                response.request().method() === "POST" && new URL(response.url()).pathname === path,
            );
          const first = submission();
          await send.click();
          const response = await first;
          expect(response.request().postDataJSON()).toEqual(expected);
          const failure = scene === "context" ? error.context : error.message;
          expect(response.status()).toBe(deleted ? 404 : 422);
          expect((await response.json()).errors).toEqual([
            deleted ? expect.objectContaining(error) : error,
          ]);
          await page.getByText(failure, { exact: true }).waitFor({ timeout: 5000 });
          expect(await address.inputValue()).toBe(recipient);
          await expect.poll(() => send.isEnabled()).toBe(true);
          await capture(page, output, scene);
          await checkState(undefined, deleted ? null : draft.updated_at);
          await checkMail([], { browserPosts: index + 1 });
          if (scene === "context") {
            expect(await page.getByText(error.message, { exact: true }).count()).toBe(0);
            await page.getByText(failure, { exact: true }).waitFor({ state: "hidden" });
          }
          if (scene !== "refused") continue;
          const retry = submission();
          await address.press("Enter");
          const accepted = await retry;
          expect(accepted.status()).toBe(204);
          const payload = accepted.request().postDataJSON();
          await page.getByText("Test email sent to " + recipient, { exact: true }).waitFor();
          await capture(page, output, "retry");
          await checkState();
          await removed.checkState(undefined, null);
          await checkMail([recipient], { browserPosts: 4 });
          if (import.meta.env.MODE === "changed") payload.emails = ["wrong@example.test"];
          expect(payload, "Proof retry payload").toEqual(expected);
        }
      },
      { port: 37536, controlClock: true, bulkMail: true, acceptBulk: true },
    );
  });
}
