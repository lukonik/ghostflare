import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
import { json, readerEmail, settings, staffLogin } from "../comment-fixture";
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
const digest = "Sunday digest";

async function checkLink(page: Page, link: Locator, address: string, scene: string) {
  await link.waitFor();
  const destination = await link.getAttribute("href");
  expect
    .soft(changed ? "mailto:other@example.test" : destination, "Destination / " + scene)
    .toBe("mailto:" + address);

  // Traverse the dialog or Portal iframe by keyboard. Never activate mailto links.
  const focused = () =>
    link.evaluate(
      (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus-visible"),
    );
  for (let tabs = 0; tabs < 16 && !(await focused()); tabs++) await page.keyboard.press("Tab");
  expect(await focused(), "Reach / " + scene).toBe(true);
  await page.keyboard.press("Shift+Tab");
  expect(await focused()).toBe(false);
  await page.keyboard.press("Tab");
  const returned = await focused();
  expect.soft(changed ? !returned : returned, "Return focus / " + scene).toBe(true);
  const { width, height } = page.viewportSize()!;
  await expect
    .poll(
      async () => {
        const box = await link.boundingBox();
        return (
          box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width &&
          box.y + box.height <= height
        );
      },
      { message: "Focused link fits / " + scene },
    )
    .toBe(true);
  if (!changed) {
    await link.evaluate((el) => el.ownerDocument.fonts.ready.then(() => true));
    await page.screenshot({
      path: "test-results/portal-support/" + (worker ? "worker-" : "ghost-") + scene + ".png",
      animations: "disabled",
    });
  }
}

test("Account and newsletter help use the saved recipient without changing the sender", async () => {
  await withMemberPublication(
    async ({ page: owner, password, mailUrl, openViewer, origin }) => {
      await staffLogin(owner, fixture.email, password);
      await identity(owner, false);
      const create = await owner.request.post(admin + "newsletters/", {
        data: { newsletters: [{ name: digest, subscribe_on_signup: false }] },
      });
      expect(create.status()).toBe(201);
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
      async function checkSubscriber() {
        expect(await read()).toMatchObject(expected);
        const list = await owner.request.get(admin + "members/", {
          params: { filter: `email:'${readerEmail}'` },
        });
        expect((await json(list, 200, "Verify in Admin")).members).toMatchObject([expected]);
      }
      await checkSubscriber();
      await routeAssets(reader);
      const portal = portalRoot(reader);
      for (const value of ["noreply", custom]) {
        const address = value === custom ? custom : "noreply@" + new URL(origin).hostname;
        if (value === custom) {
          const saved = await owner.request.put(settings, {
            data: { settings: [{ key: "members_support_address", value }] },
          });
          expect(saved.status()).toBe(200);
        }
        const saved = await json(await owner.request.get(settings), 200, "Read owner's settings");
        expect(saved.settings).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ key: "members_support_address", value }),
            expect.objectContaining({ key: "support_email_address", value: address }),
          ]),
        );
        if (worker) {
          const directory = await reader.request.get("/members/portal/newsletters/");
          expect(directory.headers()["cache-control"]).toContain("no-store");
          expect(await json(directory, 200, "Portal settings")).toMatchObject({
            support_email_address: address,
            default_email_address: "test@example.com",
          });
        }
        for (const viewport of viewports) {
          const scene = (value === custom ? "custom-" : "default-") + viewport.width;
          await reader.setViewportSize(viewport);
          // A hash-only navigation would retain the previous Portal's site settings.
          await reader.goto("about:blank");
          await reader.goto("/#/portal/account");
          await reader.bringToFront();
          await portal.getByText("Your account", { exact: true }).waitFor();
          await portal.getByText(readerEmail, { exact: true }).waitFor();
          await checkLink(
            reader,
            portal.getByRole("link", { name: "Contact support", exact: true }),
            address,
            "account-" + scene,
          );
          await portal.getByText("Manage", { exact: true }).click();
          for (const label of [fixture.site, digest]) {
            const choice = portal.locator("[aria-pressed]").filter({ hasText: label });
            expect(await choice.getAttribute("aria-pressed")).toBe(String(label === fixture.site));
          }
          await portal.getByRole("button", { name: /Get help/ }).click();
          await portal.getByText("Get in touch for help", { exact: true }).waitFor();
          await portal.getByText(readerEmail, { exact: true }).waitFor();
          for (const heading of ["Create a new contact", "Check with your mail provider"]) {
            const paragraph = portal
              .getByText(heading, { exact: true })
              .locator("xpath=following-sibling::*[1]");
            const sender = await paragraph.locator("strong").innerText();
            expect
              .soft(changed ? address : sender, heading + " / " + scene)
              .toBe("test@example.com");
          }
          const help = portal.locator('a[href^="mailto:"]');
          const text = await help.innerText();
          expect.soft(changed ? readerEmail : text, "Displayed address / " + scene).toBe(address);
          await checkLink(reader, help, address, "help-" + scene);
          await checkSubscriber();
        }
      }
      const mailbox = await fetch(mailUrl);
      expect(mailbox.status).toBe(200);
      const messages: { to: string }[] = await mailbox.json();
      expect(messages.filter(({ to }) => to === readerEmail)).toHaveLength(1);
      expect(messages.some(({ to }) => to === custom)).toBe(false);
    },
    { port: 2975 },
  );
});
