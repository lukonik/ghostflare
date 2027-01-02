import { randomUUID } from "node:crypto";
import type { APIResponse, Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, worker, withMemberPublication } from "../member-helpers";

const mode = import.meta.env.MODE;
const directory = "/ghost/#/settings/staff";
const users = admin + "users/";
const email = "harbor-admin@example.test";
const name = "Harbor Administrator";

async function user(response: APIResponse | Response, role: string) {
  expect(response.status(), role + " response").toBe(200);
  const records = await response.json();
  expect(records.users).toHaveLength(1);
  const [record] = records.users;
  expect(record.roles).toEqual([expect.objectContaining({ name: role })]);
  return {
    id: record.id as string,
    name: record.name,
    email: record.email,
    status: record.status,
    roleId: record.roles[0].id,
    slug: record.slug,
    bio: record.bio,
    website: record.website,
    location: record.location,
    comments: record.comment_notifications,
    other: Object.fromEntries(
      Object.entries(record).filter(
        ([key]) => key.includes("notification") && key !== "comment_notifications",
      ),
    ),
  };
}

async function accept(owner: Page, viewer: Page, mailUrl: string, origin: string) {
  const response = await owner.request.get(admin + "roles/?permissions=assign");
  expect(response.status()).toBe(200);
  const role = (await response.json()).roles.find(
    (role: { name: string }) => role.name === "Administrator",
  );
  assert(role, "Assignable Administrator");
  const invite = await owner.request.post(admin + "invites/", {
    data: { invites: [{ email, role_id: role.id }] },
  });
  expect(invite.status()).toBe(201);
  expect((await invite.json()).invites[0]).toMatchObject({
    email,
    role_id: role.id,
    status: "sent",
  });
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const invites = messages.filter((item) => item.to === email && item.invitationLink);
  expect(invites.length, "One local staff invitation").toBe(1);
  const link = invites[0].invitationLink;
  assert(
    link &&
      new URL(link).origin === origin &&
      /^\/ghost\/signup\/[\w%-]+\/$/.test(new URL(link).pathname),
    "Missing local Administrator invitation",
  );
  const token = decodeURIComponent(new URL(link).pathname.split("/")[3]);
  const password = randomUUID();
  const accepted = await viewer.request.post(admin + "authentication/invitation/", {
    data: { invitation: [{ token, name, email, password }] },
  });
  expect(accepted.status()).toBe(200);
  expect(
    (
      await viewer.request.post(admin + "session/", { data: { username: email, password } })
    ).status(),
  ).toBe(201);
  const administrator = await user(
    await viewer.request.get(users + "me/?include=roles"),
    "Administrator",
  );
  expect(administrator).toMatchObject({ name, email, status: "active", roleId: role.id });
  assert(administrator.id, "Accepted Administrator ID");
  return administrator;
}

test("Owner discards, saves and restores Comments notices for one Administrator", async () => {
  await withMemberPublication(
    async ({ page, openViewer, mailUrl, password, origin, owner }) => {
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const current = await user(await staff.get(users + "me/?include=roles"), "Owner");
      expect(current).toMatchObject({ id: owner.id, email: fixture.email, status: "active" });
      const viewer = await openViewer();
      const editor = await accept(page, viewer, mailUrl, origin);
      expect(editor.id).not.toBe(current.id);
      const path = users + editor.id + "/";
      const row = page.getByTestId("user-list-item").filter({ hasText: name });
      const modal = page.getByTestId("user-detail-modal");
      const notifications = modal.getByRole("tab", { name: "Email Notifications", exact: true });
      const comments = modal.getByRole("switch", { name: "Comments", exact: true });
      const close = modal.getByRole("button", { name: "Close", exact: true });
      const writes: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (
          url.origin === origin &&
          url.pathname.startsWith(users) &&
          !["HEAD", "OPTIONS", "GET"].includes(request.method())
        )
          writes.push(request.method() + " " + url.pathname);
      });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      await page.setViewportSize({ width: 1280, height: 800 });
      async function capture(view: string) {
        if (mode !== "test") return;
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path: `test-results/staff-comment-preference/${worker ? "worker" : "ghost"}-${view}.png`,
          animations: "disabled",
          mask: [
            modal.getByTestId("staff-access-token"),
            modal.getByLabel("Email", { exact: true }),
          ],
        });
      }
      async function read(enabled: boolean) {
        const observed = await user(await staff.get(path + "?include=roles"), "Administrator");
        const expected = { ...editor, comments: enabled };
        const copy = { ...observed };
        if (mode === "changed-save" && !enabled) copy.comments = true;
        expect(copy, "Owner reads saved Comments setting").toEqual(expected);
        expect(
          await user(await viewer.request.get(users + "me/?include=roles"), "Administrator"),
        ).toEqual(expected);
        expect(await user(await staff.get(users + "me/?include=roles"), "Owner")).toEqual(current);
      }
      async function open(enabled: boolean, stage: string) {
        await page.getByRole("tab", { name: /^Administrators/ }).click();
        if (worker) await row.getByRole("link", { name, exact: false }).first().click();
        else await row.click();
        await modal.getByLabel("Full name").waitFor();
        expect(await modal.getByLabel("Full name").inputValue()).toBe(name);
        expect(await modal.getByLabel("Slug").inputValue()).toBe(editor.slug);
        await modal.getByRole("tab", { name: "Social Links", exact: true }).click();
        await modal.getByTestId("website-input").waitFor();
        await modal.getByRole("tab", { name: "Profile", exact: true }).click();
        await modal.getByLabel("Full name").waitFor();
        await capture(stage + "-profile");
        const available = await notifications.count();
        const count = mode === "changed" ? Number(!available) : available;
        expect(count, "Email Notifications tab").toBe(1);
        await notifications.click();
        await comments.waitFor();
        expect(await comments.isChecked(), "Comments preference").toBe(enabled);
        await capture(stage + "-notifications");
      }
      await page.goto(directory);
      await page.reload();
      await open(true, "initial");
      expect(current.comments).toBe(true);
      expect(editor.comments).toBe(true);
      await read(true);
      await comments.focus();
      await page.keyboard.press("Space");
      expect(await comments.isChecked()).toBe(false);
      expect(await comments.evaluate((node) => document.activeElement === node)).toBe(true);
      await modal.getByRole("tab", { name: "Social Links", exact: true }).click();
      await modal.getByTestId("website-input").waitFor();
      await notifications.click();
      expect(await comments.isChecked(), "Unsaved change retained across tabs").toBe(false);
      if (worker) {
        // The Worker uses the profile's native discard confirmation.
        const cancel = page.waitForEvent("dialog").then((dialog) => dialog.dismiss());
        await Promise.all([cancel, close.click()]);
        await expect
          .poll(() => new URL(page.url()).hash.endsWith("/email-notifications"))
          .toBe(true);
        expect(await comments.isChecked()).toBe(false);
        const confirm = page.waitForEvent("dialog").then((dialog) => dialog.accept());
        await Promise.all([confirm, close.click()]);
      } else {
        await close.click();
        await page.getByRole("button", { name: "Leave", exact: true }).click();
      }
      await modal.waitFor({ state: "hidden" });
      await open(true, "discarded");
      await read(true);
      expect(writes).toEqual([]);
      for (const enabled of [false, true]) {
        await comments.click();
        expect(await comments.isChecked()).toBe(enabled);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).origin === origin &&
              new URL(r.url()).pathname === path &&
              r.request().method() === "PUT",
          ),
          modal.getByRole("button", { name: "Save", exact: true }).click(),
        ]);
        expect(new URL(response.url()).searchParams.get("include")).toBe("roles");
        const body = response.request().postDataJSON();
        expect(body.users).toHaveLength(1);
        expect(body.users[0].comment_notifications).toBe(enabled);
        expect(body.users[0].id).toBe(editor.id);
        if (worker)
          expect(Object.keys(body.users[0]).sort()).toEqual(["comment_notifications", "id"]);
        expect(writes).toEqual(Array(enabled ? 2 : 1).fill("PUT " + path));
        const saved = await user(response, "Administrator");
        expect(saved).toEqual({ ...editor, comments: enabled });
        await read(enabled);
        await page.reload();
        await comments.waitFor();
        expect(await notifications.getAttribute("aria-selected")).toBe("true");
        expect(await comments.isChecked(), "Reloaded Comments setting").toBe(enabled);
        await capture(enabled ? "restored" : "saved");
        await read(enabled);
      }
      expect(writes).toEqual(["PUT " + path, "PUT " + path]);
      if (worker) {
        await viewer.goto(directory + "/" + current.slug + "/email-notifications");
        const ownerProfile = viewer.getByTestId("user-detail-modal");
        const locked = ownerProfile.getByRole("switch", { name: "Comments", exact: true });
        await locked.waitFor();
        expect(await locked.isDisabled(), "Administrator cannot edit the Owner").toBe(true);
        expect(await ownerProfile.getByRole("button", { name: "Save", exact: true }).count()).toBe(
          0,
        );
        await read(true);
      }
    },
    { port: 28286 },
  );
});
