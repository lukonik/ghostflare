import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import { inviteAuthor } from "../author-helpers";
import { archive, themeApi } from "../theme-helpers";

const settings = admin + "custom_theme_settings/";
const invalid = [
  ["unknown", "test", "Unknown setting: unknown."],
  ["show_author", "false", "Unallowed value for 'show_author'. Allowed values: true, false."],
  [
    "header_style",
    "Sideways",
    "Unallowed value for 'header_style'. Allowed values: Landing, Highlight, Magazine, Search, Off.",
  ],
  [
    "site_background_color",
    "#fff",
    "Invalid value for 'site_background_color'. The value must follow this format: #1234AF.",
  ],
];

test("Source validates the whole patch, checks current roles and isolates an alternate theme", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password }) => {
      const owner = page.request;
      const staff = await openViewer();
      const other = staff.request;
      const data = {
        custom_theme_settings: [
          { key: "header_text", value: "New ferries", type: "boolean", id: "ignored" },
          { key: "site_background_color", value: "#ffeEdd" },
        ],
      };
      const denied = {
        data: { custom_theme_settings: [{ key: "header_text", value: "Rejected" }] },
      };
      expect((await other.get(settings)).status()).toBe(403);
      expect((await other.put(settings, denied)).status()).toBe(403);
      expect(
        (
          await owner.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const { id } = await inviteAuthor(page, staff, mailUrl, origin);
      const { roles }: { roles: { name: string; id: string }[] } = await (
        await owner.get(admin + "roles/")
      ).json();
      async function assign(name: string) {
        const role = roles.find((role) => role.name === name);
        assert(role, name);
        const change = await owner.put(admin + "users/" + id + "/", {
          data: { users: [{ roles: [{ id: role.id }] }] },
        });
        expect(change.status(), "Assign " + name).toBe(200);
      }
      await assign("Administrator");
      const initial = (await (await other.get(settings)).json()).custom_theme_settings;
      const header = initial.find((row: { key: string }) => row.key === "header_text");
      expect(header).toMatchObject({
        id: expect.stringMatching(/^[0-9a-f]{24}$/),
        group: "homepage",
        type: "text",
        visibility: "header_style:[Landing, Search]",
        value: null,
      });
      const save = await other.put(settings, { data });
      expect(save.status()).toBe(200);
      expect(save.headers()["x-cache-invalidate"]).toBe("/*");
      const saved = await save.json();
      expect(saved.custom_theme_settings).toContainEqual({ ...header, value: "New ferries" });
      expect(saved.custom_theme_settings).toContainEqual(
        expect.objectContaining({
          key: "site_background_color",
          value: "#ffeEdd",
          default: "#ffffff",
        }),
      );
      for (const role of ["Author", "Editor", "Super Editor", "Contributor"]) {
        await assign(role);
        for (const [action, verb, response] of [
          ["browse", "list custom_theme_settings", await other.get(settings)],
          ["edit", "edit custom_theme_setting", await other.put(settings, denied)],
        ] as const) {
          expect(response.status(), role + " cannot " + action).toBe(403);
          expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
          expect((await response.json()).errors[0]).toMatchObject({
            type: "NoPermissionError",
            message: "Permission error, cannot " + verb + ".",
            context: "You do not have permission to " + action + " custom_theme_settings",
          });
        }
      }
      for (const [key, value, context] of invalid) {
        const response = await owner.put(settings, {
          data: {
            custom_theme_settings: [
              { key: "header_text", value: "Discarded" },
              { key, value },
            ],
          },
        });
        expect(import.meta.env.MODE === "changed" ? 200 : response.status(), "Invalid " + key).toBe(
          422,
        );
        expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
        expect((await response.json()).errors[0]).toMatchObject({
          type: "ValidationError",
          message: "Validation error, cannot edit custom_theme_setting.",
          context,
        });
      }
      expect(await (await owner.get(settings)).json()).toEqual(saved);
      const { upload, activate } = themeApi(page);
      expect((await upload(archive("bay", "Harbor"))).status()).toBe(200);
      await activate("bay");
      expect(await (await owner.get(settings)).json()).toEqual({ custom_theme_settings: [] });
      expect((await owner.put(settings, denied)).status()).toBe(422);
      await activate("source");
      expect(await (await owner.get(settings)).json()).toEqual(saved);

      const numeric = await owner.put(settings, {
        data: { custom_theme_settings: [{ key: "header_text", value: 14 }] },
      });
      expect(numeric.status()).toBe(200);
      expect((await numeric.json()).custom_theme_settings).toContainEqual({ ...header, value: 14 });
      expect((await (await owner.get(settings)).json()).custom_theme_settings).toContainEqual({
        ...header,
        value: 14,
      });
      await activate("bay");
      await activate("source");
      expect((await (await owner.get(settings)).json()).custom_theme_settings).toContainEqual({
        ...header,
        value: "14",
      });
    },
    { port: 2494 },
  );
});
