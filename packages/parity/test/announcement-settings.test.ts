import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import {
  inviteEditor,
  readerEmail,
  readerName,
  settings,
  signInReader,
  staffLogin,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, identity, withMemberPublication } from "../member-helpers";

const initial = {
  announcement_content: null,
  announcement_visibility: "[]",
  announcement_background: "dark",
};
const first = {
  announcement_content: "<p>Evening ferry at nine.</p>",
  announcement_visibility: '["free_members"]',
  announcement_background: "light",
};
const second = { ...first, announcement_content: "<p>Evening ferry at ten.</p>" };
const mode = import.meta.env.MODE;

function put(api: APIRequestContext, values: Record<string, unknown>) {
  return api.put(settings, {
    data: { settings: Object.entries(values).map(([key, value]) => ({ key, value })) },
  });
}

async function project(response: APIResponse, group?: string) {
  expect(response.status()).toBe(200);
  const body: { settings: { key: string; value: string | null }[]; meta: unknown } =
    await response.json();
  expect(body.meta).toEqual(group ? { filters: { group } } : {});
  const rows = body.settings.filter(({ key }) => Object.hasOwn(initial, key));
  expect(rows).toHaveLength(!group || group.split(",").includes("announcement") ? 3 : 0);
  if (group === "announcement") expect(body.settings).toEqual(rows);
  return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
}

async function saved(response: APIResponse) {
  expect(response.headers()["x-cache-invalidate"]).toBe("/*");
  return project(response);
}

async function refused(response: APIResponse, label: string, staff = false) {
  const observed = {
    status: response.status(),
    invalidation: response.headers()["x-cache-invalidate"],
  };
  if (mode === "changed-refusal" && label === "Demoted Contributor") observed.status = 200;
  expect.soft(observed, label + " refusal").toEqual({ status: 403, invalidation: undefined });
  const { errors } = await response.json();
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatchObject({
    type: "NoPermissionError",
    message: staff ? "Permission error, cannot edit setting." : "Authorization failed",
    context: staff
      ? "You do not have permission to edit settings"
      : "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
  });
}

async function publicSettings(api: APIRequestContext, path: string) {
  const response = await api.get(path);
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.settings.title).toBe(fixture.site);
  for (const key of Object.keys(initial)) expect(body.settings).not.toHaveProperty(key);
  expect(JSON.stringify(body)).not.toContain("Evening ferry");
}

test("Admin saves a private announcement and checks current settings privileges on each edit", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password }) => {
      await staffLogin(page, fixture.email, password);
      const owner = page.request;
      const member = await openViewer();
      const guest = await openViewer();
      const staff = await openViewer();
      await signInReader(member, page, mailUrl, readerEmail, readerName, 1);
      await identity(member, true, readerEmail);
      await identity(guest, false);
      await inviteEditor(owner, staff, origin, mailUrl);
      const editor = staff.request;
      const profile = async () =>
        (await (await editor.get(admin + "users/me/?include=roles")).json()).users[0];
      const me = await profile();
      expect(me.roles[0].name).toBe("Editor");
      const { roles } = await (await owner.get(admin + "roles/")).json();
      async function changeRole(name: string) {
        const role = roles.find((r: { name: string }) => r.name === name);
        assert(role);
        const response = await owner.put(admin + "users/" + me.id + "/", {
          data: { users: [{ roles: [{ id: role.id }] }] },
        });
        expect(response.status()).toBe(200);
        expect((await profile()).roles[0].name).toBe(name);
      }
      const read = async (api = owner, group?: string) =>
        project(await api.get(settings + (group ? "?group=" + group : "")), group);
      const key = (await (await guest.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key);
      const content = "/ghost/api/content/settings/?key=" + key;
      expect(await read()).toEqual(initial);
      expect(await read(owner, "announcement")).toEqual(initial);
      for (const group of ["site", "members"]) expect(await read(owner, group)).toEqual({});
      try {
        expect(await saved(await put(owner, first))).toEqual(first);
        expect(await read(owner, "site,announcement")).toEqual(first);
        expect(await read(editor)).toEqual(first);
        await refused(await put(editor, initial), "Editor", true);
        expect(await read()).toEqual(first);
        for (const [name, api] of [
          ["guest", guest.request],
          ["member", member.request],
        ] as const) {
          await publicSettings(api, content);
          await refused(await api.get(settings), name + " read");
          await refused(await put(api, initial), name + " edit");
          expect(await read()).toEqual(first);
        }
        await changeRole("Administrator");
        expect(await read(editor, "announcement")).toEqual(first);
        expect(
          await saved(await put(editor, { announcement_content: second.announcement_content })),
        ).toEqual(second);
        const observed = { ...(await read()) };
        if (mode === "changed-readback") observed.announcement_content = first.announcement_content;
        expect.soft(observed, "Owner reads the replacement").toEqual(second);
        await changeRole("Contributor");
        expect(await read(editor)).toEqual(second);
        await refused(await put(editor, initial), "Demoted Contributor", true);
        expect(await read()).toEqual(second);
        await publicSettings(member.request, content);
        await publicSettings(guest.request, content);

        for (const [patch, property, context] of [
          [
            { announcement_background: "blue" },
            "announcement_background",
            "Please enter a valid announcement background value",
          ],
          [
            { announcement_visibility: '["staff"]' },
            "announcement_visibility",
            "Please enter a valid announcement visibility value",
          ],
          [
            { announcement_visibility: "{}" },
            "value",
            "Value in announcement_visibility should be an array.",
          ],
          [
            { announcement_content: "x".repeat(65536) },
            null,
            "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
          ],
        ] as const) {
          const rejection = await put(owner, { announcement_content: "Discarded", ...patch });
          expect(rejection.status()).toBe(422);
          expect(rejection.headers()["x-cache-invalidate"]).toBeUndefined();
          expect((await rejection.json()).errors).toMatchObject([
            {
              type: "ValidationError",
              message: "Validation error, cannot edit setting.",
              property,
              context,
            },
          ]);
          expect(await read()).toEqual(second);
        }
        // The validator parses visibility twice. Primitives survive the second
        // parse, but a non-list with a truthy length fails during iteration.
        for (const visibility of [true, 1, '{"length":1}']) {
          const response = await put(owner, { announcement_visibility: visibility });
          const { errors } = await response.json();
          const malformed = typeof visibility === "string";
          expect
            .soft({ status: response.status(), errors }, "Visibility input " + typeof visibility)
            .toMatchObject({
              status: malformed ? 500 : 422,
              errors: [
                malformed
                  ? {
                      type: "InternalServerError",
                      context: "An unexpected error occurred, please try again.",
                    }
                  : {
                      type: "ValidationError",
                      property: "value",
                      context: "Value in announcement_visibility should be an array.",
                    },
              ],
            });
          expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
          expect(await read()).toEqual(second);
        }
        for (const visibility of [["free_members"], "broken", null]) {
          const response = await put(owner, { announcement_visibility: visibility });
          expect(response.status()).toBe(500);
          expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
          expect((await response.json()).errors).toMatchObject([
            {
              type: "InternalServerError",
              message: "Internal server error, cannot edit setting.",
              context: "An unexpected error occurred, please try again.",
            },
          ]);
          expect(await read()).toEqual(second);
        }
        const choices = {
          announcement_background: "accent",
          announcement_visibility: '["visitors", "paid_members"]',
        };
        expect(await saved(await put(owner, choices))).toEqual({ ...second, ...choices });
        expect(await read()).toEqual({ ...second, ...choices });
        const limit = "⛴️".repeat(65535);
        for (const [value, expected] of [
          [undefined, second.announcement_content],
          [limit, limit],
          [true, "1.0"],
          [42, "42"],
          [{}, "{}"],
          ["", null],
        ] as const) {
          const result = { ...choices, announcement_content: expected };
          expect(await saved(await put(owner, { announcement_content: value }))).toEqual(result);
          expect(await read()).toEqual(result);
        }
      } finally {
        expect(await saved(await put(owner, initial))).toEqual(initial);
        expect(await read()).toEqual(initial);
      }
    },
    { port: 28490 },
  );
});
