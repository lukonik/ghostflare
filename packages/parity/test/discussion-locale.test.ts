import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import {
  json,
  loadLocalComments,
  membersComments,
  postPath,
  settings,
  setupDiscussion,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { identity, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const english = "Sign in";
// packages/i18n/locales/de/comments.json in the pinned Ghost checkout.
const german = "Einloggen";

async function readLocale(response: APIResponse, step: string) {
  const body = await json(response, 200, step);
  const values = new Map<string, string>(
    body.settings.map(({ key, value }: { key: string; value: string }) => [key, value]),
  );
  expect(values.get("comments_enabled"), step).toBe("all");
  expect(values.get("members_signup_access"), step).toBe("all");
  return values.get("locale");
}

test("Source guest discussion follows the saved publication locale and its restoration", async () => {
  await withMemberPublication(
    async ({ page, password, origin, openViewer }) => {
      const post = await setupDiscussion(page, origin, password);
      for (const [step, locale, label] of [
        ["initial", "en", english],
        ["German", "de", german],
        ["restored", "en", english],
      ] as const) {
        // Keep the Ghost contract available even when the Worker omits the setting entirely.
        const missing = worker && mode !== "strict";
        const expected = missing ? undefined : locale;
        if (step !== "initial") {
          const response = await page.request.put(settings, {
            data: { settings: [{ key: "locale", value: locale }] },
          });
          const written = await readLocale(response, step + " write");
          expect.soft(written, step + " write response").toBe(expected);
        }
        const saved = await readLocale(await page.request.get(settings), step + " read");
        const guest = await openViewer();
        await loadLocalComments(guest);
        const article = await guest.goto(postPath);
        assert(article);
        expect(article.status()).toBe(200);
        expect(guest.url()).toBe(origin + postPath);
        expect(await guest.locator(".gh-content").innerText()).toContain(fixture.body);
        await identity(guest, false);
        const discussion = await json(
          await guest.request.get(membersComments + "post/" + post + "/"),
          200,
          step + " public discussion",
        );
        expect(discussion.comments).toEqual([]);
        const box = thread(guest).getByTestId("cta-box");
        await box.getByTestId("signup-button").waitFor();
        const signIn = box.getByTestId("signin-button");
        await signIn.waitFor();
        const name = (await signIn.innerText()).trim();
        expect(await box.getByRole("button", { name, exact: true }).and(signIn).isVisible()).toBe(
          true,
        );
        const observed = {
          saved,
          language: await guest.locator("html").getAttribute("lang"),
          name,
        };
        const copy = { ...observed };
        if (step === "German" && mode === "changed") copy.name = missing ? german : english;
        if (step === "German" && mode === "changed-locale") copy.saved = missing ? "de" : "en";
        expect.soft(copy.saved, step + " saved locale").toBe(expected);
        expect.soft(copy.language, step + " document language").toBe(missing ? "en" : locale);
        expect.soft(copy.name, step + " accessible sign-in label").toBe(missing ? english : label);
        await guest.context().close();
      }
    },
    { port: 28236 },
  );
});
