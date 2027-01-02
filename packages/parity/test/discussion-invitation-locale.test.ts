import type { Page } from "playwright";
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
const publication = "Fähre & „Meer“ <em>Nord</em>";
// clients/comments-ui/src/components/content/cta-box.tsx and locales/de/comments.json.
const copy = {
  en: {
    heading: "Start the conversation",
    invitation: `Become a member of ${publication} to start commenting.`,
    signup: "Sign up now",
    question: "Already a member?",
    signin: "Sign in",
  },
  de: {
    heading: "Beginne das Gespräch",
    invitation: `Werde Mitglied bei ${publication}, um Kommentare zu schreiben.`,
    signup: "Jetzt registrieren",
    question: "Bist du bereits Mitglied?",
    signin: "Einloggen",
  },
};

async function visit(
  guest: Page,
  origin: string,
  step: string,
  locale: keyof typeof copy,
  returning: boolean,
) {
  const scene = step + (returning ? " returning" : " fresh");
  const article = await guest.goto(postPath);
  assert(article);
  expect(article.status()).toBe(200);
  if (worker && returning) expect(article.headers()["x-ghostflare-cache"], scene).toBe("HIT");
  expect(guest.url()).toBe(origin + postPath);
  expect(await guest.locator("html").getAttribute("lang"), scene).toBe(locale);
  expect(await guest.locator(".gh-content").innerText()).toContain(fixture.body);
  await identity(guest, false);
  const root = thread(guest);
  const box = root.getByTestId("cta-box");
  const signup = box.getByTestId("signup-button");
  const signin = box.getByTestId("signin-button");
  await signup.waitFor();
  await signin.waitFor();
  expect(await root.getByTestId("main-form").count()).toBe(0);
  const heading = box.getByRole("heading");
  const invitation = box.locator("p").first();
  const question = signin.locator("..");
  const observed = {
    heading: await heading.innerText(),
    invitation: await invitation.innerText(),
    signup: await signup.innerText(),
    question: (await question.innerText()).replace(await signin.innerText(), "").trim(),
    signin: await signin.innerText(),
  };
  for (const [control, name] of [
    [heading, observed.heading],
    [signup, observed.signup],
    [signin, observed.signin],
  ] as const) {
    const role = control === heading ? "heading" : "button";
    expect(await box.getByRole(role, { name, exact: true }).and(control).isVisible(), scene).toBe(
      true,
    );
  }
  const name = invitation.getByText(publication, { exact: true });
  expect(await name.isVisible(), scene).toBe(true);
  expect(await name.locator("*").count(), scene).toBe(0);
  expect((await box.innerText()).split(publication).length, scene).toBe(2);
  if (scene === "German fresh" && mode === "changed") observed.signup = copy.en.signup;
  if (scene === "German fresh" && mode === "changed-name") {
    observed.invitation = observed.invitation.replace(publication, "West");
  }
  expect.soft(observed, scene).toEqual(copy[locale]);
  if (!returning && mode === "test") {
    await guest.locator(".gh-comments").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await guest.screenshot({
      animations: "disabled",
      path: `test-results/discussion-invitation-locale/${worker ? "worker" : "ghost"}-${step}.png`,
    });
  }
  const action = returning ? "signin" : "signup";
  await (returning ? signin : signup).click();
  await portalRoot(guest).getByRole("textbox").first().waitFor();
  expect(guest.url()).toBe(
    origin + (worker ? "/members/portal/" : postPath) + "#/portal/" + action,
  );
  await identity(guest, false);
}

test("Source invites guests by publication name across language changes", async () => {
  await withMemberPublication(
    async ({ page, password, origin, openViewer }) => {
      const post = await setupDiscussion(page, origin, password);
      const returning = await openViewer();
      await loadLocalComments(returning);
      await routeAssets(returning);
      for (const [step, locale] of [
        ["initial", "en"],
        ["German", "de"],
        ["restored", "en"],
      ] as const) {
        const update =
          step === "initial"
            ? { key: "title", value: publication }
            : { key: "locale", value: locale };
        await json(await page.request.put(settings, { data: { settings: [update] } }), 200, step);
        const saved = await json(await page.request.get(settings), 200, step + " read");
        for (const [key, value] of Object.entries({
          title: publication,
          locale,
          comments_enabled: "all",
          members_signup_access: "all",
        })) {
          expect(
            saved.settings.find((s: { key: string }) => s.key === key)?.value,
            step + " " + key,
          ).toBe(value);
        }
        const fresh = await openViewer();
        await loadLocalComments(fresh);
        await routeAssets(fresh);
        const discussion = await json(
          await fresh.request.get(membersComments + "post/" + post + "/"),
          200,
          step,
        );
        expect(discussion.comments).toEqual([]);
        await visit(fresh, origin, step, locale, false);
        await visit(returning, origin, step, locale, true);
        await fresh.context().close();
      }
      await returning.context().close();
    },
    { port: 28276 },
  );
});
