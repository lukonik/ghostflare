import { assert, expect, test } from "vitest";
import { readerEmail, readerName } from "../comment-fixture";
import { requestLink, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { portalRoot } from "../portal-fixture";
import { sourceNotice } from "../source-notice";
import { sequence, signupRetry, signupVisit } from "../source-signup-expiry";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";

test.each(viewports)("Failed replacement signup / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport);
      const { reader, check, requests, profiles } = visit;
      const { notice } = sourceNotice(reader);
      const portal = portalRoot(reader);
      async function capture(step: string) {
        if (step === "dismissed" || step === "sent") {
          const notices = portal
            .locator(
              '[role="alert"], [data-testid="popup-notification-error"], [aria-label="Close notification"]',
            )
            .filter({ visible: true });
          expect.soft(changed ? 1 : await notices.count(), step + " failure cleared").toBe(0);
        }
        if (step === "sent") {
          expect
            .soft(changed ? 1 : await portal.locator("input").count(), "No code challenge")
            .toBe(0);
          expect(await portal.getByRole("button", { name: "Close", exact: true }).isVisible()).toBe(
            true,
          );
        }
        if (!changed) {
          await reader.screenshot({
            animations: "disabled",
            path: `test-results/source-signup-failure/${client}-${step}-${viewport.width}.png`,
          });
        }
      }

      await requestLink(reader, "signup", readerEmail);
      await check("Awaiting first use", "first");
      await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
      const expired = await visit.exchange("expired");
      await check("Refused", "first");
      expect(requests).toEqual(sequence);
      await notice.getByRole("link", { name: "Click here to retry", exact: true }).click();
      const { name, email, submit, fail, finish } = await signupRetry(visit, expired, capture);
      await name.fill(readerName);
      await email.fill(readerEmail);
      const form = reader.url();
      await fail();

      const popup = portal.getByTestId("popup-notification-error");
      const error = worker ? popup.getByRole("alert") : popup.locator("p");
      const close = portal.getByRole("button", { name: "Close notification", exact: true });
      const action = portal.getByRole("button", { name: "Retry", exact: true });
      await error.waitFor();
      expect
        .soft(changed ? "" : await error.innerText(), "Failure text")
        .toBe("Failed to sign up, please try again");
      expect.soft(!changed && (await close.isVisible()), "Dismissible failure").toBe(true);
      async function retained(step: string) {
        const button = step === "failed" ? action : submit;
        await button.waitFor();
        expect
          .soft(changed ? "" : await button.innerText(), step + " action")
          .toBe(step === "failed" ? "Retry" : "Sign up");
        await check(step, "first");
        expect
          .soft(
            changed ? [] : [await name.inputValue(), await email.inputValue()],
            step + " retained inputs",
          )
          .toEqual([readerName, readerEmail]);
        expect(
          (await name.isEditable()) && (await email.isEditable()) && (await button.isEnabled()),
        ).toBe(true);
        expect(reader.url() === form && visit.landings === 3).toBe(true);
        expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
        expect
          .soft(changed ? [] : requests, step + " requests")
          .toEqual([...sequence, ...sequence.slice(0, 2)]);
        expect
          .soft(
            changed
              ? ""
              : await portal.evaluate(() => document.hasFocus() && document.activeElement?.tagName),
            step + " focus",
          )
          .toBe("BODY");
        expect(await error.isVisible()).toBe(step === "failed");
        await capture(step);
      }
      await retained("failed");
      await close.click();
      await popup.waitFor({ state: "hidden" });
      await retained("dismissed");
      await finish();
    },
    { port: 28255, memberClock: true },
  );
});
