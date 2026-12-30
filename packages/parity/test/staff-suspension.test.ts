import { randomUUID } from "node:crypto";
import type { APIResponse, Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import {
  admin,
  requestLink,
  followLink,
  identity,
  worker,
  withMemberPublication,
} from "../member-helpers";

const mode = import.meta.env.MODE;
// Worker has no action and rejects an independent status-only update. --mode strict
// requires Ghost's controls, writes and persisted status on both publications.
const gap = worker && mode !== "strict";
const directory = "/ghost/#/settings/staff";
const users = admin + "users/";
const email = "harbor-author@example.test";
const name = "Harbor Author";
type Status = "active" | "inactive";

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
  };
}

async function accept(owner: Page, author: Page, mailUrl: string, origin: string) {
  const response = await owner.request.get(admin + "roles/?permissions=assign");
  expect(response.status()).toBe(200);
  const role = (await response.json()).roles.find(
    (role: { name: string }) => role.name === "Author",
  );
  assert(role, "Assignable Author");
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
  assert(link && new URL(link).origin === origin, "Missing local Author invitation");
  const token = decodeURIComponent(new URL(link).pathname.split("/")[3]);
  const password = randomUUID();
  const accepted = await author.request.post(admin + "authentication/invitation/", {
    data: { invitation: [{ token, name, email, password }] },
  });
  expect(accepted.status()).toBe(200);
  expect(
    (
      await author.request.post(admin + "session/", { data: { username: email, password } })
    ).status(),
  ).toBe(201);
  const writer = await user(await author.request.get(users + "me/?include=roles"), "Author");
  expect(writer).toMatchObject({ name, email, status: "active", roleId: role.id });
  assert(writer.id, "Accepted Author ID");
  return writer;
}

test("Owner suspends and restores a staff Author independently of a same-email member", async () => {
  await withMemberPublication(
    async ({ page, openViewer, mailUrl, password, origin, owner }) => {
      const reader = await openViewer();
      await reader.goto("/");
      await requestLink(reader, "signup", email);
      await followLink(reader, mailUrl, "signup", 1, email);
      const account = await identity(reader, true, email);
      assert(typeof account === "string" && account.length > 0, "Signed-in free member");
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const current = await user(await staff.get(users + "me/?include=roles"), "Owner");
      expect(current.id).toBe(owner.id);
      const writer = await accept(page, await openViewer(), mailUrl, origin);
      expect(writer.id).not.toBe(current.id);
      const path = users + writer.id + "/";
      const endpoint = path + "?include=roles";
      async function read(status: Status) {
        const observed = await user(await staff.get(endpoint), "Author");
        expect(observed).toEqual({ ...writer, status });
        expect(await identity(reader, true, email)).toBe(account);
        return observed;
      }

      const writes: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (
          url.pathname.startsWith(users) &&
          !["HEAD", "GET", "OPTIONS"].includes(request.method())
        )
          writes.push(request.method() + " " + url.pathname);
      });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      await page.setViewportSize({ width: 1280, height: 720 });
      const modal = page.getByTestId("user-detail-modal");
      const actions = modal.getByRole("button", { name: "Actions", exact: true });
      const row = page.getByTestId("user-list-item").filter({ hasText: name });
      const suspended = name + " (Suspended)";
      async function capture(view: string) {
        if (mode !== "test") return;
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path: `test-results/staff-suspension/${worker ? "worker" : "ghost"}-${view}.png`,
          animations: "disabled",
        });
      }
      async function open(status: Status, stage: string) {
        await page.goto(directory);
        await page.reload();
        await page.getByRole("tab", { name: /^Authors\b/ }).click();
        await row.waitFor();
        expect((await row.innerText()).includes(suspended), stage + " list marker").toBe(
          status === "inactive",
        );
        await capture(stage + "-list");
        await row.click();
        const role = modal.getByTestId("role-select");
        await expect.poll(() => role.isEnabled()).toBe(true);
        expect(await role.innerText()).toContain("Author");
        await page.waitForLoadState("networkidle");
        expect(await modal.getByText(suspended, { exact: true }).isVisible()).toBe(
          status === "inactive",
        );
        await capture(stage + "-profile");
      }
      async function prompt(label: string) {
        await actions.click();
        await page.getByRole("menuitem", { name: label + " user", exact: true }).click();
        await page
          .getByText("Are you sure you want to suspend this user?", { exact: true })
          .waitFor();
      }
      async function confirm(status: Status) {
        const label = status === "inactive" ? "Suspend" : "Un-suspend";
        await prompt(label);
        const [result] = await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === path && response.request().method() === "PUT",
          ),
          page.getByRole("button", { name: label, exact: true }).click(),
        ]);
        const request = result.request();
        expect(new URL(result.url()).searchParams.get("include")).toBe("roles");
        const { users: sent } = request.postDataJSON();
        expect(sent).toHaveLength(1);
        expect({ id: sent[0].id, email: sent[0].email, status: sent[0].status }).toEqual({
          id: writer.id,
          email,
          status,
        });
        expect(await user(result, "Author")).toEqual({ ...writer, status });
        const display = status === "inactive" ? suspended : name;
        await modal.getByText(display, { exact: true }).waitFor();
        expect(await modal.getByText(suspended, { exact: true }).isVisible()).toBe(
          status === "inactive",
        );
        await read(status);
        await open(status, label);
      }

      await read("active");
      await open("active", "initial");
      const available = await actions.isVisible();
      expect.soft(mode === "changed" ? !available : available, "Owner Actions").toBe(!gap);
      expect(writes).toEqual([]);
      if (available) {
        await prompt("Suspend");
        await capture("cancel");
        await page.getByRole("button", { name: "Cancel", exact: true }).click();
        await actions.waitFor();
        await read("active");
        expect(writes).toEqual([]);
        await confirm("inactive");
        expect(writes).toEqual(["PUT " + path]);
        await confirm("active");
        expect(writes).toEqual(["PUT " + path, "PUT " + path]);
      } else {
        expect(await page.getByText(/^(Un-)?suspend user$/i).count()).toBe(0);
        await open("active", "unchanged");
        expect(writes).toEqual([]);
      }

      // Independent API diagnostic: always start from a freshly confirmed active Author.
      await read("active");
      async function update(status: Status) {
        const result = await staff.put(endpoint, {
          data: { users: [{ status }] },
          maxRedirects: 0,
        });
        expect.soft(result.status(), status + " status-only PUT").toBe(gap ? 422 : 200);
        if (result.status() === 422) {
          expect((await result.json()).errors[0]).toMatchObject({
            type: "ValidationError",
            context: "Staff status changes are not supported.",
          });
        } else expect(await user(result, "Author")).toEqual({ ...writer, status });
        return result.status() === 200;
      }
      const accepted = await update("inactive");
      const persisted = await read(accepted ? "inactive" : "active");
      const observed =
        mode === "changed-status"
          ? { ...persisted, status: accepted ? "active" : "inactive" }
          : persisted;
      expect.soft(observed.status, "Independent status readback").toBe(gap ? "active" : "inactive");
      if (accepted && persisted.status === "inactive") {
        expect(await update("active")).toBe(true);
        await read("active");
      }
      expect(writes.length).toBe(available ? 2 : 0);
    },
    { port: 28469 },
  );
});
