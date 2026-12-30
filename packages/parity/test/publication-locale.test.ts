import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteEditor, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

function edit(api: APIRequestContext, value: unknown, title?: string) {
  const rows = [{ key: "locale", value }];
  if (title) rows.push({ key: "title", value: title });
  return api.put(settings, { data: { settings: rows } });
}

async function observe(response: APIResponse, group?: string) {
  try {
    expect(response.status()).toBe(200);
    const { settings: rows, meta } = await response.json();
    expect(meta).toEqual(group ? { filters: { group } } : {});
    // Project only synthetic site settings. Preserve duplicates and omissions.
    const selected = (rows as { key: string; value: unknown }[]).filter(
      ({ key }) => key === "title" || key === "timezone" || key === "locale",
    );
    expect(selected).toHaveLength(group === "general" ? 0 : 3);
    return Object.fromEntries(selected.map(({ key, value }) => [key, value]));
  } finally {
    await response.dispose();
  }
}

async function checkError(response: APIResponse, context: string) {
  expect(response.status()).toBe(422);
  expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
  const { errors } = await response.json();
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatchObject({
    code: null,
    property: null,
    type: "ValidationError",
    message: "Validation error, cannot edit setting.",
    context,
  });
}

test("Admin locale persists through device verification and independent settings edits", async () => {
  await withMemberPublication(
    async ({ page, password, origin, openViewer, mailUrl }) => {
      const owner = page.request;
      await staffLogin(page, fixture.email, password);
      const initial = { locale: "en", timezone: "Etc/UTC", title: fixture.site };
      expect(await observe(await owner.get(settings))).toEqual(initial);
      for (const group of ["site", "private,site", "general"]) {
        expect(await observe(await owner.get(settings + "?group=" + group), group)).toEqual(
          group === "general" ? {} : initial,
        );
      }
      async function save(value: unknown, locale: string) {
        const response = await edit(owner, value);
        expect(response.headers()["x-cache-invalidate"]).toBe("/*");
        const expected = { ...initial, locale };
        expect(await observe(response)).toEqual(expected);
        expect(await observe(await owner.get(settings))).toEqual(expected);
      }

      await save("de", "de");
      const fresh = (await openViewer()).request;
      const login = admin + "session/";
      const data = { username: fixture.email, password };
      expect((await fresh.post(login, { data })).status()).toBe(403);
      const mail: { to: string; subject: string }[] = await (await fetch(mailUrl)).json();
      const token = mail
        .find(
          ({ to, subject }) =>
            to === fixture.email && subject.includes("sign in verification code"),
        )
        ?.subject.match(/^(\d{6}) /)?.[1];
      assert(token, "Missing verification code in the disposable Owner mailbox");
      expect((await fresh.put(login + "verify/", { data: { token } })).status()).toBe(200);
      const german = { ...initial, locale: "de" };
      expect(await observe(await fresh.get(settings))).toEqual(german);

      const editor = await openViewer();
      await inviteEditor(owner, editor, origin, mailUrl);
      expect(await observe(await editor.request.get(settings))).toEqual(german);
      const guest = await openViewer();
      for (const api of [guest.request, editor.request]) {
        for (const value of ["fr", ""]) {
          const denial = await edit(api, value);
          expect(denial.status()).toBe(403);
          expect(denial.headers()["x-cache-invalidate"]).toBeUndefined();
          const { errors } = await denial.json();
          expect(errors).toHaveLength(1);
          expect(errors[0]).toMatchObject({
            type: "NoPermissionError",
            message:
              api === guest.request
                ? "Authorization failed"
                : "Permission error, cannot edit setting.",
          });
          expect(await observe(await fresh.get(settings))).toEqual(german);
        }
      }

      const empty = "ValidationError: Validation (isEmpty) failed for locale";
      for (const value of ["", null]) {
        await checkError(await edit(owner, value), empty);
        expect(await observe(await fresh.get(settings))).toEqual(german);
      }
      await save(undefined, "de");
      await save("de", "de");
      for (const unit of ["a", "⛴️"]) {
        await checkError(
          await edit(owner, unit.repeat(65536)),
          "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
        );
        expect(await observe(await fresh.get(settings))).toEqual(german);
      }

      for (const value of [" ", " en-GB ", "de-DE", "zz_x", "false"]) await save(value, value);
      await save(42, "42");
      await save(0, "0");
      await save(false, "0.0");
      await save(true, "1.0");
      await save({}, "{}");
      await save(["de"], '["de"]');
      await save("en", "en");
      expect(await observe(await fresh.get(settings))).toEqual(initial);

      // A per-setting validation error leaves an independent valid edit in place.
      const title = "Coastal notes";
      await checkError(await edit(owner, "", title), empty);
      await expect
        .poll(async () => observe(await fresh.get(settings)))
        .toEqual({ ...initial, title });
    },
    { port: 28590 },
  );
});
