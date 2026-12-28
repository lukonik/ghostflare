import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import { json, readerEmail, settings, staffLogin } from "./comment-fixture";
import { fixture } from "./fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "./member-helpers";
import { viewports } from "./newsletter-editor-helpers";
import { portalRoot, routeAssets } from "./portal-fixture";

const custom = "harbor+help@example.test";
const digest = "Sunday digest";

type SupportVisit = {
  reader: Page;
  portal: Locator;
  address: string;
  scene: string;
};

export async function openHelp(portal: Locator) {
  await portal.getByText("Manage", { exact: true }).click();
  for (const label of [fixture.site, digest]) {
    const choice = portal.locator("[aria-pressed]").filter({ hasText: label });
    expect(await choice.getAttribute("aria-pressed")).toBe(String(label === fixture.site));
  }
  await portal.getByRole("button", { name: /Get help/ }).click();
  await portal.getByText("Get in touch for help", { exact: true }).waitFor();
  await portal.getByText(readerEmail, { exact: true }).waitFor();
}

export async function withSupportVisits(
  port: number,
  visit: (options: SupportVisit) => Promise<void>,
  prepare?: (owner: Page, reader: Page) => Promise<void>,
) {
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
        name: initial.name,
        email: readerEmail,
        status: "free",
        newsletters: [{ id: initial.newsletters[0].id, name: fixture.site }],
      };
      async function checkSubscriber() {
        expect(await read()).toMatchObject({ ...expected, paid: false, subscriptions: [] });
        const list = await owner.request.get(admin + "members/", {
          params: { filter: `email:'${readerEmail}'` },
        });
        expect((await json(list, 200, "Verify in Admin")).members).toMatchObject([expected]);
      }
      await checkSubscriber();
      await routeAssets(reader);
      await prepare?.(owner, reader);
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
          await visit({ reader, portal, address, scene });
          await checkSubscriber();
        }
      }
      const mailbox = await fetch(mailUrl);
      expect(mailbox.status).toBe(200);
      const messages: { to: string }[] = await mailbox.json();
      expect(messages.filter(({ to }) => to === readerEmail)).toHaveLength(1);
      expect(messages.some(({ to }) => to === custom)).toBe(false);
    },
    { port },
  );
}
