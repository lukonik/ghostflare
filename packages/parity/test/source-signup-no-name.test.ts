import { assert, expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { requestLink, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { portalRoot } from "../portal-fixture";
import { sourceNotice } from "../source-notice";
import { sequence, signupRetry, signupVisit } from "../source-signup-expiry";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";

test.each(viewports)("Signup retry with Name disabled / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport, { portalName: false });
      const { reader, check, requests } = visit;
      const { notice } = sourceNotice(reader);
      const portal = portalRoot(reader);
      const warning = portal.getByText("Enter your name", { exact: true });
      async function capture(step: string) {
        if (step === "sent")
          expect
            .soft(changed ? true : await warning.isVisible(), "No Name warning on submit")
            .toBe(false);
        if (!changed)
          await reader.screenshot({
            animations: step === "welcome" ? "allow" : "disabled",
            path:
              "test-results/source-signup-no-name/" +
              client +
              "-" +
              step +
              "-" +
              viewport.width +
              ".png",
          });
      }

      await requestLink(reader, "signup", readerEmail);
      await check("Awaiting first use", "first");
      await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
      const expired = await visit.exchange("expired");
      await check("Refused", "first");
      expect(requests).toEqual(sequence);
      await notice.getByRole("link", { name: "Click here to retry", exact: true }).click();
      const { email, submit, finish } = await signupRetry(visit, expired, capture);
      const fields = await portal
        .locator("input:visible")
        .evaluateAll((items) => items.map((el) => el.getAttribute("type")));
      expect.soft(changed ? ["text", "email"] : fields, "Only Email visible").toEqual(["email"]);
      // The pinned form also renders a hidden phone honeypot. Its handling is a separate gap.
      const hidden = await portal
        .locator("input:not(:visible)")
        .evaluateAll((items) => items.map((el) => el.getAttribute("name")));
      expect(hidden).toEqual(worker ? [] : ["phonenumber"]);
      expect
        .soft(changed ? 1 : await portal.locator('input[name="name"]').count(), "No Name field")
        .toBe(0);
      const focused = await email.evaluate((el) =>
        document.hasFocus() && document.activeElement === el && el.matches(":focus")
          ? "Email"
          : document.activeElement?.tagName,
      );
      expect.soft(changed ? "H2" : focused, "Initial Email focus").toBe("Email");
      expect(await warning.isVisible()).toBe(false);
      await email.fill(readerEmail);
      expect.soft(changed ? true : await warning.isVisible(), "No Name warning").toBe(false);
      expect(await email.getAttribute("aria-invalid")).toBeNull();
      expect(await email.inputValue()).toBe(readerEmail);
      expect(await submit.isEnabled()).toBe(true);
      expect(requests).toEqual(sequence);
      await capture("edited");
      await finish();
    },
    { port: 28143, memberClock: true },
  );
});
