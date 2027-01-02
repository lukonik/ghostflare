import type { APIResponse, Page } from "playwright";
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
import { portalRoot, routeAssets } from "../portal-fixture";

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

async function visit(guest: Page, origin: string, post: string, step: string, warm: boolean) {
  const article = await guest.goto(postPath);
  assert(article);
  expect(article.status()).toBe(200);
  if (worker && warm) expect(article.headers()["x-ghostflare-cache"], step).toBe("HIT");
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
  expect(await box.getByRole("button", { name, exact: true }).and(signIn).isVisible()).toBe(true);
  return { language: await guest.locator("html").getAttribute("lang"), name, signIn };
}

test("Source guest discussion follows the saved publication locale and its restoration", async () => {
  await withMemberPublication(
    async ({ page, password, origin, openViewer }) => {
      const post = await setupDiscussion(page, origin, password);
      const returning = await openViewer();
      await loadLocalComments(returning);
      for (const [step, locale, label] of [
        ["initial", "en", english],
        ["German", "de", german],
        ["restored", "en", english],
      ] as const) {
        if (step !== "initial") {
          const response = await page.request.put(settings, {
            data: { settings: [{ key: "locale", value: locale }] },
          });
          const written = await readLocale(response, step + " write");
          expect.soft(written, step + " write response").toBe(locale);
        }
        const saved = await readLocale(await page.request.get(settings), step + " read");
        const guest = await openViewer();
        await loadLocalComments(guest);
        await routeAssets(guest);
        const fresh = await visit(guest, origin, post, step, false);
        const copy = { saved, language: fresh.language, name: fresh.name };
        if (step === "German" && mode === "changed") copy.name = english;
        if (step === "German" && mode === "changed-language") copy.language = "en";
        if (step === "German" && mode === "changed-locale") copy.saved = "en";
        expect.soft(copy.saved, step + " saved locale").toBe(locale);
        expect.soft(copy.language, step + " document language").toBe(locale);
        expect.soft(copy.name, step + " accessible sign-in label").toBe(label);

        const warm = await visit(returning, origin, post, step, true);
        expect.soft(warm.language, step + " warm document language").toBe(locale);
        expect.soft(warm.name, step + " warm accessible sign-in label").toBe(label);
        if (mode === "test") {
          await guest
            .locator(".gh-comments")
            .evaluate((el) => el.scrollIntoView({ block: "center" }));
          await guest.screenshot({
            animations: "disabled",
            path: `test-results/discussion-locale/${worker ? "worker" : "ghost"}-${step}.png`,
          });
        }
        await fresh.signIn.click();
        await portalRoot(guest).getByRole("textbox").waitFor();
        expect(guest.url()).toBe(
          origin + (worker ? "/members/portal/" : postPath) + "#/portal/signin",
        );
        await identity(guest, false);
        await guest.context().close();
      }
      await returning.context().close();
    },
    { port: 28236 },
  );
});
