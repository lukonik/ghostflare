import { isDeepStrictEqual } from "node:util";
import { createRequire } from "node:module";
import type { APIRequestContext, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, adminIntegration, type ApiKey } from "../admin-client-helpers";
import { inviteEditor, json, readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, identity, requestLink, withMemberPublication } from "../member-helpers";

const sign: (key: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);
const members = admin + "members/";
const users = admin + "users/";
const me = users + "me/?include=roles";
const mode = import.meta.env.MODE;
type Role = { id: string; name: string };
type RecordSummary = {
  id: string;
  uuid: string;
  email: string;
  status: string;
  newsletters: { id: string }[];
  subscribed: boolean;
};
const headers = (key: string) => ({ Authorization: "Ghost " + sign(key, "/admin/") });

test("Only member editors can end a selected reader's sessions with the Admin API", async () => {
  await withMemberPublication(
    async ({ page, owner, origin, password, openViewer, mailUrl }) => {
      const manager = page.request;
      const { adminKey } = await adminIntegration(page, origin, password, "Reader desk");
      const [staff, first, second, peer, guest, client] = await Promise.all(
        Array.from({ length: 6 }, () => openViewer()),
      );
      await inviteEditor(manager, staff, origin, mailUrl);
      const { roles }: { roles: Role[] } = await json(
        await manager.get(admin + "roles/"),
        200,
        "Staff roles",
      );
      async function actor(
        session: APIRequestContext,
        role: string,
        auth?: Record<string, string>,
      ) {
        const result = await adminClientCall("Verify current staff", () =>
          session.get(me, { headers: auth, maxRedirects: 0 }),
        );
        const [user] = (await json(result, 200, "Current " + role)).users;
        expect(user.roles).toMatchObject([{ name: role }]);
        return user.id as string;
      }
      expect(await actor(manager, "Owner")).toBe(owner.id);
      const staffId = await actor(staff.request, "Editor");
      const { apiKey }: { apiKey: ApiKey } = await json(
        await staff.request.get(users + "me/token/"),
        200,
        "Personal key",
      );
      assert(apiKey.user_id === staffId && apiKey.type === "admin");
      const personal = headers(apiKey.id + ":" + apiKey.secret);
      const integration = headers(adminKey);
      async function assign(name: string) {
        const role = roles.find((role) => role.name === name);
        assert(role);
        await json(
          await manager.put(users + staffId + "/", {
            data: { users: [{ roles: [{ id: role.id }] }] },
          }),
          200,
          "Assign " + name,
        );
        expect(await actor(staff.request, name)).toBe(staffId);
        expect(await actor(client.request, name, personal)).toBe(staffId);
      }

      const newsletter = (
        await json(await manager.get(admin + "newsletters/"), 200, "Default newsletter")
      ).newsletters[0];
      async function add(email: string, subscribed: boolean) {
        const response = await manager.post(members, {
          data: { members: [{ email, newsletters: subscribed ? [{ id: newsletter.id }] : [] }] },
        });
        const [row] = (await json(response, 201, "Create reader")).members;
        assert(row.id && row.uuid && row.email === email);
        return {
          id: row.id as string,
          uuid: row.uuid as string,
          email,
          subscribed,
          newsletters: subscribed ? [{ id: newsletter.id }] : [],
          status: "free",
        };
      }
      const target = await add(fixture.email, true);
      const other = await add(readerEmail, false);
      expect(target.uuid).not.toBe(other.uuid);
      const detail = members + target.id + "/";
      const endpoint = detail + "sessions/";
      const missing = members + "ffffffffffffffffffffffff/sessions/";
      const invalid = members + "bad-id/sessions/";
      const api = client.request;
      const read = await adminClientCall("Check integration member scope", () =>
        api.get(detail, { headers: integration, maxRedirects: 0 }),
      );
      expect((await json(read, 200, "Integration read")).members[0]).toMatchObject(target);
      const blocked = await adminClientCall("Check restricted integration", () =>
        api.get(admin + "integrations/", { headers: integration, maxRedirects: 0 }),
      );
      expect((await json(blocked, 403, "Cannot administer integrations")).errors).toMatchObject([
        { type: "NoPermissionError" },
      ]);

      let links = 0;
      async function login(browser: Page, row: RecordSummary) {
        await browser.goto("/");
        await identity(browser, false);
        await requestLink(browser, "signin", row.email);
        await followLink(browser, mailUrl, "signin", ++links, row.email);
        expect(await identity(browser, true, row.email)).toBe(row.uuid);
      }
      await login(first, target);
      await login(second, target);
      await login(peer, other);
      await guest.goto("/");
      await identity(guest, false);

      async function retained() {
        expect(await actor(manager, "Owner")).toBe(owner.id);
        for (const expected of [target, other]) {
          const response = await manager.get(members + expected.id + "/");
          const { members: rows } = await json(response, 200, "Member and subscriptions retained");
          expect(rows).toMatchObject([expected]);
        }
      }
      async function verify(firstActive: boolean, secondActive: boolean, alter = false) {
        const state = await Promise.all(
          [first, second].map(async (page) =>
            (await page.request.get("/members/api/member/")).status(),
          ),
        );
        const unrelated = await identity(peer, true, other.email);
        const copy = state.slice();
        if (alter && mode === "changed-target") copy[0] = 200;
        expect(copy, "Target sessions after action").toEqual([
          firstActive ? 200 : 204,
          secondActive ? 200 : 204,
        ]);
        expect(
          alter && mode === "changed-other" ? undefined : unrelated,
          "Other browser identity",
        ).toBe(other.uuid);
        for (const [viewer, active] of [
          [first, firstActive],
          [second, secondActive],
        ] as const)
          expect(await identity(viewer, active, target.email)).toBe(
            active ? target.uuid : undefined,
          );
        await retained();
      }
      const anonymous = {
        status: 403,
        type: "NoPermissionError",
        message: "Authorization failed",
        context:
          "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
      };
      const forbidden = {
        status: 403,
        type: "NoPermissionError",
        message: "You do not have permission to edit members",
      };
      const validation = {
        status: 422,
        type: "ValidationError",
        message: "Validation (matches) failed for id",
        context: "undefined.id",
      };
      type Failure = {
        status: number;
        type: string;
        message: string;
        context?: string;
        code?: string;
      };
      async function remove(
        label: string,
        session: APIRequestContext,
        failure?: Failure,
        path = endpoint,
        auth?: Record<string, string>,
      ) {
        if (session === api)
          expect((await client.context().cookies()).length, "Token client has no cookies").toBe(0);
        const response = await adminClientCall(label, () =>
          session.delete(path, { headers: auth, maxRedirects: 0 }),
        );
        const h = response.headers();
        expect(response.status(), label).toBe(failure?.status ?? 204);
        expect(h["cache-control"], label).toBe(
          "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0",
        );
        expect(h["content-version"], label).toBe("v6.85");
        expect(h["x-cache-invalidate"], label).toBeUndefined();
        expect(h.vary, label).toBe(failure ? "Origin, Accept-Encoding" : "Origin");
        if (!failure) {
          expect(h["content-type"], label).toBeUndefined();
          expect(h.etag, label).toMatch(/^W\/"[^"]+"$/);
          expect((await response.body()).length, label).toBe(0);
          return;
        }
        expect(h["content-type"], label).toBe("application/json; charset=utf-8");
        const { type, message, context = null, code = null } = failure;
        const result = await response.json();
        const id = result?.errors?.[0]?.id;
        expect(
          typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id),
          label,
        ).toBe(true);
        // Never print a credential-bearing error response on failure.
        const expected = {
          errors: [
            {
              type,
              message,
              context,
              code,
              property: null,
              details: null,
              help: null,
              ghostErrorCode: null,
              id,
            },
          ],
        };
        expect(isDeepStrictEqual(result, expected), label + " error body").toBe(true);
      }

      await verify(true, true);
      await remove("Guest", guest.request, anonymous);
      await remove("Reader with the Owner's email", first.request, anonymous);
      await remove("Guest before ID validation", guest.request, anonymous, invalid);
      const wrongOrigin = "http://127.0.0.1:1";
      await remove(
        "Foreign Origin",
        manager,
        {
          status: 400,
          type: "BadRequestError",
          message:
            "Request made from incorrect origin. Expected '" +
            origin +
            "' received '" +
            wrongOrigin +
            "'.",
        },
        endpoint,
        { Origin: wrongOrigin },
      );
      await remove(
        "Malformed token cannot use Owner session",
        manager,
        {
          status: 400,
          type: "BadRequestError",
          message: "Invalid token",
          code: "INVALID_JWT",
        },
        endpoint,
        { Authorization: "Ghost invalid" },
      );
      await remove(
        "Unknown target",
        manager,
        {
          status: 404,
          type: "NotFoundError",
          message: "Could not find Member ffffffffffffffffffffffff",
        },
        missing,
      );
      for (const id of ["me", "FFFFFFFFFFFFFFFFFFFFFFFF"]) {
        await remove(
          "Unmatched member ID",
          manager,
          { status: 404, type: "NotFoundError", message: "Could not find Member " + id },
          members + id + "/sessions/",
        );
      }
      for (const id of ["bad-id", "zzzzzzzzzzzzzzzzzzzzzzzz", "abc.def", target.uuid]) {
        await remove("Malformed target", manager, validation, members + id + "/sessions/");
      }
      await remove(
        "Empty target",
        manager,
        {
          status: 404,
          type: "NotFoundError",
          message: "Resource not found",
        },
        members + "/sessions/",
      );
      await remove("Editor", staff.request, forbidden);
      await remove("Permission before lookup", staff.request, forbidden, missing);
      await remove("ID validation before permission", staff.request, validation, invalid);
      expect(await actor(api, "Editor", personal)).toBe(staffId);
      await remove("Editor token", api, forbidden, endpoint, personal);
      await remove("Editor token overrides Owner cookie", manager, forbidden, endpoint, personal);
      for (const role of ["Author", "Contributor"]) {
        await assign(role);
        await remove(role, staff.request, forbidden);
      }
      await verify(true, true);

      // Request an independent link before revoking existing sessions. The staff account
      // sharing this reader's email remains signed in and the pending link still works.
      await requestLink(guest, "signin", target.email);
      await remove("Owner", manager);
      await verify(false, false, true);
      await remove("Repeat on the same member", manager);
      await verify(false, false);
      await followLink(guest, mailUrl, "signin", ++links, target.email);
      expect(await identity(guest, true, target.email)).toBe(target.uuid);
      await assign("Super Editor");
      await remove("Super Editor", staff.request);
      await identity(guest, false);
      await verify(false, false);

      await login(first, target);
      await assign("Administrator");
      await remove("Promoted staff token", api, undefined, endpoint, personal);
      await verify(false, false);
      await remove("Administrator", staff.request);
      await login(first, target);
      await assign("Editor");
      await remove("Demoted staff token", api, forbidden, endpoint, personal);
      await remove("Demoted staff session", staff.request, forbidden);
      await verify(true, false);
      await remove("Scoped Admin integration", api, undefined, endpoint, integration);
      await verify(false, false);
      expect(await actor(staff.request, "Editor")).toBe(staffId);
    },
    { port: 28480 },
  );
});
