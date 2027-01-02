import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { createRequire } from "node:module";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import { inviteEditor } from "../comment-fixture";
import { adminIntegration } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const token: (key: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);
const upgrades = admin + "upgrades/";
const cache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";

const validation = {
  status: 422,
  message: "Validation error, cannot read upgrade.",
  context: "Expected a job id from this host.",
};
const deniedStatus = {
  status: 403,
  message: "Permission error, cannot list upgrades.",
  context: "You do not have permission to browse upgrades",
};
const deniedRead = {
  status: 403,
  message: "Permission error, cannot read upgrade.",
  context: "You do not have permission to read upgrades",
};
const integrationDenied = {
  status: 403,
  message: "API tokens do not have permission to access this endpoint",
  context: null,
};
const guestDenied = {
  status: 403,
  message: "Authorization failed",
  context:
    "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
};

async function rejectRead(
  client: APIRequestContext,
  path: string,
  label: string,
  expected: typeof validation | typeof integrationDenied,
) {
  const response = await client.get(path, { maxRedirects: 0 });
  expect(response.status(), label).toBe(expected.status);
  checkHeaders(response, label);
  const body = await response.json();
  expect(Object.keys(body), label).toEqual(["errors"]);
  expect(body.errors, label).toHaveLength(1);
  const { type, message, context } = body.errors[0];
  expect({ type, message, context }, label).toEqual({
    type: expected.status === 422 ? "ValidationError" : "NoPermissionError",
    message: expected.message,
    context: expected.context,
  });
  return response;
}

function checkHeaders(response: APIResponse, label: string) {
  expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
  expect(response.headers()["content-type"], label).toContain("application/json");
  expect(response.headers()["cache-control"], label).toBe(cache);
}

test("The default upgrade adapter stays unsupported across repeated unknown job reads", async () => {
  await withMemberPublication(
    async ({ page, password, owner, openViewer, origin, mailUrl }) => {
      const staff = page.request;
      const guest = (await openViewer()).request;
      const { adminKey } = await adminIntegration(page, origin, password, "Update visibility");
      const id = randomUUID();
      const job = upgrades + id + "/";
      const mode = import.meta.env.MODE;
      async function compare(
        path: string,
        label: string,
        change?: string,
        client = staff,
        requested: string = id,
      ) {
        const response = await client.get(path, { maxRedirects: 0 });
        expect.soft(response.status(), label).toBe(200);
        if (response.status() !== 200) return;
        checkHeaders(response, label);
        const copy = await response.json();
        if (change && mode === change) {
          if (path === upgrades) copy.upgrades[0].supported = true;
          else copy.upgrades[0].state = "completed";
        }
        const expected =
          path === upgrades
            ? { supported: false, reason: "not-configured" }
            : { id: requested, state: "unknown" };
        expect.soft(isDeepStrictEqual(copy, { upgrades: [expected] }), label).toBe(true);
      }

      expect((await identify(staff, "Owner")) === owner.id).toBe(true);
      await compare(upgrades, "Default upgrade status", "changed-status");
      await compare(job, "Unknown job", "changed-job");
      await compare(job, "Repeated unknown job");
      await compare(upgrades, "Unchanged upgrade status");
      for (const expected of ["x".repeat(64), "job-1", "a"]) {
        const segment = expected === "a" ? "%61" : expected;
        await compare(upgrades + segment + "/", "Opaque job", undefined, staff, expected);
      }
      for (const invalidId of ["Not_A_Job", "a".repeat(65), "-start"])
        await rejectRead(staff, upgrades + invalidId + "/", "Invalid job ID", validation);
      for (const path of [upgrades, job, upgrades + "Not_A_Job/"]) {
        const response = await rejectRead(guest, path, "Guest denial", guestDenied);
        const raw = await response.text();
        for (const value of [id, owner.id, fixture.email, fixture.name, '"users"', '"upgrades"']) {
          expect(raw.includes(value), "Private upgrade or staff data").toBe(false);
        }
      }
      async function identify(client: APIRequestContext, role: string) {
        const response = await client.get(admin + "users/me/?include=roles", { maxRedirects: 0 });
        expect(response.status(), role + " identity").toBe(200);
        const { users } = await response.json();
        expect(users).toHaveLength(1);
        expect(users[0].roles.map((item: { name: string }) => item.name)).toEqual([role]);
        if (role === "Owner") expect(users[0].email === fixture.email).toBe(true);
        return users[0].id as string;
      }

      async function signed(key: string, run: (client: APIRequestContext) => Promise<void>) {
        const api = await request.newContext({
          baseURL: origin,
          extraHTTPHeaders: { Authorization: "Ghost " + token(key, "/admin/") },
        });
        try {
          await run(api);
        } finally {
          await api.dispose();
        }
      }

      const invalid = upgrades + "Not_A_Job/";
      async function checkActor(client: APIRequestContext, label: string, allowed: boolean) {
        if (allowed) {
          await compare(upgrades, label + " status", undefined, client);
          await compare(job, label + " job", undefined, client);
        } else {
          await rejectRead(client, upgrades, label + " status", deniedStatus);
          await rejectRead(client, job, label + " job", deniedRead);
        }
        await rejectRead(client, invalid, label + " malformed", validation);
      }

      const { apiKey } = await (await staff.get(admin + "users/me/token/")).json();
      await signed(apiKey.id + ":" + apiKey.secret, async (client) => {
        expect((await identify(client, "Owner")) === owner.id).toBe(true);
        await checkActor(client, "Owner token", true);
      });
      await signed(adminKey, async (client) => {
        const response = await client.get(admin + "users/", { maxRedirects: 0 });
        expect(response.status()).toBe(200);
        const { users } = await response.json();
        expect(users.some((user: { id: string }) => user.id === owner.id)).toBe(true);
        for (const path of [upgrades, job, invalid])
          await rejectRead(client, path, "Integration", integrationDenied);
      });

      const editor = await openViewer();
      await inviteEditor(staff, editor, origin, mailUrl);
      const client = editor.request;
      const userId = await identify(client, "Editor");
      const { roles } = await (await staff.get(admin + "roles/")).json();
      await checkActor(client, "Editor", false);
      for (const name of ["Super Editor", "Author", "Contributor", "Administrator", "Editor"]) {
        const role = roles.find((item: { name: string }) => item.name === name);
        const update = await staff.put(admin + "users/" + userId + "/", {
          data: { users: [{ roles: [role.id] }] },
          maxRedirects: 0,
        });
        expect(update.status(), name).toBe(200);
        expect((await identify(client, name)) === userId).toBe(true);
        await checkActor(client, name, name === "Administrator");
      }
      expect((await identify(staff, "Owner")) === owner.id).toBe(true);
    },
    { port: 28466 },
  );
});
