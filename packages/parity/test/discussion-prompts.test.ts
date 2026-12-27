import type { Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import {
  json,
  loadLocalComments,
  membersComments,
  opener,
  postPath,
  readerEmail,
  readerName,
  setMode,
  setupDiscussion,
  signInReader,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, identity, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { portalRoot, routeAssets } from "../portal-fixture";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : "ghost";
type Mode = "all" | "paid";
type Action = "signup" | "signin" | "upgrade";

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.screenshot({
    animations: "disabled",
    path: `test-results/discussion-prompts/${target}-${scene}.png`,
  });
}

async function layout(page: Page, box: Locator, saved: boolean, member: boolean, scene: string) {
  const phone = page.viewportSize()?.width === 390;
  const article = page.locator(".gh-content").getByText(fixture.body, { exact: true });
  const discussion = page.locator(".gh-comments");
  const more = page.getByRole("heading", { name: /^Read more$/i });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await discussion.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const end = await article.boundingBox();
  const widget = await discussion.boundingBox();
  const next = await more.boundingBox();
  const prompt = await box.boundingBox();
  const heading = await box.getByRole("heading").boundingBox();
  const explanation = await box.getByText(/^Become a (paid )?member of /).boundingBox();
  const primary = await box.getByTestId("signup-button").boundingBox();
  assert(end && widget && next && prompt && heading && explanation && primary);
  expect(widget.y - end.y - end.height, scene + " before discussion").toBeCloseTo(48);
  expect(next.y - widget.y - widget.height, scene + " after discussion").toBeCloseTo(120);
  expect(prompt.y - widget.y, scene + " prompt top").toBeCloseTo(phone ? 61 : 64);
  expect(prompt.height, scene + " prompt height").toBeCloseTo(
    (phone ? 247 : 254.25) - (member ? 22.5 : 0),
  );
  expect(heading.y - widget.y, scene + " heading top").toBeCloseTo(phone ? 85 : 104);
  expect(explanation.width, scene + " explanation width").toBeCloseTo(
    prompt.width - (phone ? 0 : 64),
  );
  expect(primary.y - widget.y, scene + " primary action top").toBeCloseTo(phone ? 206.5 : 200.75);
  expect(primary.height).toBe(43);
  expect(Math.abs(primary.x + primary.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(1);
  const style = await box.getByRole("heading").evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.fontSize, s.fontWeight, s.lineHeight];
  });
  expect(style).toEqual(["24px", saved ? "700" : "600", "36px"]);
  const publication = box.getByText(fixture.site, { exact: true });
  expect(
    await publication.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.fontSize, s.fontWeight, s.color];
    }),
  ).toEqual(["16.5px", "600", "rgb(82, 82, 82)"]);
  console.log(scene, { prompt: prompt.height, discussion: widget.height });
}

async function openPortal(page: Page, choice: Action, scene: string) {
  const box = thread(page).getByTestId("cta-box");
  const primary = box.getByTestId("signup-button");
  const selected = choice === "signin" ? box.getByTestId("signin-button") : primary;
  // Move off the primary button and back, including across the Ghost frame boundary.
  await primary.focus();
  await page.keyboard.press("Tab");
  if (choice !== "signin") await page.keyboard.press("Shift+Tab");
  expect(
    await selected.evaluate((el) => el === document.activeElement && el.matches(":focus-visible")),
    scene + " " + choice,
  ).toBe(true);
  await capture(page, scene + "-" + choice);
  await page.keyboard.press(choice === "signin" ? "Enter" : "Space");
  const portal = portalRoot(page);
  await portal.waitFor();
  const { hash, pathname } = new URL(page.url());
  expect(pathname).toBe(worker ? "/members/portal/" : postPath);
  const observed = changed && choice === "upgrade" ? "#/portal/signup" : hash;
  expect(observed, scene + " Portal destination").toBe(
    "#/portal/" + (choice === "upgrade" ? "account/plans" : choice),
  );
  if (choice === "upgrade") {
    await portal.getByText("Choose a plan", { exact: true }).waitFor();
    await portal.getByText("Sorry, no paid plans are available.", { exact: true }).waitFor();
    // The standalone Worker account page adds a support link to the no-plans view.
    expect(await portal.getByRole("link", { name: "Contact support" }).isVisible()).toBe(worker);
  } else {
    await portal.getByRole("textbox", { name: /^Email/ }).waitFor();
    expect(await portal.getByRole("textbox", { name: "Name", exact: true }).isVisible()).toBe(
      choice === "signup",
    );
    expect(
      await portal
        .getByRole("button", { name: choice === "signup" ? "Sign up" : "Continue", exact: true })
        .isVisible(),
    ).toBe(true);
  }
  await capture(page, scene + "-" + choice + "-portal");
  await page.goBack();
  await page.waitForURL(postPath);
  // Back removes Ghost's hash but leaves its overlay on the article.
  if (!worker) await portal.getByTestId("close-popup").click();
  await portal.waitFor({ state: "hidden" });
  await box.waitFor();
  expect(await page.locator(".gh-content").innerText()).toContain(fixture.body);
}

async function checkPrompt(page: Page, mode: Mode, saved: boolean, member: boolean) {
  const root = thread(page);
  const box = root.getByTestId("cta-box");
  const scene = [
    mode,
    member ? "free" : "guest",
    saved ? "one" : "empty",
    page.viewportSize()?.width,
  ].join("-");
  const actions: Action[] = member ? ["upgrade"] : ["signup", "signin"];
  for (const choice of actions) {
    // Start each action on the article. Ghost opens an overlay, the Worker a Portal page.
    await page.goto("about:blank");
    const response = await page.goto(postPath);
    assert(response);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain(fixture.body);
    await box.waitFor();
    await expect
      .poll(() => root.getByTestId("count").innerText())
      .toBe(saved ? "1 comment" : "0 comments");
    expect(await root.getByTestId("main-form").count()).toBe(0);
    expect(await root.getByText(opener, { exact: true }).isVisible()).toBe(saved);
    expect(await box.getByRole("heading").innerText()).toBe(
      saved ? "Join the discussion" : "Start the conversation",
    );
    const explanation =
      "Become a " +
      (mode === "paid" ? "paid " : "") +
      "member of " +
      fixture.site +
      " to start commenting.";
    expect(await box.getByText(explanation, { exact: true }).isVisible(), scene).toBe(true);
    expect(await box.getByRole("button").allTextContents()).toEqual(
      member ? ["Upgrade now"] : ["Sign up now", "Sign in"],
    );
    expect(await box.getByText(/Already a member\?/).isVisible()).toBe(!member);
    if (choice !== "signin") await layout(page, box, saved, member, scene);
    await openPortal(page, choice, scene);
    await expect.poll(() => root.getByText(opener, { exact: true }).isVisible()).toBe(saved);
  }
}

// clients/comments-ui/test/e2e/cta.test.ts, with a saved policy and the local Portal.
test(
  "Source invites guests and free readers to join a public discussion",
  { timeout: 150_000 },
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, origin, openViewer, mailUrl }) => {
        const postId = await setupDiscussion(staff, origin, password);
        await json(
          await staff.request.post(admin + "posts/", {
            params: { source: "html" },
            data: {
              posts: [
                {
                  title: "Crossing times",
                  status: "published",
                  html: "<p>The return service starts at noon.</p>",
                },
              ],
            },
          }),
          201,
          "Publish a related article",
        );
        const guest = await openViewer();
        const reader = await openViewer();
        await signInReader(reader, staff, mailUrl, readerEmail, readerName, 1);
        for (const page of [guest, reader]) {
          await loadLocalComments(page);
          await routeAssets(page);
        }
        const html = "<p>" + opener + "</p>";
        const data = { comments: [{ post_id: postId, html }] };
        let savedId: string | undefined;
        for (const saved of [false, true]) {
          for (const mode of ["all", "paid"] as const) {
            await setMode(staff, mode);
            if (saved && mode === "all") {
              const created = await json(
                await reader.request.post(membersComments, { data }),
                201,
                "Start the public discussion",
              );
              savedId = created.comments[0].id;
              assert(savedId);
            }
            for (const viewport of viewports) {
              for (const page of mode === "all" ? [guest] : [guest, reader]) {
                await page.setViewportSize(viewport);
                await checkPrompt(page, mode, saved, page === reader);
              }
            }
            expect((await guest.request.post(membersComments, { data })).status()).toBe(401);
            if (mode === "paid")
              expect((await reader.request.post(membersComments, { data })).status()).toBe(403);
            const fresh = await json(
              await guest.request.get(membersComments + "post/" + postId + "/"),
              200,
              "Read the public discussion",
            );
            expect(fresh.comments).toEqual(
              saved ? [expect.objectContaining({ id: savedId, html })] : [],
            );
            await identity(guest, false);
            await identity(reader, true, readerEmail);
          }
        }
      },
      { port: 2804 },
    );
  },
);
