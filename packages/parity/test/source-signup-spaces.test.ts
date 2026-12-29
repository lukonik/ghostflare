import type { Locator, Request } from "playwright";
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
const cases = viewports.flatMap((viewport) => [
  {
    viewport,
    scene: "spaces-" + viewport.width,
    raw: "   ",
    expectedName: { submitted: "", saved: null, first: null },
  },
  {
    viewport,
    scene: "padded-" + viewport.width,
    raw: "  River   Stone  ",
    expectedName: { submitted: "River   Stone", saved: "River   Stone", first: "River" },
  },
]);

function focused(control: Locator) {
  return control.evaluate((el) => document.hasFocus() && document.activeElement === el);
}

test.each(cases)(
  "Spaces in the signup name / $scene",
  async ({ viewport, scene, raw, expectedName }) => {
    await withMemberPublication(
      async (publication) => {
        const { origin, setMemberTime } = publication;
        assert(setMemberTime);
        const visit = await signupVisit(publication, viewport, { expectedName });
        const { reader, check, requests } = visit;
        const { notice } = sourceNotice(reader);
        const portal = portalRoot(reader);
        const warning = portal.getByText("Enter your name", { exact: true });
        const calls: string[] = [];
        function record(request: Request) {
          const url = new URL(request.url());
          if (url.origin === origin) calls.push(request.method() + " " + url.pathname);
        }
        async function capture(step: string) {
          if (step === "sent") {
            reader.off("request", record);
            expect.soft(changed ? [] : calls, "Only one replacement").toEqual(sequence.slice(0, 2));
            expect.soft(changed || (await warning.isVisible()), "Name warning cleared").toBe(false);
            expect
              .soft(changed ? 1 : await portal.locator("input").count(), "No code entry")
              .toBe(0);
            const close = portal.getByRole("button", { name: "Close", exact: true });
            expect.soft(!changed && (await close.isVisible()), "Signup confirmation").toBe(true);
            expect
              .soft(
                !changed &&
                  (await portal.evaluate(
                    () => document.hasFocus() && document.activeElement === document.body,
                  )),
                "Confirmation focus",
              )
              .toBe(true);
          }
          if (!changed && ["empty", "edited", "sent"].includes(step))
            await reader.screenshot({
              animations: "disabled",
              path:
                "test-results/source-signup-spaces/" + client + "-" + step + "-" + scene + ".png",
            });
        }

        await requestLink(reader, "signup", readerEmail);
        await check("Awaiting first use", "first");
        await setMemberTime(Date.now() + 25 * 60 * 60 * 1000);
        const expired = await visit.exchange("expired");
        await check("Refused", "first");
        expect(requests).toEqual(sequence);
        await notice.getByRole("link", { name: "Click here to retry", exact: true }).click();
        const { name, email, submit, finish } = await signupRetry(visit, expired, capture);
        expect.soft(!changed && (await focused(name)), "Initial Name focus").toBe(true);
        expect(await warning.isVisible()).toBe(false);
        expect(await name.getAttribute("aria-invalid")).toBeNull();
        const formUrl = reader.url();
        reader.on("request", record);
        await email.fill(readerEmail);
        await submit.click();
        await warning.waitFor({ timeout: 2000 });

        // The previous validation result persists while the reader edits the raw field.
        async function invalid(step: string, value: string, active: Locator) {
          await check(step, "first");
          expect.soft(!changed && (await focused(active)), step + " focus").toBe(true);
          expect
            .soft(
              changed ? [] : [await name.inputValue(), await email.inputValue()],
              step + " values",
            )
            .toEqual([value, readerEmail]);
          expect
            .soft(
              changed
                ? []
                : [
                    await warning.isVisible(),
                    await name.getAttribute("aria-invalid"),
                    await email.getAttribute("aria-invalid"),
                  ],
              step + " validation",
            )
            .toEqual([true, "true", null]);
          expect(await submit.isEnabled()).toBe(true);
          expect(reader.url() === formUrl && visit.landings === 3).toBe(true);
          expect.soft(changed ? ["extra"] : calls, step + " browser requests").toEqual([]);
          await capture(step);
        }

        await invalid("empty", "", submit);
        await name.fill(raw);
        await invalid("edited", raw, name);
        await finish();
      },
      { port: 28147, memberClock: true },
    );
  },
);
