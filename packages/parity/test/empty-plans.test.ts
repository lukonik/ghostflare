import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
import {
  checkMode,
  json,
  loadLocalComments,
  postPath,
  readerEmail,
  setMode,
  settings,
  setupDiscussion,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { portalRoot, routeAssets } from "../portal-fixture";

const changed = import.meta.env.MODE === "changed";
const custom = "harbor+help@example.test";
const hash = "#/portal/account/plans";
const message = "Sorry, no paid plans are available.";

function focused(control: Locator) {
  return control.evaluate(
    (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus-visible"),
  );
}

async function checkActions(page: Page, scene: string) {
  const portal = portalRoot(page);
  const notice = portal.getByTestId("no-plans-available-notification-text");
  await notice.waitFor();
  const observed = await notice.innerText();
  expect.soft(changed ? "Select a plan" : observed, "Message / " + scene).toBe(message);
  const links = await portal
    .locator("a[href]")
    .evaluateAll((items) => items.map((el) => [el.textContent?.trim(), el.getAttribute("href")]));
  if (changed) links.push(["Contact support", "mailto:other@example.test"]);
  expect.soft(links, "Links / " + scene).toEqual([["Powered by Ghost", "https://ghost.org"]]);
  expect(await portal.getByRole("button").count()).toBe(2);
  expect(await portal.locator("input,select,textarea").count()).toBe(0);
  const back = portal.getByRole("button", { name: "Back", exact: true });
  const close = portal.getByRole("button", { name: "Close popup", exact: true });
  const credit = portal.getByRole("link", { name: "Powered by Ghost" });
  expect(await credit.getAttribute("target")).toBe("_blank");
  expect((await credit.getAttribute("rel"))?.split(/\s+/).sort()).toEqual([
    "noopener",
    "noreferrer",
  ]);
  const inside = await portal.evaluate(
    (el) => document.hasFocus() && el.contains(document.activeElement),
  );
  expect(inside, "Initial Portal focus / " + scene).toBe(
    worker || page.viewportSize()!.width === 1280,
  );
  // At phone width Ghost initially leaves focus on Source. Stop at the first
  // Portal action. Do not skip any intervening links or press Enter on them.
  for (let tabs = 0; tabs < 24; tabs++) {
    await page.keyboard.press("Tab");
    if (
      await portal.evaluate(
        (el) =>
          document.hasFocus() &&
          el.contains(document.activeElement) &&
          document.activeElement?.matches("a,button,input,select,textarea"),
      )
    )
      break;
  }
  expect(await focused(back), "First action / " + scene).toBe(true);
  await page.keyboard.press("Tab");
  expect(await focused(close), "Close / " + scene).toBe(true);
  await page.keyboard.press("Tab");
  expect(await focused(credit), "Credit / " + scene).toBe(true);
  await page.keyboard.press("Shift+Tab");
  const returned = await focused(close);
  expect.soft(changed ? !returned : returned, "Return focus / " + scene).toBe(true);
  if (!changed) {
    await portal.evaluate((el) => el.ownerDocument.fonts.ready.then(() => true));
    await page.screenshot({
      path: "test-results/empty-plans/" + (worker ? "worker-" : "ghost-") + scene + ".png",
      animations: "disabled",
    });
  }
}

test("A free subscriber can dismiss empty plans from a direct link or Upgrade now", async () => {
  await withMemberPublication(
    async ({ page: owner, password, origin, openViewer, mailUrl }) => {
      await setupDiscussion(owner, origin, password);
      await identity(owner, false);
      await setMode(owner, "paid");
      const reader = await openViewer();
      await reader.goto("/");
      await requestLink(reader, "signup", readerEmail);
      await followLink(reader, mailUrl, "signup", 1, readerEmail);
      const uuid = await identity(reader, true, readerEmail);
      const read = async () =>
        json(await reader.request.get("/members/api/member/"), 200, "Read subscriber");
      const initial = await read();
      expect(initial.newsletters).toMatchObject([{ name: fixture.site }]);
      const expected = {
        uuid,
        email: readerEmail,
        status: "free",
        newsletters: [{ id: initial.newsletters[0].id, name: fixture.site }],
      };
      const checkSubscriber = async () => {
        expect(await read()).toMatchObject({ ...expected, paid: false, subscriptions: [] });
        const list = await owner.request.get(admin + "members/", {
          params: { filter: `email:'${readerEmail}'` },
        });
        expect((await json(list, 200, "Verify in Admin")).members).toMatchObject([expected]);
      };
      await checkSubscriber();
      await loadLocalComments(reader, process.env.PARITY_COMMENTS_BUNDLE);
      await routeAssets(reader);
      const portal = portalRoot(reader);
      const upgradeButton = thread(reader).getByRole("button", {
        name: "Upgrade now",
        exact: true,
      });
      async function openPlans(upgrade: boolean, activation: "keyboard" | "click") {
        await reader.goto("about:blank");
        await reader.bringToFront();
        if (upgrade) {
          await reader.goto(postPath);
          if (activation === "keyboard") await upgradeButton.press("Space");
          else await upgradeButton.click();
        } else {
          await reader.goto("/" + hash);
        }
        await portal.getByRole("heading", { name: "Choose a plan", exact: true }).waitFor();
        expect(new URL(reader.url()).hash).toBe(hash);
      }
      for (const value of ["noreply", custom]) {
        const address = value === custom ? custom : "noreply@" + new URL(origin).hostname;
        if (value === custom) {
          const saved = await owner.request.put(settings, {
            data: { settings: [{ key: "members_support_address", value }] },
          });
          expect(saved.status()).toBe(200);
        }
        const saved = await json(await owner.request.get(settings), 200, "Read support settings");
        expect(saved.settings).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ key: "members_support_address", value }),
            expect.objectContaining({ key: "support_email_address", value: address }),
          ]),
        );
        for (const viewport of viewports) {
          await reader.setViewportSize(viewport);
          for (const upgrade of [false, true]) {
            const source = upgrade ? postPath : "/";
            const scene = [
              upgrade ? "upgrade" : "direct",
              value === custom ? "custom" : "default",
              viewport.width,
            ].join("-");
            await openPlans(upgrade, "keyboard");
            await checkActions(reader, scene);
            const close = portal.getByRole("button", { name: "Close popup", exact: true });
            expect(await focused(close)).toBe(true);
            await reader.keyboard.press(upgrade && viewport.width === 1280 ? "Escape" : "Enter");
            await portal.waitFor({ state: "hidden" });
            await reader.waitForURL(origin + source);
            if (upgrade) {
              await upgradeButton.waitFor();
              expect(await reader.locator(".gh-content").innerText()).toContain(fixture.body);
            }
            await checkSubscriber();
            // Check the Back action separately from closing the plans screen.
            await openPlans(upgrade, "click");
            await portal.getByText(message, { exact: true }).waitFor();
            await portal.getByRole("button", { name: "Back", exact: true }).press("Enter");
            await portal.getByText("Your account", { exact: true }).waitFor();
            // Portal changes screens without rewriting its original plans fragment.
            expect(new URL(reader.url()).hash).toBe(worker ? "#/portal/account" : hash);
            const support = portal.getByRole("link", { name: "Contact support", exact: true });
            expect(await support.getAttribute("href")).toBe("mailto:" + address);
            await portal.getByRole("button", { name: /^Close/ }).click();
            await portal.waitFor({ state: "hidden" });
            await reader.waitForURL(origin + source);
            await checkSubscriber();
          }
        }
      }
      // Follow each site's own permalink. Ghost transliterates this slug,
      // while the Worker serves it as a percent-encoded path segment.
      const other = await owner.request.post(admin + "posts/", {
        params: { source: "html" },
        data: {
          posts: [
            { title: "Eastern crossing", slug: "東京", status: "published", html: fixture.html },
          ],
        },
      });
      const [post] = (await json(other, 201, "Publish a second public discussion")).posts;
      expect(post.slug).toBe(worker ? "東京" : "dong-jing");
      const article = "/" + encodeURIComponent(post.slug) + "/";
      await reader.goto(article);
      await upgradeButton.click();
      await portal.getByText(message, { exact: true }).waitFor();
      await portal.getByRole("button", { name: "Close popup", exact: true }).click();
      await portal.waitFor({ state: "hidden" });
      await reader.waitForURL(origin + article);
      await upgradeButton.waitFor();
      await checkSubscriber();
      await checkMode(await owner.request.get(settings), "paid");
      await identity(reader, true, readerEmail);
      const mailbox = await fetch(mailUrl);
      expect(mailbox.status).toBe(200);
      const messages: { to: string }[] = await mailbox.json();
      expect(messages.filter(({ to }) => to === readerEmail)).toHaveLength(1);
      expect(messages.some(({ to }) => to === custom)).toBe(false);
    },
    { port: 2977 },
  );
});
