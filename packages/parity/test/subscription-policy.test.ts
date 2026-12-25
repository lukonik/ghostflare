import type { APIRequestContext, APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteEditor, json, setMode, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, identity, requestLink, withMemberPublication } from "../member-helpers";

const policies = {
  all: { members_enabled: true, members_invite_only: false, allow_self_signup: true },
  paid: { members_enabled: true, members_invite_only: false, allow_self_signup: false },
  invite: { members_enabled: true, members_invite_only: true, allow_self_signup: false },
  none: { members_enabled: false, members_invite_only: false, allow_self_signup: false },
};
type Policy = keyof typeof policies;
const access = "members_signup_access";
const changed = import.meta.env.MODE === "changed";

function write(staff: APIRequestContext, value: string) {
  return staff.put(settings, { data: { settings: [{ key: access, value }] } });
}

async function checkSettings(response: APIResponse, policy: Policy, grouped = false) {
  const { settings: rows } = await json(response, 200, "Admin subscription settings");
  const saved = Object.fromEntries(
    rows.map(({ key, value }: { key: string; value: unknown }) => [key, value]),
  );
  expect(saved).toMatchObject({ [access]: policy, ...policies[policy] });
  if (grouped) {
    expect(saved).not.toHaveProperty("is_private");
    expect(saved).not.toHaveProperty("comments_enabled");
  } else expect(saved).toMatchObject({ is_private: false, comments_enabled: "paid" });
}

test("Only authorized staff can change subscription access and refresh public signup flags", async () => {
  await withMemberPublication(
    async ({ page, password, origin, mailUrl, openViewer }) => {
      await staffLogin(page, fixture.email, password);
      const owner = page.request;
      await setMode(page, "paid");
      const reader = (await openViewer()).request;
      const editor = await openViewer();
      await inviteEditor(owner, editor, origin, mailUrl);
      const key = (await (await reader.get("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected the public Content key");
      const verify = async (policy: Policy) => {
        await checkSettings(await owner.get(settings), policy);
        await checkSettings(await owner.get(settings + "?group=members"), policy, true);
        const response = await reader.get("/ghost/api/content/settings/", { params: { key } });
        const body = await json(response, 200, "Keyed reader policy");
        if (changed && policy === "invite") body.settings.allow_self_signup = true;
        expect(body.settings, "Keyed signup settings after save").toMatchObject({
          [access]: policy,
          ...policies[policy],
        });
      };
      await verify("all");
      for (const policy of ["invite", "paid", "none", "all"] as const) {
        const saved = await write(owner, policy);
        expect(saved.headers()["x-cache-invalidate"]).toBe("/*");
        await checkSettings(saved, policy);
        await verify(policy);
        if (policy === "invite") {
          for (const invalidValue of ["public", ""]) {
            const invalid = await write(owner, invalidValue);
            expect(invalid.status()).toBe(422);
            const { errors } = await invalid.json();
            expect(errors[0]).toMatchObject({
              type: "ValidationError",
              message: "Validation error, cannot edit setting.",
              context:
                (invalidValue === ""
                  ? "ValidationError: Validation (isEmpty) failed for members_signup_access\n"
                  : "") + "ValidationError: Validation (isIn) failed for members_signup_access",
            });
            await verify("invite");
          }
          const denied = await write(editor.request, "all");
          expect(denied.status()).toBe(403);
          expect((await denied.json()).errors[0]).toMatchObject({
            type: "NoPermissionError",
            message: "Permission error, cannot edit setting.",
            context: "You do not have permission to edit settings",
          });
          await verify("invite");
        }
      }
    },
    { port: 2560 },
  );
});

async function send(page: Page, email: string, emailType?: string) {
  const integrity = await page.request.get("/members/api/integrity-token/");
  expect(integrity.status()).toBe(200);
  return page.request.post("/members/api/send-magic-link/", {
    data: { email, emailType, integrityToken: await integrity.text() },
  });
}

async function recipients(mailUrl: string, includeAllMail = false) {
  const messages: { memberLink?: string; to: string }[] = await (await fetch(mailUrl)).json();
  return messages.filter(({ memberLink }) => includeAllMail || memberLink).map(({ to }) => to);
}

async function memberCount(owner: APIRequestContext, email: string, count: number) {
  const response = await owner.get(admin + "members/", { params: { filter: `email:'${email}'` } });
  const { members, meta } = await json(response, 200, "Check saved members");
  expect(meta.pagination.total).toBe(count);
  expect(members).toHaveLength(count);
  if (count) expect(members[0]).toMatchObject({ email, status: "free" });
}

for (const [index, policy] of (["invite", "paid", "none"] as const).entries()) {
  test(`${policy} denies free signup while retaining existing sign-in and issued links`, async () => {
    await withMemberPublication(
      async ({ page, password, openViewer, mailUrl }) => {
        await staffLogin(page, fixture.email, password);
        const owner = page.request;
        const reader = await openViewer();
        await reader.goto("/", { waitUntil: "domcontentloaded" });
        const existing = "reader@example.test";
        const pending = "pending@example.test";
        const newcomer = "newcomer@example.test";
        const created = await owner.post(admin + "members/", {
          data: { members: [{ email: existing, newsletters: [] }] },
        });
        expect(created.status()).toBe(201);
        await requestLink(reader, "signup", pending);
        await expect.poll(() => recipients(mailUrl)).toEqual([pending]);
        await memberCount(owner, pending, 0);
        const updated = await write(owner, policy);
        expect(updated.status()).toBe(200);
        // Ignore setup mail to the owner, but count every message to these
        // readers even if it has no recognizable member link.
        const readerMail = async () =>
          (await recipients(mailUrl, true)).filter((to) => to === newcomer || to === existing);
        const before = await readerMail();
        const message =
          policy === "paid"
            ? "This site only accepts paid members."
            : "This site is invite-only, contact the owner for access.";
        for (const [email, action] of [
          [newcomer, "signup"],
          [newcomer, "subscribe"],
          [newcomer, undefined],
          [existing, "signup"],
        ] as const) {
          const blocked = await send(reader, email, action);
          expect(
            changed ? 201 : blocked.status(),
            `${policy} refuses ${action ?? "default subscribe"}`,
          ).toBe(400);
          const { errors } = await blocked.json();
          expect(errors).toMatchObject([{ type: "BadRequestError", message }]);
        }
        expect(await recipients(mailUrl)).toEqual([pending]);
        expect(await readerMail(), "Refused signups did not send mail").toEqual(before);
        await memberCount(owner, newcomer, 0);
        await memberCount(owner, existing, 1);
        await identity(reader, false);
        await followLink(reader, mailUrl, "signup", 1, pending);
        await identity(reader, true, pending);
        await memberCount(owner, pending, 1);

        const returning = await openViewer();
        await returning.goto("/", { waitUntil: "domcontentloaded" });
        await requestLink(returning, "signin", newcomer);
        expect(await readerMail(), "Unknown sign-in did not send mail").toEqual(before);
        await requestLink(returning, "signin", existing);
        await followLink(returning, mailUrl, "signin", 2, existing);
        await identity(returning, true, existing);
        expect(await recipients(mailUrl)).toEqual([pending, existing]);
        await memberCount(owner, newcomer, 0);

        expect((await write(owner, "all")).status()).toBe(200);
        const guest = await openViewer();
        await guest.goto("/", { waitUntil: "domcontentloaded" });
        const restored = await send(guest, newcomer, "subscribe");
        expect(restored.status()).toBe(201);
        await followLink(guest, mailUrl, "subscribe", 3, newcomer);
        await identity(guest, true, newcomer);
        await memberCount(owner, newcomer, 1);
      },
      { port: 2562 + index * 2 },
    );
  });
}
