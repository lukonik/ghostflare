import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import { request, type APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, adminIntegration } from "../admin-client-helpers";
import { inviteEditor } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const token: (key: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);
const me = admin + "users/me/?include=roles";
const cache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const disabled = {
  status: 404,
  type: "NotFoundError",
  message: "Resource could not be found.",
};
const guestDenied = {
  status: 403,
  type: "NoPermissionError",
  message: "Authorization failed",
  context:
    "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
};
const integrationDenied = {
  status: 403,
  type: "NoPermissionError",
  message: "API tokens do not have permission to access this endpoint",
};

async function identify(client: APIRequestContext, role: string) {
  const response = await adminClientCall(role + " identity", () =>
    client.get(me, { maxRedirects: 0 }),
  );
  expect(response.status(), role + " identity").toBe(200);
  const { users } = await response.json();
  expect(users.length).toBe(1);
  const [user] = users;
  expect(user.status, "Active " + role + " account").toBe("active");
  expect(user.roles.map(({ name }: { name: string }) => name)).toEqual([role]);
  expect(/^[a-f0-9]{24}$/.test(user.id)).toBe(true);
  if (role === "Owner")
    expect(
      user.email === fixture.email && user.name === fixture.name,
      "Fixture Owner identity",
    ).toBe(true);
  return user.id as string;
}

async function staffKey(client: APIRequestContext, userId: string) {
  const response = await client.get(admin + "users/me/token/", { maxRedirects: 0 });
  expect(response.status(), "Read personal key").toBe(200);
  const { apiKey } = await response.json();
  expect(
    apiKey.user_id === userId && apiKey.integration_id === null && apiKey.type === "admin",
  ).toBe(true);
  return apiKey.id + ":" + apiKey.secret;
}

test("Admin installation list authenticates callers before checking the default apps flag", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password, owner }) => {
      assert(new URL(origin).hostname === "127.0.0.1");
      const staff = page.request;
      const guest = (await openViewer()).request;
      const { adminKey } = await adminIntegration(page, origin, password, "Installation controls");

      async function identities() {
        const anonymous = await guest.get(me, { maxRedirects: 0 });
        expect(anonymous.status(), "Guest staff identity").toBe(403);
        expect((await anonymous.json()).errors?.[0]?.type).toBe("NoPermissionError");
        expect((await identify(staff, "Owner")) === owner.id, "Same Owner").toBe(true);
      }

      async function installations(
        client: APIRequestContext,
        label: string,
        expected: typeof disabled & { context?: string; code?: string } = disabled,
        headers?: Record<string, string>,
      ) {
        const response = await adminClientCall(label + " installation list", () =>
          client.get(admin + "apps/installations/", { maxRedirects: 0, headers }),
        );
        const fields = response.headers();
        const raw = await response.text();
        const copy = { status: response.status() };
        if (import.meta.env.MODE === "changed" && label === "Owner") copy.status = 200;
        if (import.meta.env.MODE === "changed-guest" && label === "Guest") copy.status = 200;
        const { status, ...error } = expected;
        expect.soft(copy.status, label + " list status").toBe(status);
        expect
          .soft(
            "location" in fields || "x-cache-invalidate" in fields,
            label + " redirect or invalidation",
          )
          .toBe(false);
        expect.soft(fields["cache-control"], label + " private cache").toBe(cache);
        expect
          .soft(fields["content-type"], label + " error media")
          .toBe("application/json; charset=utf-8");
        const unsafe =
          [password, fixture.email, fixture.name, owner.id].some((value) =>
            raw.toLowerCase().includes(value.toLowerCase()),
          ) ||
          /<!doctype|<html|installation|secret|password|api[_-]?key|access[_-]?token|authorization:|session=|\beyJ[\w-]+\.[\w-]+\.[\w-]+/i.test(
            raw,
          );
        expect.soft(unsafe, label + " private data, app state or HTML").toBe(false);

        // Check the entire envelope without printing response data on a mismatch.
        const body = await response.json().catch(() => null);
        const id = body?.errors?.[0]?.id;
        expect
          .soft(
            typeof id === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id),
            label + " error ID",
          )
          .toBe(true);
        const denial = {
          id,
          context: null,
          details: null,
          property: null,
          help: null,
          code: null,
          ghostErrorCode: null,
          ...error,
        };
        expect
          .soft(isDeepStrictEqual(body, { errors: [denial] }), label + " exact error")
          .toBe(true);
      }

      await identities();
      await installations(guest, "Guest", guestDenied);
      await installations(staff, "Owner");
      await identities();

      async function signed(key: string, run: (api: APIRequestContext) => Promise<void>) {
        const api = await request.newContext({
          baseURL: origin,
          maxRedirects: 0,
          extraHTTPHeaders: { Authorization: "Ghost " + token(key, "/admin/") },
        });
        try {
          await run(api);
        } finally {
          await api.dispose();
        }
      }

      await signed(adminKey, async (api) => {
        const users = async () => {
          const response = await adminClientCall("Integration lists users", () =>
            api.get(admin + "users/"),
          );
          expect(response.status()).toBe(200);
          expect(
            (await response.json()).users.some((user: { id: string }) => user.id === owner.id),
          ).toBe(true);
        };
        await users();
        await installations(api, "Integration", integrationDenied);
        await users();
      });
      await installations(staff, "Integration with Owner cookie", integrationDenied, {
        Authorization: "Ghost " + token(adminKey, "/admin/"),
      });
      await installations(
        staff,
        "Invalid token with Owner cookie",
        {
          status: 400,
          type: "BadRequestError",
          message: "Invalid token",
          code: "INVALID_JWT",
        },
        { Authorization: "Ghost invalid" },
      );
      const other = "http://127.0.0.1:1";
      await installations(
        staff,
        "Wrong origin",
        {
          status: 400,
          type: "BadRequestError",
          message: `Request made from incorrect origin. Expected '${origin}' received '${other}'.`,
        },
        { Origin: other },
      );

      async function checkStaff(
        client: APIRequestContext,
        role: string,
        id: string,
        label: string,
      ) {
        expect((await identify(client, role)) === id).toBe(true);
        await installations(client, label);
        expect((await identify(client, role)) === id).toBe(true);
      }
      await signed(await staffKey(staff, owner.id), (api) =>
        checkStaff(api, "Owner", owner.id, "Owner key"),
      );

      const editor = await openViewer();
      await inviteEditor(staff, editor, origin, mailUrl);
      const client = editor.request;
      const userId = await identify(client, "Editor");
      expect(userId !== owner.id).toBe(true);
      const key = await staffKey(client, userId);
      const { roles } = await (await staff.get(admin + "roles/")).json();
      for (const name of ["Editor", "Super Editor", "Author", "Contributor", "Administrator"]) {
        if (name !== "Editor") {
          const role = roles.find((item: { name: string }) => item.name === name);
          const update = await staff.put(admin + "users/" + userId + "/", {
            data: { users: [{ roles: [role.id] }] },
            maxRedirects: 0,
          });
          expect(update.status(), name).toBe(200);
        }
        await checkStaff(client, name, userId, name);
        await signed(key, (api) => checkStaff(api, name, userId, name + " key"));
      }
      await identities();
      expect((await staff.delete(admin + "session/")).status()).toBe(204);
      await installations(staff, "Signed out", guestDenied);
    },
    { port: 28266 },
  );
});
