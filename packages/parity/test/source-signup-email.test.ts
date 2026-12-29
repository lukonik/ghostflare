import type { Locator, Request } from "playwright";
import { assert, expect, test } from "vitest";
import { json, readerEmail, readerName, settings } from "../comment-fixture";
import { requestLink, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { portalRoot } from "../portal-fixture";
import { sourceNotice } from "../source-notice";
import { sequence, signupRetry, signupVisit } from "../source-signup-expiry";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const required = "Enter your email address";
const invalid = "Invalid email address";
const malformed = "reader-at-example.test";
const red = "rgb(240, 37, 37)";

function focused(control: Locator) {
  return control.evaluate((el) => document.hasFocus() && document.activeElement === el);
}

test.each(viewports)("Email on a signup retry / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { origin, setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport);
      const { reader, check, requests, profiles } = visit;
      const { notice } = sourceNotice(reader);
      const portal = portalRoot(reader);
      const warnings = portal.getByText(
        /^(Enter your email address|Invalid email address|Enter your name)$/,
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
        if (!changed && ["empty", "typed", "malformed", "corrected", "sent"].includes(step)) {
          await reader.screenshot({
            animations: "disabled",
            path:
              "test-results/source-signup-email/" +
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
      expect(await email.getAttribute("aria-invalid")).toBeNull();
      const formUrl = reader.url();
      reader.on("request", record);

      // Only a new submission replaces the previous warning, even after correction.
      async function rejected(step: string, value: string, warning: string, active: Locator) {
        await check(step, "first");
        // Ghost transitions the border to red after the first refused submission.
        await email.evaluate(async (el) => {
          await Promise.all(el.getAnimations().map((animation) => animation.finished));
        });
        expect
          .soft(changed ? [] : [await focused(submit), await focused(email)], step + " focus")
          .toEqual([active === submit, active === email]);
        expect
          .soft(
            changed ? [] : [await name.inputValue(), await email.inputValue()],
            step + " values",
          )
          .toEqual([readerName, value]);
        expect
          .soft(
            changed
              ? []
              : await warnings.evaluateAll((items) =>
                  items.map((el) => [
                    el.textContent,
                    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
                    getComputedStyle(el).color,
                  ]),
                ),
            step + " warning",
          )
          .toEqual([[warning, true, red]]);
        expect
          .soft(
            changed
              ? []
              : [
                  await name.getAttribute("aria-invalid"),
                  await email.getAttribute("aria-invalid"),
                  await email.evaluate((el) => getComputedStyle(el).borderColor),
                ],
            step + " validation",
          )
          .toEqual([null, "true", red]);
        if (worker) {
          const alert = await email.evaluate((el) => {
            const id = el.getAttribute("aria-describedby");
            const description = id && document.getElementById(id);
            return (
              description && description.getAttribute("role") === "alert" && description.textContent
            );
          });
          expect.soft(alert, step + " linked alert").toBe(warning);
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

      await name.fill(readerName);
      await submit.click();
      await rejected("empty", "", required, submit);
      await email.fill(malformed);
      await rejected("typed", malformed, required, email);
      await submit.click();
      await rejected("malformed", malformed, invalid, submit);
      await email.fill(readerEmail);
      await rejected("corrected", readerEmail, invalid, email);
      await finish();
    },
    { port: 28149, memberClock: true },
  );
});

test.runIf(worker && !changed)("Sign-in after a live signup policy change", async () => {
  await withMemberPublication(async (publication) => {
    const { reader, requests, check } = await signupVisit(publication, viewports[0]);
    const path = "/members/portal/#/portal";
    await reader.goto(path);
    const portal = portalRoot(reader);
    const email = portal.getByRole("textbox", { name: /^Email/ });
    await portal.getByRole("textbox", { name: "Name", exact: true }).fill(readerName);
    await email.fill(malformed);
    await portal.getByRole("button", { name: "Sign up", exact: true }).click();
    const alert = portal.getByRole("alert");
    expect(await alert.innerText()).toBe(invalid);

    // The same Portal URL resolves to sign-in when a focus refresh picks up invite-only access.
    const saved = await publication.page.request.put(settings, {
      data: { settings: [{ key: "members_signup_access", value: "invite" }] },
    });
    await json(saved, 200, "Restrict signup as Owner");
    await reader.evaluate(() => window.dispatchEvent(new Event("focus")));
    await portal.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    expect(reader.url()).toBe(publication.origin + path);
    async function signInState() {
      return [
        await alert.count(),
        await email.getAttribute("aria-invalid"),
        await email.getAttribute("aria-describedby"),
      ];
    }
    expect.soft(await signInState(), "No signup warning on sign-in").toEqual([0, null, null]);
    await email.fill(malformed);
    await portal.getByRole("button", { name: "Continue", exact: true }).click();
    expect(await focused(email)).toBe(true);
    expect(
      await email.evaluate(
        (el) =>
          el instanceof HTMLInputElement && el.validity.typeMismatch && !!el.validationMessage,
      ),
    ).toBe(true);
    expect.soft(await signInState(), "Native sign-in validation only").toEqual([0, null, null]);
    expect(requests).toEqual([]);
    await check("Sign-in still blocked", "initial");
  });
});
