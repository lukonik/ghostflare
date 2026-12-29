import type { Request } from "playwright";
import { assert, expect, test } from "vitest";
import { readerEmail, readerName } from "../comment-fixture";
import { requestLink, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { guestLinks } from "../portal-email";
import { portalRoot } from "../portal-fixture";
import { sourceNotice } from "../source-notice";
import { sequence, signupRetry, signupVisit } from "../source-signup-expiry";
import { pinnedPortal } from "../subscriber-browsers";

const changed = import.meta.env.MODE === "changed";
const client = worker ? "worker" : pinnedPortal ? "pin" : "ghost";
const accent = "rgb(255, 26, 117)";
const cases = viewports.flatMap((viewport) =>
  [true, false].map((portalName) => ({
    viewport,
    portalName,
    scene: (portalName ? "name-" : "email-") + viewport.width,
  })),
);

test.each(cases)("Confirm signup on Source / $scene", async ({ viewport, portalName, scene }) => {
  await withMemberPublication(
    async (publication) => {
      const { origin, setMemberTime } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport, { portalName });
      const { reader, check, requests, profiles } = visit;
      const { notice } = sourceNotice(reader);
      const portal = portalRoot(reader);
      async function capture(step: string) {
        if (!changed && ["sent", "focused", "closed"].includes(step))
          await reader.screenshot({
            animations: "disabled",
            path:
              "test-results/source-signup-confirmation/" +
              client +
              "-" +
              step +
              "-" +
              scene +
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
      const { name, email, finish } = await signupRetry(visit, expired, capture);
      if (portalName) await name.fill(readerName);
      await email.fill(readerEmail);

      // Watch browser traffic separately from the two API clients used by check().
      const calls: string[] = [];
      function record(req: Request) {
        const url = new URL(req.url());
        if (url.origin === origin)
          calls.push(req.method() + " " + (req.resourceType() === "font" ? "font" : url.pathname));
      }
      reader.on("request", record);
      const formUrl = reader.url();
      await finish(async () => {
        // Exclude the separate Ghost credit outside the confirmation.
        const prompt = worker ? portal : portal.locator(".gh-portal-content");
        expect
          .soft(changed ? "" : await prompt.getByRole("heading").innerText(), "Signup title")
          .toBe("Now check your email!");
        expect
          .soft(
            changed ? "" : await prompt.locator("p").innerText(),
            "Confirmation and spam guidance",
          )
          .toBe(
            "To complete signup, click the confirmation link in your inbox. If it doesn't arrive within 3 minutes, check your spam folder!",
          );
        expect
          .soft(changed || (await prompt.innerText()).includes(readerEmail), "Address hidden")
          .toBe(false);
        const icon = prompt.locator("svg:not(button *)");
        const envelope = await icon.evaluate((el) => {
          const { width, height } = el.getBoundingClientRect();
          return [
            width,
            height,
            getComputedStyle(el).color,
            !!el.querySelector('rect[width="20"][height="16"]') && !!el.querySelector("path"),
            el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          ];
        });
        expect
          .soft(changed ? [] : envelope, "Accent envelope")
          .toEqual([44, 24, accent, true, true]);
        const buttons = prompt.getByRole("button");
        const labels = await buttons.evaluateAll((items) =>
          items.map((el) => el.getAttribute("aria-label") || el.textContent),
        );
        expect.soft(changed ? [] : labels, "Dismissal controls").toEqual(["Close popup", "Close"]);
        expect
          .soft(changed ? 1 : await prompt.locator("input, a").count(), "No code or links")
          .toBe(0);
        const close = buttons.last();
        const action = await close.evaluate((el) => {
          const { width, height } = el.getBoundingClientRect();
          return [width, height, getComputedStyle(el).backgroundColor, el.matches(":enabled")];
        });
        expect
          .soft(changed ? [] : action, "Full-width Close")
          .toEqual([viewport.width === 390 ? 334 : 416, 42, accent, true]);
        const inactive = await prompt.evaluate(
          () => document.hasFocus() && document.activeElement === document.body,
        );
        expect.soft(!changed && inactive, "Initial document focus").toBe(true);
        for (const label of ["Close popup", "Close"]) {
          await reader.keyboard.press("Tab");
          const active = await prompt
            .getByRole("button", { name: label, exact: true })
            .evaluateAll(
              ([el]) =>
                document.hasFocus() &&
                document.activeElement === el &&
                el.matches(":focus-visible") &&
                getComputedStyle(el).outlineStyle !== "none",
            );
          expect.soft(!changed && active, "Tab to " + label).toBe(true);
        }
        await capture("focused");
        expect
          .soft(changed ? [] : calls, "Only the replacement request")
          .toEqual(sequence.slice(0, 2));
        expect(reader.url() === formUrl && visit.landings === 3).toBe(true);
        const historyLength = await reader.evaluate(() => history.length);
        calls.length = 0;

        await reader.keyboard.press("Enter");
        await portal.waitFor({ state: "hidden", timeout: 2000 });
        await reader.waitForURL(origin + "/", { timeout: 2000 });
        expect
          .soft(
            !changed && !(await notice.isVisible()) && reader.url() === origin + "/",
            "Quiet return to Source",
          )
          .toBe(true);
        expect
          .soft(changed ? 0 : await reader.evaluate(() => history.length), "New history entry")
          .toBe(historyLength + 1);
        await check("Dismissed", "replacement");
        expect(await guestLinks(reader)).toEqual(["Sign in", "Subscribe"]);
        await capture("closed");
        reader.off("request", record);
        expect
          .soft(changed ? ["extra"] : calls, "Dismissal requests")
          .toEqual(worker ? ["GET /", "GET font"] : []);
        expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
        expect(visit.landings).toBe(worker ? 4 : 3);
      });
    },
    { port: 28145, memberClock: true },
  );
});
