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
const red = "rgb(240, 37, 37)";

async function focused(control: Locator) {
  return control.evaluate(
    (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus"),
  );
}

test.each(viewports)("Name on a signup retry / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { setMemberTime, origin } = publication;
      assert(setMemberTime);
      const visit = await signupVisit(publication, viewport);
      const { reader, check, requests, profiles } = visit;
      const { notice } = sourceNotice(reader);
      async function capture(step: string) {
        if (!changed)
          await reader.screenshot({
            animations: step === "welcome" ? "allow" : "disabled",
            path:
              "test-results/source-signup-name/" +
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
      const { name, email, submit, finish } = await signupRetry(visit, expired, capture);
      const formUrl = reader.url();
      const warning = portalRoot(reader).getByText("Enter your name", { exact: true });
      expect.soft(!changed && (await focused(name)), "Initial Name focus").toBe(true);
      expect(await name.getAttribute("aria-invalid")).toBeNull();
      expect(await warning.isVisible()).toBe(false);

      // Watch the browser separately from the two API clients used for independent reads.
      const duringValidation: string[] = [];
      function record(request: Request) {
        const url = new URL(request.url());
        if (url.origin === origin) duringValidation.push(request.method() + " " + url.pathname);
      }
      reader.on("request", record);
      await email.fill(readerEmail);
      await submit.click();
      await warning.waitFor({ timeout: 2000 });
      await name.evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((animation) => animation.finished));
      });
      const inputBox = await name.boundingBox();
      const messageBox = await warning.boundingBox();
      assert(inputBox && messageBox);
      expect
        .soft(
          !changed &&
            Math.abs(inputBox.x + inputBox.width - messageBox.x - messageBox.width) < 1 &&
            messageBox.y + messageBox.height <= inputBox.y &&
            inputBox.y - messageBox.y - messageBox.height < 12,
          "Name error above the right edge",
        )
        .toBe(true);

      async function invalid(step: string, value: string, active: Locator) {
        await check(step, "first");
        expect.soft(!changed && (await focused(active)), step + " focus").toBe(true);
        expect
          .soft(
            changed
              ? []
              : [
                  await warning.innerText(),
                  await warning.evaluate((el) => getComputedStyle(el).color),
                  await name.getAttribute("aria-invalid"),
                  await name.evaluate((el) => getComputedStyle(el).borderColor),
                  await email.getAttribute("aria-invalid"),
                ],
            step + " validation",
          )
          .toEqual(["Enter your name", red, "true", red, null]);
        expect
          .soft(
            changed ? [] : [await name.inputValue(), await email.inputValue()],
            step + " values",
          )
          .toEqual([value, readerEmail]);
        expect(await warning.isVisible()).toBe(true);
        expect(
          (await name.isEditable()) && (await email.isEditable()) && (await submit.isEnabled()),
        ).toBe(true);
        expect(reader.url() === formUrl && visit.landings === 3).toBe(true);
        expect(profiles).toEqual(worker ? [204] : [204, 204, 204]);
        expect(requests).toEqual(sequence);
        expect.soft(changed ? ["extra"] : duringValidation, step + " browser requests").toEqual([]);
        await capture(step);
      }

      await invalid("empty", "", submit);
      // Portal keeps the validation result while editing, until Sign up is pressed again.
      await name.fill(readerName);
      await invalid("edited", readerName, name);
      if (worker) {
        const id = await warning.getAttribute("id");
        assert(id);
        expect(await warning.getAttribute("role")).toBe("alert");
        expect(await name.getAttribute("aria-describedby")).toBe(id);
        const outlined = await name.evaluate((el) => {
          const style = getComputedStyle(el);
          return (
            el.matches(":focus-visible") &&
            style.outlineStyle !== "none" &&
            parseFloat(style.outlineWidth) > 0
          );
        });
        expect(outlined, "Keep focus visible on the invalid Name").toBe(true);
      }
      reader.off("request", record);
      await finish();
    },
    { port: 28141, memberClock: true },
  );
});
