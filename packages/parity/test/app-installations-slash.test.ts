import { isDeepStrictEqual } from "node:util";
import type { APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall } from "../admin-client-helpers";
import { inviteEditor, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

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
  if (role === "Editor")
    expect(user.email === "copy-editor@example.test", "Invited Editor identity").toBe(true);
  if (role === "Owner")
    expect(
      user.email === fixture.email && user.name === fixture.name,
      "Fixture Owner identity",
    ).toBe(true);
  return user.id as string;
}

test("Admin installation list checks identity before adding the trailing slash", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password, owner }) => {
      assert(new URL(origin).hostname === "127.0.0.1");
      await staffLogin(page, fixture.email, password);
      const staff = page.request;
      expect((await identify(staff, "Owner")) === owner.id, "Initial Owner").toBe(true);
      const guest = (await openViewer()).request;
      const editor = await openViewer();
      await inviteEditor(staff, editor, origin, mailUrl);
      const editorId = await identify(editor.request, "Editor");
      expect(editorId !== owner.id).toBe(true);

      async function check(client: APIRequestContext, label: string, role?: "Owner" | "Editor") {
        async function identity() {
          if (role) {
            expect(
              (await identify(client, role)) === (role === "Owner" ? owner.id : editorId),
              label + " account",
            ).toBe(true);
          } else {
            const anonymous = await client.get(me, { maxRedirects: 0 });
            expect(anonymous.status(), label + " identity").toBe(403);
            expect((await anonymous.json()).errors?.[0]?.type).toBe("NoPermissionError");
          }
        }
        await identity();
        const path = admin + "apps/installations";
        for (const query of ["", "?limit=2"]) {
          for (const slash of ["", "/"]) {
            const name = label + " " + path + slash + query;
            const response = await adminClientCall(name, () =>
              client.get(path + slash + query, { maxRedirects: 0 }),
            );
            const fields = response.headers();
            const raw = await response.text();
            const copy = { status: response.status(), location: fields.location };
            if (import.meta.env.MODE === "changed" && label === "Owner" && query && !slash)
              copy.location = path + query;
            if (import.meta.env.MODE === "changed-guest" && label === "Guest" && !query && slash)
              copy.status = 200;
            expect.soft("x-cache-invalidate" in fields, name + " invalidation").toBe(false);
            if (role && !slash) {
              // Keep Ghost's redirect as the strict contract. The Worker misses this route.
              const missing = worker && import.meta.env.MODE !== "strict";
              expect.soft(copy.status, name + " status").toBe(missing ? 404 : 301);
              expect
                .soft(
                  copy.location === (missing ? undefined : path + "/" + query),
                  name + " exact redirect",
                )
                .toBe(true);
              expect
                .soft(fields["cache-control"], name + " cache")
                .toBe(missing ? undefined : "public, max-age=31536000");
              expect.soft(fields["content-type"], name + " media").toBeUndefined();
              expect.soft(raw === "", name + " empty body").toBe(true);
              continue;
            }
            const { status, ...error } = role ? disabled : guestDenied;
            expect.soft(copy.status, name + " refusal status").toBe(status);
            expect.soft(copy.location === undefined, name + " no redirect").toBe(true);
            expect.soft(fields["cache-control"], name + " private cache").toBe(cache);
            expect
              .soft(fields["content-type"], name + " error media")
              .toBe("application/json; charset=utf-8");
            const unsafe =
              [
                password,
                fixture.email,
                fixture.name,
                owner.id,
                editorId,
                "copy-editor@example.test",
                "Copy Editor",
              ].some((value) => raw.toLowerCase().includes(value.toLowerCase())) ||
              /<!doctype|<html|installation|secret|password|api[_-]?key|access[_-]?token|authorization:|session=|\beyJ[\w-]+\.[\w-]+\.[\w-]+/i.test(
                raw,
              );
            expect.soft(unsafe, name + " private data or app state").toBe(false);
            const body = await response.json().catch(() => null);
            const id = body?.errors?.[0]?.id;
            expect
              .soft(
                typeof id === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id),
                name + " error ID",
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
              .soft(isDeepStrictEqual(body, { errors: [denial] }), name + " exact refusal")
              .toBe(true);
          }
        }
        await identity();
      }

      await check(guest, "Guest");
      await check(staff, "Owner", "Owner");
      await check(editor.request, "Editor", "Editor");
      expect((await staff.delete(admin + "session/", { maxRedirects: 0 })).status()).toBe(204);
      await check(staff, "Signed out");
    },
    { port: 28490 },
  );
});
