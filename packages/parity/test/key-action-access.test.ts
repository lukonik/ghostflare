import { createHmac, randomUUID } from "node:crypto";
import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const integrations = admin + "integrations/";
const invites = admin + "invites/";
const users = admin + "users/";
const me = users + "me/?include=roles";
const personalKey = users + "me/token/";
const writerEmail = "key-writer@example.test";

type ApiKey = {
  id: string;
  type: string;
  secret: string;
  user_id: string | null;
  integration_id: string | null;
};
type Integration = { id: string; name: string; api_keys: ApiKey[] };
type Role = { id: string; name: string };
type KeyAction = {
  id: string;
  resource_id: string;
  resource_type: string;
  event: string;
  actor_type: string;
  actor_id: string;
  actor?: { id: string };
};

async function checked(response: APIResponse | Response, status: number, label: string) {
  expect(typeof response.status === "number" ? response.status : response.status(), label).toBe(
    status,
  );
  try {
    return await response.json();
  } catch {
    throw new Error(label + " returned invalid JSON");
  }
}

function keySecret(key: ApiKey, kind: "admin" | "content") {
  const idMatches = /^[a-f0-9]{24}$/.test(key.id);
  const expectedSecret = kind === "content" ? /^[a-f0-9]{26}$/ : /^[a-f0-9]{64}$/;
  const secret = key.integration_id && kind === "admin" ? key.secret.split(":")[1] : key.secret;
  if (key.integration_id && kind === "admin") {
    assert(key.secret === `${key.id}:${secret}`, "Integration credential includes its key ID");
  }
  assert(idMatches && expectedSecret.test(secret), `Expected Ghost ${kind} key format`);
  return secret;
}

function credential(key: ApiKey, aud = "/admin/") {
  const now = Math.floor(Date.now() / 1000);
  const kid = key.id;
  const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encoded({ alg: "HS256", typ: "JWT", kid });
  const payload = encoded({ aud, iat: now, exp: now + 240 });
  const hex = keySecret(key, key.type === "content" ? "content" : "admin");
  const signature = createHmac("sha256", Buffer.from(hex, "hex"))
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `Ghost ${header}.${payload}.${signature}`;
}

async function tokenRequest(origin: string, path: string, authorization?: string) {
  const headers = new Headers();
  headers.set("Accept-Version", "v6.0");
  if (authorization) headers.set("Authorization", authorization);
  try {
    // This client has no session cookie jar or Origin header.
    return await fetch(origin + path, {
      headers,
      redirect: "manual",
      credentials: "omit",
    });
  } catch {
    throw new Error("Admin token request failed to reach the disposable publication");
  }
}

async function signIn(api: APIRequestContext, username: string, password: string) {
  let response: APIResponse;
  try {
    response = await api.post(admin + "session/", {
      maxRedirects: 0,
      data: { username, password },
    });
  } catch {
    throw new Error("Could not reach the staff session API");
  }
  expect(response.status(), "Create a staff session").toBe(201);
}

function findRole(roles: Role[], name: string) {
  const role = roles.find((candidate) => candidate.name === name);
  assert(role, `Missing ${name} role`);
  return role.id;
}

test("Access to one integration key refresh follows the current staff role", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, owner, password }) => {
      const manager = page.request;
      await signIn(manager, fixture.email, password);
      const name = "Timetable integration";
      const created = await manager.post(integrations, {
        maxRedirects: 0,
        data: { integrations: [{ name }] },
      });
      const newIntegration: Integration = (await checked(created, 201, "Create integration"))
        .integrations[0];
      const path = integrations + newIntegration.id + "/";
      expect(new URL(created.headers().location, origin).pathname).toBe(path);
      expect(newIntegration.name).toBe(name);
      expect(newIntegration.api_keys.map((key) => key.type).sort()).toEqual(["admin", "content"]);

      function integrationKey(integration: Integration, type: "admin" | "content") {
        const key = integration.api_keys.find((candidate) => candidate.type === type);
        assert(key, `Expected an integration ${type} key`);
        expect(key.integration_id === integration.id && key.user_id === null).toBe(true);
        keySecret(key, type);
        return key;
      }

      const key = integrationKey(newIntegration, "admin");
      const contentKey = integrationKey(newIntegration, "content");
      const refresh = path + `api_key/${key.id}/refresh/`;
      const actor = (await checked(await manager.get(me, { maxRedirects: 0 }), 200, "Acting staff"))
        .users[0];
      expect(actor.id === owner.id && actor.roles.some((role: Role) => role.name === "Owner")).toBe(
        true,
      );
      expect(
        (
          await manager.post(refresh, {
            data: { integrations: [{ id: newIntegration.id }] },
            maxRedirects: 0,
          })
        ).status(),
        "Refresh integration key",
      ).toBe(200);
      const saved: Integration = (
        await checked(
          await manager.get(path + "?include=api_keys", { maxRedirects: 0 }),
          200,
          "Read refreshed integration",
        )
      ).integrations[0];
      const rotated = integrationKey(saved, "admin");
      expect(
        rotated.id === key.id && rotated.secret !== key.secret,
        "Rotation preserves the key ID and replaces its secret",
      ).toBe(true);
      expect(
        integrationKey(saved, "content").id === contentKey.id &&
          integrationKey(saved, "content").secret === contentKey.secret,
        "Refresh preserves the other key",
      ).toBe(true);
      const query = new URLSearchParams({ filter: `resource_id:'${key.id}'`, include: "actor" });
      const actions = "actions/?" + query;
      const secrets = [
        keySecret(key, "admin"),
        keySecret(rotated, "admin"),
        contentKey.secret,
        password,
      ];
      // Compare the same refresh across reads without placing its ID in failure output.
      let refreshId: string | undefined;
      async function observe(response: APIResponse | Response) {
        const headers =
          response instanceof Response ? Object.fromEntries(response.headers) : response.headers();
        const text = await response.text();

        let body;
        try {
          body = JSON.parse(text);
        } catch {
          body = null;
        }
        const output = JSON.stringify(headers) + text + JSON.stringify(body);
        expect(
          secrets.some((secret) => output.includes(secret)),
          "Action credential disclosure",
        ).toBe(false);
        expect(
          /"(?:api_keys?|apiKey|secret|password|access_token|authorization)"\s*:/i.test(output),
          "No credential fields in action response",
        ).toBe(false);
        const rows: KeyAction[] | undefined = Array.isArray(body?.actions)
          ? body.actions
          : undefined;
        const events = rows?.filter((row) => row?.event === "refreshed");
        refreshId ??= events?.[0]?.id;
        const errors = body?.errors;
        return {
          status: response instanceof Response ? response.status : response.status(),
          privateCache: /(?:^|,)\s*private\s*(?:,|$)/i.test(headers["cache-control"] ?? ""),
          json: headers["content-type"]?.startsWith("application/json") ?? false,
          count: events?.length,
          scoped: rows?.every(
            (row) => row?.resource_type === "api_key" && row.resource_id === key.id,
          ),
          sameEvent: events?.every((row) => !!refreshId && row.id === refreshId),
          actor: events?.every(
            (row) =>
              row.actor_type === "user" && row.actor_id === owner.id && row.actor?.id === owner.id,
          ),
          errors: errors?.length,
          denied: errors?.[0]?.type === "NoPermissionError" && errors?.[0]?.code === null,
          anonymous: errors?.[0]?.message === "Authorization failed",
        };
      }
      async function session(client: APIRequestContext) {
        return observe(await client.get(admin + actions, { maxRedirects: 0 }));
      }
      const initial = await session(manager);
      // The invitation and both role assignments use disposable staff only.
      const writer = (await openViewer()).request;
      const { roles }: { roles: Role[] } = await checked(
        await manager.get(admin + "roles/", { maxRedirects: 0 }),
        200,
        "List roles",
      );
      await checked(
        await manager.post(invites, {
          maxRedirects: 0,
          data: { invites: [{ email: writerEmail, role_id: findRole(roles, "Author") }] },
        }),
        201,
        "Invite the writer",
      );
      const messages: { to: string; invitationLink?: string }[] = await (
        await fetch(mailUrl, { redirect: "error" })
      ).json();
      const href = messages.find((message) => message.to === writerEmail)?.invitationLink;
      assert(href && new URL(href).origin === origin, "Expected a loopback staff invitation");
      const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
      const writerPassword = randomUUID();
      let accepted: APIResponse;
      try {
        accepted = await writer.post(admin + "authentication/invitation/", {
          maxRedirects: 0,
          data: {
            invitation: [
              { token, name: "Timetable writer", email: writerEmail, password: writerPassword },
            ],
          },
        });
      } catch {
        throw new Error("Could not reach the invitation acceptance API");
      }
      await checked(accepted, 200, "Accept the writer invitation");
      await signIn(writer, writerEmail, writerPassword);
      const identity = (
        await checked(await writer.get(me, { maxRedirects: 0 }), 200, "Read writer identity")
      ).users[0];
      const staff: ApiKey = (
        await checked(await writer.get(personalKey, { maxRedirects: 0 }), 200, "Read personal key")
      ).apiKey;
      assert(staff.user_id === identity.id && !staff.integration_id && staff.type === "admin");
      const personal = credential(staff);
      const legacy = admin.replace("/api/admin/", "/api/v4/admin/");
      const integration = credential(rotated, "/v4/admin/");
      secrets.push(
        personal.slice("Ghost ".length),
        integration.slice("Ghost ".length),
        staff.secret,
        writerPassword,
        token,
      );
      async function asStaff(role: string) {
        for (const response of [
          await writer.get(me, { maxRedirects: 0 }),
          await tokenRequest(origin, me, personal),
        ]) {
          const user = (await checked(response, 200, "Check staff identity")).users[0];
          expect(
            user.id === identity.id &&
              user.id !== owner.id &&
              user.email === writerEmail &&
              user.roles.length === 1 &&
              user.roles[0].name === role,
            role + " identity",
          ).toBe(true);
        }
        return {
          browser: await session(writer),
          token: await observe(await tokenRequest(origin, admin + actions, personal)),
        };
      }
      const author = await asStaff("Author");
      async function changeRole(role: string) {
        await checked(
          await manager.put(users + identity.id + "/", {
            maxRedirects: 0,
            data: { users: [{ roles: [{ id: findRole(roles, role) }] }] },
          }),
          200,
          "Assign " + role,
        );
        return asStaff(role);
      }
      const promoted = await changeRole("Administrator");
      const demoted = await changeRole("Author");
      const usersRead = await checked(
        await tokenRequest(origin, legacy + "users/", integration),
        200,
        "Legacy integration lists staff",
      );
      expect(usersRead.users.some((user: { id: string }) => user.id === owner.id)).toBe(true);
      const legacyResponse = await tokenRequest(origin, legacy + actions, integration);
      expect(legacyResponse.headers.get("Deprecation"), "Scoped integration version").toBe(
        'version="v4"',
      );
      const scoped = await observe(legacyResponse);
      const guest = await observe(await tokenRequest(origin, admin + actions));
      const ownerAgain = (
        await checked(await manager.get(me, { maxRedirects: 0 }), 200, "Recheck acting staff")
      ).users[0];
      expect(
        ownerAgain.id === owner.id && ownerAgain.roles.some((role: Role) => role.name === "Owner"),
      ).toBe(true);
      const final = await session(manager);
      const visible = {
        status: 200,
        privateCache: true,
        json: true,
        count: 1,
        scoped: true,
        sameEvent: true,
        actor: true,
        errors: undefined,
        denied: false,
        anonymous: false,
      };
      const denied = {
        status: 403,
        privateCache: true,
        json: true,
        count: undefined,
        scoped: undefined,
        sameEvent: undefined,
        actor: undefined,
        errors: 1,
        denied: true,
        anonymous: false,
      };
      const missing = worker && import.meta.env.MODE !== "strict";
      const unavailable = {
        ...denied,
        status: 404,
        privateCache: false,
        json: false,
        errors: undefined,
        denied: false,
      };
      // A missing staff route is distinct from an actual denial. Strict runs
      // retain Ghost's role checks even when the Worker supplies no action list.
      const staffCopy = { ...promoted.token };
      const guestCopy = { ...guest };
      if (import.meta.env.MODE === "changed-staff") {
        if (staffCopy.count === undefined) staffCopy.status = 503;
        else staffCopy.actor = false;
      }
      if (import.meta.env.MODE === "changed-guest") guestCopy.status = 200;
      expect.soft(initial, "Owner after refresh").toStrictEqual(missing ? unavailable : visible);
      expect.soft(author.browser, "Author session").toStrictEqual(missing ? unavailable : denied);
      expect.soft(author.token, "Author key").toStrictEqual(missing ? unavailable : denied);
      expect
        .soft(promoted.browser, "Administrator session")
        .toStrictEqual(missing ? unavailable : visible);
      expect.soft(staffCopy, "Promoted staff key").toStrictEqual(missing ? unavailable : visible);
      expect.soft(demoted.browser, "Demoted session").toStrictEqual(missing ? unavailable : denied);
      expect.soft(demoted.token, "Demoted staff key").toStrictEqual(missing ? unavailable : denied);
      expect.soft(scoped, "Legacy integration").toStrictEqual(missing ? denied : visible);
      expect.soft(guestCopy, "Guest access").toStrictEqual({ ...denied, anonymous: true });
      expect
        .soft(final, "Owner after other readers")
        .toStrictEqual(missing ? unavailable : visible);
    },
    { port: 28490 },
  );
});
