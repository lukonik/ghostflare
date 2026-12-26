import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteEditor, json, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication } from "../member-helpers";
import { portalRoot, routeAssets } from "../portal-fixture";

const changed = import.meta.env.MODE === "changed";
const recipients = "editor_default_email_recipients";
const filter = "editor_default_email_recipients_filter";

function edit(staff: APIRequestContext, values: Record<string, unknown>) {
  return staff.put(settings, {
    data: { settings: Object.entries(values).map(([key, value]) => ({ key, value })) },
  });
}

async function read(response: APIResponse) {
  const { settings: rows } = await json(response, 200, "Admin settings");
  return Object.fromEntries(
    rows.map(({ key, value }: { key: string; value: unknown }) => [key, value]),
  );
}

test("Portal names and newsletter preferences survive policy changes and denied edits", async () => {
  await withMemberPublication(
    async ({ page, password, origin, mailUrl, openViewer }) => {
      await staffLogin(page, fixture.email, password);
      const owner = page.request;
      const editor = await openViewer();
      await inviteEditor(owner, editor, origin, mailUrl);
      const guest = await openViewer();
      await routeAssets(guest);
      const key = (await (await guest.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key, "Expected the public Content key");
      const params = { key };

      async function verify(name: boolean, mode: string, audience: string | null, access = "all") {
        const options = { portal_name: name, [recipients]: mode, [filter]: audience };
        expect(await read(await owner.get(settings))).toMatchObject({
          ...options,
          members_signup_access: access,
        });
        const portal = await read(await owner.get(settings + "?group=portal"));
        expect(portal.portal_name).toBe(name);
        expect(portal).not.toHaveProperty(recipients);
        expect(portal).not.toHaveProperty(filter);
        const email = await read(await owner.get(settings + "?group=editor"));
        expect(email).toMatchObject({ [recipients]: mode, [filter]: audience });
        expect(email).not.toHaveProperty("portal_name");

        const published = await guest.request.get("/ghost/api/content/settings/", { params });
        const body = await json(published, 200, "Keyed Content settings");
        expect(body.settings).toMatchObject({ portal_name: name, [recipients]: mode });
        expect(body.settings).not.toHaveProperty(filter);
        if (access !== "all") return;

        await guest.goto("about:blank");
        await guest.goto("/#/portal/signup", { waitUntil: "domcontentloaded" });
        const form = portalRoot(guest);
        await form.getByRole("textbox", { name: /^Email/ }).waitFor();
        const field = form.getByRole("textbox", { name: "Name", exact: true });
        const visible = await field.isVisible();
        expect(changed && !name ? true : visible, "Signup name follows portal_name").toBe(name);
        expect(await form.getByRole("button", { name: "Sign up", exact: true }).isVisible()).toBe(
          true,
        );
      }

      await verify(true, "visibility", "all");
      const custom = { portal_name: false, [recipients]: "filter", [filter]: "status:free" };
      const saved = await edit(owner, custom);
      expect(saved.headers()["x-cache-invalidate"]).toBe("/*");
      expect(await read(saved)).toMatchObject(custom);
      await verify(false, "filter", "status:free");
      const restore = { portal_name: true, [recipients]: "visibility", [filter]: null };
      const denied = await edit(editor.request, restore);
      const { errors } = await json(
        denied,
        403,
        "Editor cannot change Portal or newsletter settings",
      );
      expect(errors[0].type).toBe("NoPermissionError");
      await verify(false, "filter", "status:free");
      for (const [key, value] of [
        ["portal_name", "yes"],
        [recipients, "all"],
      ]) {
        const invalid = await edit(owner, { [key]: value });
        const result = await json(invalid, 422, "Invalid " + key);
        expect(result.errors[0]).toMatchObject({
          type: "ValidationError",
          context: "ValidationError: Validation (isIn) failed for " + key,
        });
        expect(await read(await owner.get(settings))).toMatchObject(custom);
      }
      for (const policy of ["none", "all"]) {
        expect((await edit(owner, { members_signup_access: policy })).status()).toBe(200);
        await verify(false, "filter", "status:free", policy);
      }
      expect(await read(await edit(owner, restore))).toMatchObject(restore);
      await verify(true, "visibility", null);
    },
    { port: 2606 },
  );
});
