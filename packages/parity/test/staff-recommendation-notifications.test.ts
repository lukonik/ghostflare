import { randomUUID } from "node:crypto";
import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { worker, admin, withMemberPublication } from "../member-helpers";

const mode = import.meta.env.MODE;
// The Worker accepts the edit but always projects true. Strict mode keeps the Ghost assertion.
const ignoresDisable = worker && mode !== "strict";
const users = admin + "users/";
const email = "harbor-admin@example.test";
const name = "Harbor Administrator";
const me = users + "me/?include=roles";

async function user(response: APIResponse, role: string) {
  expect(response.status(), role + " response").toBe(200);
  expect(response.headers()["content-type"]).toContain("application/json");
  const records = await response.json();
  expect(Object.keys(records)).toEqual(["users"]);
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
    comments: record.comment_notifications as boolean,
    recommendations:
      "recommendation_notifications" in record
        ? (record.recommendation_notifications as boolean)
        : undefined,
    other: Object.fromEntries(
      Object.entries(record).filter(
        ([key]) =>
          key.includes("notification") &&
          key !== "comment_notifications" &&
          key !== "recommendation_notifications",
      ),
    ),
  };
}

async function accept(
  owner: Page,
  viewer: Page,
  mailUrl: string,
  origin: string,
  roleName: string,
  email: string,
  name: string,
) {
  const response = await owner.request.get(admin + "roles/?permissions=assign");
  expect(response.status()).toBe(200);
  const role = (await response.json()).roles.find(
    (role: { name: string }) => role.name === roleName,
  );
  assert(role, "Assignable staff role");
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
    "Missing local staff invitation",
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
  const person = await user(await viewer.request.get(me), roleName);
  expect(person).toMatchObject({ name, email, status: "active", roleId: role.id });
  assert(person.id, "Accepted staff ID");
  return { person, password };
}

test("Owner changes only the selected Administrator’s Recommendations preference beside disabled Comments", async () => {
  await withMemberPublication(
    async ({ page, openViewer, mailUrl, password, origin, owner }) => {
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const current = await user(await staff.get(me), "Owner");
      expect(current).toMatchObject({
        id: owner.id,
        email: fixture.email,
        status: "active",
        comments: true,
      });
      const viewer = await openViewer();
      const { person: target, password: targetPassword } = await accept(
        page,
        viewer,
        mailUrl,
        origin,
        "Administrator",
        email,
        name,
      );
      expect(target.comments).toBe(true);
      const initial = true;
      expect(target.recommendations, "Administrator default").toBe(initial);
      expect(current.recommendations).toBe(initial);
      const author = await openViewer();
      const { person: writer } = await accept(
        page,
        author,
        mailUrl,
        origin,
        "Author",
        "ink-author@example.test",
        "Ink Author",
      );
      expect(new Set([current.id, target.id, writer.id]).size).toBe(3);
      const guest = await openViewer();
      const path = users + target.id + "/?include=roles";
      expect(writer.comments).toBe(true);
      expect(writer.recommendations).toBe(initial);
      const expected = { ...target };

      const edit = (fields: Record<string, unknown>, client = staff) =>
        client.put(path, { data: { users: [{ id: target.id, ...fields }] }, maxRedirects: 0 });

      async function read(afterDisable = false) {
        const copy = { ...(await user(await staff.get(path), "Administrator")) };
        if (mode === "changed" && afterDisable) copy.recommendations = !copy.recommendations;
        expect(copy, "Owner reads saved Recommendations").toStrictEqual(expected);
        expect(await user(await viewer.request.get(me), "Administrator")).toStrictEqual(expected);
        expect(await user(await staff.get(me), "Owner")).toStrictEqual(current);
        expect(await user(await author.request.get(me), "Author")).toStrictEqual(writer);
      }

      async function save(fields: Record<string, boolean>) {
        const response = await edit(fields);
        expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
        expect(
          await user(response, "Administrator"),
          "Saved Recommendations response",
        ).toStrictEqual(expected);
        await read(fields.recommendation_notifications === false);
      }

      async function refused(client: Page, label: string) {
        const response = await edit(
          { recommendation_notifications: !expected.recommendations },
          client.request,
        );
        const result = { status: response.status() };
        if (mode === "changed-refused" && label === "Author") result.status = 200;
        expect(result.status, label + " edit refused").toBe(403);
        expect(response.headers()["content-type"]).toContain("application/json");
        expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
        const body = await response.json();
        expect(Object.keys(body)).toEqual(["errors"]);
        expect(body.errors).toHaveLength(1);
        expect(body.errors[0].type).toBe("NoPermissionError");
        await read();
      }

      await read();
      expected.comments = false;
      await save({ comment_notifications: false });

      expected.recommendations = ignoresDisable;
      await save({ recommendation_notifications: false });
      await refused(author, "Author");
      await refused(guest, "Guest");

      const fresh = await openViewer();
      const login = await fresh.request.post(admin + "session/", {
        data: { username: email, password: targetPassword },
      });
      expect(login.status()).toBe(403);
      expect((await login.json()).errors[0].code).toBe("2FA_NEW_DEVICE_DETECTED");
      const messages: { to: string; subject: string }[] = await (await fetch(mailUrl)).json();
      const sent = messages.filter(
        (m) => m.to === email && m.subject.includes("sign in verification code"),
      );
      expect(sent.length).toBe(1);
      const token = sent[0].subject.match(/^(\d{6}) is your Ghost sign in verification code$/)?.[1];
      assert(token, "Local verification code");
      expect(
        (await fresh.request.put(admin + "session/verify/", { data: { token } })).status(),
      ).toBe(200);
      expect(await user(await fresh.request.get(me), "Administrator")).toStrictEqual(expected);

      expected.recommendations = initial;
      await save({ recommendation_notifications: true });
      expect(await user(await fresh.request.get(me), "Administrator")).toStrictEqual(expected);
    },
    { port: 28490 },
  );
});
