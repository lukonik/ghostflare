import type { Locator, Request } from "playwright";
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
const nameWarning = "Enter your name";
const emailWarning = "Enter your email address";
const red = "rgb(240, 37, 37)";

function focused(control: Locator) {
  return control.evaluate((el) => document.hasFocus() && document.activeElement === el);
}

test.each(viewports)("Empty fields on a signup retry / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { origin, setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport);
      const { reader, check, requests, profiles } = visit;
      const { notice } = sourceNotice(reader);
      const portal = portalRoot(reader);
      const warnings = portal.locator(
        worker ? '[role="alert"]' : ".gh-portal-input-labelcontainer p",
      );
      const calls: string[] = [];
      function record(request: Request) {
        const url = new URL(request.url());
        if (url.origin === origin) calls.push(request.method() + " " + url.pathname);
      }
      async function capture(step: string) {
        if (step === "sent") {
          reader.off("request", record);
          expect.soft(changed ? [] : calls, "Only one replacement").toEqual(sequence.slice(0, 2));
          expect.soft(changed ? 1 : await warnings.count(), "Warnings cleared").toBe(0);
          expect.soft(changed ? 1 : await portal.locator("input").count(), "No code entry").toBe(0);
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
        if (!changed && ["empty", "typed", "email-only", "corrected", "sent"].includes(step)) {
          await reader.screenshot({
            animations: "disabled",
            path:
              "test-results/source-signup-empty/" +
              client +
              "-" +
              step +
              "-" +
              viewport.width +
              ".png",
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
      const { name, email, submit, finish } = await signupRetry(visit, expired, capture);
      expect.soft(!changed && (await focused(name)), "Initial Name focus").toBe(true);
      expect(await warnings.count()).toBe(0);
      expect(await name.getAttribute("aria-invalid")).toBeNull();
      expect(await email.getAttribute("aria-invalid")).toBeNull();
      const formUrl = reader.url();
      reader.on("request", record);

      async function rejected(
        step: string,
        active: Locator,
        values: [string, string],
        both: boolean,
      ) {
        await check(step, "first");
        const expected = both ? [nameWarning, emailWarning] : [nameWarning];
        const messages = await warnings.evaluateAll((items) =>
          items.map((el) => [
            el.textContent,
            el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
            getComputedStyle(el).color,
          ]),
        );
        expect
          .soft(changed ? (both ? [...messages].reverse() : []) : messages, step + " warnings")
          .toEqual(expected.map((text) => [text, true, red]));
        expect.soft(!changed && (await focused(active)), step + " focus").toBe(true);
        expect
          .soft(
            changed ? [] : [await name.inputValue(), await email.inputValue()],
            step + " values",
          )
          .toEqual(values);
        for (const [index, field] of [name, email].entries()) {
          const warning = expected[index];
          const state = await field.evaluate(async (el, errorColor) => {
            // Wait for the border transition when a warning appears or clears.
            await Promise.all(el.getAnimations().map((animation) => animation.finished));
            return [
              el.getAttribute("aria-invalid"),
              getComputedStyle(el).borderColor === errorColor,
            ];
          }, red);
          expect
            .soft(changed ? [] : state, step + (index ? " Email" : " Name"))
            .toEqual(warning ? ["true", true] : [null, false]);
          if (worker) {
            const alert = await field.evaluate((el) => {
              const id = el.getAttribute("aria-describedby");
              if (id === null) return null;
              const description = document.getElementById(id);
              return description?.getAttribute("role") === "alert" && description.textContent;
            });
            expect.soft(alert, step + " linked alert").toBe(warning ?? null);
          }
        }
        expect(
          (await name.isEditable()) && (await email.isEditable()) && (await submit.isEnabled()),
        ).toBe(true);
        expect(reader.url() === formUrl && visit.landings === 3).toBe(true);
        expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
        expect(requests).toEqual(sequence);
        expect.soft(changed ? ["extra"] : calls, step + " browser requests").toEqual([]);
        await capture(step);
      }

      await submit.click();
      await rejected("empty", submit, ["", ""], true);
      await email.pressSequentially(readerEmail);
      await rejected("typed", email, ["", readerEmail], true);
      await submit.click();
      await rejected("email-only", submit, ["", readerEmail], false);
      await name.pressSequentially(readerName);
      await rejected("corrected", name, [readerName, readerEmail], false);
      await finish();
    },
    { port: 28151, memberClock: true },
  );
});
