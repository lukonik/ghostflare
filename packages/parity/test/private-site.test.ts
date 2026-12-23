import { randomUUID } from "node:crypto";
import { request, type APIRequestContext, type APIResponse, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import {
  json,
  membersComments,
  opener,
  postPath,
  readerEmail,
  readerName,
  setMode,
  settings,
  setupDiscussion,
  signInReader,
  staffLogin,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin as adminPath, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const regenerate = settings + "access_code/regenerate/";

function updateSettings(api: APIRequestContext, patch: Record<string, unknown>) {
  return api.put(settings, {
    data: { settings: Object.entries(patch).map(([key, value]) => ({ key, value })) },
  });
}

async function readPrivacy(response: APIResponse) {
  const body = await json(response, 200, "Read publication privacy settings");
  const rows = new Map<string, unknown>(
    body.settings.map(({ key, value }: { key: string; value: unknown }) => [key, value]),
  );
  return {
    enabled: rows.get("is_private"),
    accessCode: rows.get("password"),
    feedHash: rows.get("public_hash"),
  };
}

function privateCache(response: APIResponse) {
  expect(response.headers()["cache-control"], "Private response must not be stored").toContain(
    "no-store",
  );
}

async function readerContext(origin: string, session?: APIRequestContext) {
  // Ghost's site-access cookie uses SameSite=None. The standalone HTTP client
  // retains it over the loopback fixture's HTTP connection.
  const api = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { Origin: origin },
    storageState: await session?.storageState(),
  });
  return { api, [Symbol.asyncDispose]: () => api.dispose() };
}

async function inviteEditor(
  owner: APIRequestContext,
  editor: Page,
  origin: string,
  mailUrl: string,
) {
  const { roles } = await json(await owner.get(adminPath + "roles/"), 200, "List staff roles");
  const role = roles.find(({ name }: { name: string }) => name === "Editor");
  assert(role, "Expected Editor role");
  const email = "copy-editor@example.test";
  const invite = await owner.post(adminPath + "invites/", {
    data: { invites: [{ email, role_id: role.id }] },
  });
  expect(invite.status()).toBe(201);
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const link = messages.find((message) => message.to === email)?.invitationLink;
  assert(link && new URL(link).origin === origin, "Expected a local staff invite");
  const token = decodeURIComponent(new URL(link).pathname.split("/")[3]);
  const password = randomUUID();
  const accept = await editor.request.post(adminPath + "authentication/invitation/", {
    data: { invitation: [{ token, email, name: "Copy Editor", password }] },
  });
  expect(accept.status()).toBe(200);
  await staffLogin(editor, email, password);
}

test("Private publications require an access code for site navigation and discussion reads", async () => {
  await withMemberPublication(
    async ({ page: owner, origin, password, openViewer, mailUrl }) => {
      const admin = owner.request;
      const postId = await setupDiscussion(owner, origin, password);
      await setMode(owner, "all");
      const member = await openViewer();
      await signInReader(member, owner, mailUrl, readerEmail, readerName, 1);
      await using anonymousContext = await readerContext(origin);
      await using outsiderContext = await readerContext(origin);
      await using memberContext = await readerContext(origin, member.request);
      const anonymous = anonymousContext.api;
      const outsider = outsiderContext.api;
      const memberApi = memberContext.api;
      const html = `<p>${opener}</p>`;
      const create = await memberApi.post(membersComments, {
        data: { comments: [{ post_id: postId, html }] },
      });
      const [comment] = (await json(create, 201, "Create the fixture discussion")).comments;
      const direct = membersComments + comment.id + "/";
      const count = membersComments + "counts/?ids=" + postId;
      const thread = membersComments + "post/" + postId + "/";
      const discussion = [count, membersComments, thread, direct, direct + "replies/"];
      const surfaces = ["/", postPath, "/rss/"];
      const returnPath = postPath + "?ref=fixture";
      const manual = { maxRedirects: 0 } as const;

      async function articleReads(api: APIRequestContext, isPrivate: boolean) {
        for (const path of isPrivate ? surfaces.slice(0, 2) : surfaces) {
          for (const warm of [false, true]) {
            const response = await api.get(path, manual);
            expect(response.status(), "Read published content at " + path).toBe(200);
            expect((await response.text()).includes(fixture.title)).toBe(true);
            if (path !== "/") expect((await response.text()).includes(fixture.body)).toBe(true);
            if (isPrivate) {
              privateCache(response);
              if (worker) expect(response.headers()["x-ghostflare-cache"]).not.toBe("HIT");
            }
            if (worker && warm && !isPrivate) {
              expect(response.headers()["x-ghostflare-cache"]).toBe("HIT");
            }
          }
        }
      }

      async function gateReads(api: APIRequestContext) {
        for (let pass = 0; pass < 2; pass++) {
          for (const path of [...surfaces, returnPath, "/unknown/"]) {
            const response = await api.get(path, manual);
            expect(response.status(), "Show the access gate at " + path).toBe(302);
            const redirect = new URL(response.headers().location, origin);
            expect(redirect.origin).toBe(origin);
            expect(redirect.pathname).toBe("/private/");
            expect(redirect.searchParams.get("r")).toBe(path);
            const body = await response.text();
            expect(body.includes(fixture.title) || body.includes(fixture.body)).toBe(false);
          }
        }
      }

      async function discussionReads(api: APIRequestContext, allow: boolean, isPrivate = true) {
        for (const path of discussion) {
          for (let pass = 0; pass < 2; pass++) {
            const response = await api.get(path, manual);
            const body = await json(response, allow ? 200 : 403, "Read the discussion");
            if (isPrivate) privateCache(response);
            if (!allow) {
              expect(body.errors[0]).toMatchObject({
                type: "NoPermissionError",
                message: "Comment browsing is not available",
              });
              const inspected = changed ? (await response.text()) + opener : await response.text();
              expect(inspected.includes(opener), "Denied discussion withholds comment text").toBe(
                false,
              );
            } else if (path === count) {
              expect(body[postId], "Count the actual comment").toBe(1);
              if (!isPrivate) {
                expect(response.headers()["cache-control"], "Public count cache policy").toMatch(
                  /^public, max-age=\d+/,
                );
              }
            } else if (path === direct || path === thread) {
              expect(body.comments).toEqual([expect.objectContaining({ id: comment.id, html })]);
            }
          }
        }
        for (let pass = 0; pass < 2; pass++) {
          const response = await api.head(count, manual);
          expect(response.status(), "HEAD count respects the site's access policy").toBe(
            allow ? 200 : 403,
          );
          if (isPrivate) privateCache(response);
          else expect(response.headers()["cache-control"]).toMatch(/^public, max-age=\d+/);
          expect(await response.text()).toBe("");
        }
      }

      await articleReads(anonymous, false);
      await discussionReads(anonymous, true, false);
      const accessCode = randomUUID();
      const enable = await updateSettings(admin, { is_private: true, password: accessCode });
      expect(enable.status(), "Enable publication privacy").toBe(200);
      const saved = await readPrivacy(await admin.get(settings));
      expect(saved.enabled, "Private mode persists in a new Admin read").toBe(true);
      expect(saved.accessCode === accessCode, "Read back the exact access code").toBe(true);
      assert(typeof saved.feedHash === "string" && /^[a-f0-9]{30}$/.test(saved.feedHash));
      const privateFeed = "/" + saved.feedHash + "/rss/";
      const selected = await readPrivacy(await admin.get(settings + "?group=private"));
      expect(selected.enabled).toBe(true);
      expect(selected.accessCode === accessCode && selected.feedHash === saved.feedHash).toBe(true);
      const invalid = await updateSettings(admin, { is_private: "invalid" });
      const badInput = await json(invalid, 422, "Reject an invalid is_private setting");
      expect(badInput.errors[0]).toMatchObject({
        type: "ValidationError",
        message: "Validation error, cannot edit setting.",
        context: "ValidationError: Validation (isIn) failed for is_private",
        property: null,
      });
      expect((await readPrivacy(await admin.get(settings))).enabled).toBe(true);

      for (const actor of [anonymous, memberApi]) {
        expect((await actor.get(settings)).status()).toBe(403);
        expect((await updateSettings(actor, { is_private: false })).status()).toBe(403);
        expect((await actor.post(regenerate)).status()).toBe(403);
        await gateReads(actor);
        await discussionReads(actor, false);
      }
      const editor = await openViewer();
      await inviteEditor(admin, editor, origin, mailUrl);
      expect((await updateSettings(editor.request, { is_private: false })).status()).toBe(403);
      expect((await editor.request.post(regenerate)).status()).toBe(403);
      const afterDenials = await readPrivacy(await admin.get(settings));
      expect(afterDenials.enabled && afterDenials.accessCode === accessCode).toBe(true);

      const feed = await outsider.get(privateFeed, manual);
      expect(feed.status(), "Recognized private RSS address").toBe(200);
      privateCache(feed);
      expect(feed.headers()["content-type"]).toContain("application/rss+xml");
      expect((await feed.text()).includes(fixture.body)).toBe(true);
      expect(
        (await outsider.get("/rss/", manual)).status(),
        "Private feed request grants no site access",
      ).toBe(302);

      const accessPath = "/private/?r=" + encodeURIComponent(returnPath);
      function enter(api: APIRequestContext, code: string, path = accessPath) {
        return api.post(path, { ...manual, form: { password: code } });
      }
      async function grant(api: APIRequestContext, code: string, path = accessPath) {
        const response = await enter(api, code, path);
        expect(response.status(), "Valid access code grants site access").toBe(302);
        const location = new URL(response.headers().location, origin);
        expect(location.origin + location.pathname + location.search).toBe(origin + returnPath);
      }
      const gate = await anonymous.get(accessPath, manual);
      expect(gate.status()).toBe(200);
      privateCache(gate);
      const form = await gate.text();
      expect(/name=["']password["']/.test(form)).toBe(true);
      expect(form.includes(accessCode), "Gate does not disclose the access code").toBe(false);
      expect(form.includes(fixture.title) || form.includes(fixture.body)).toBe(false);
      const wrong = await enter(anonymous, "wrong-fixture-code");
      expect(wrong.status(), "Wrong access code leaves the gate in place").toBe(200);
      privateCache(wrong);
      expect((await wrong.text()).includes("Incorrect access code")).toBe(true);
      expect((await anonymous.get(returnPath, manual)).status()).toBe(302);

      await grant(anonymous, accessCode);
      await grant(memberApi, accessCode);
      for (const actor of [anonymous, memberApi]) {
        const returned = await actor.get(returnPath, manual);
        expect(returned.status(), "Follow the saved return location").toBe(200);
        privateCache(returned);
        expect((await returned.text()).includes(fixture.body)).toBe(true);
        await articleReads(actor, true);
        await discussionReads(actor, true);
        expect((await actor.get("/rss/", manual)).status(), "Plain RSS stays disabled").toBe(404);
      }
      await gateReads(outsider);
      await discussionReads(outsider, false);

      const rotated = await readPrivacy(
        await admin.post(regenerate, { data: { password: "caller-chosen-code" } }),
      );
      assert(typeof rotated.accessCode === "string" && /^[a-z]+\d{3}$/.test(rotated.accessCode));
      expect(rotated.accessCode !== accessCode && rotated.accessCode !== "caller-chosen-code").toBe(
        true,
      );
      const reread = await readPrivacy(await admin.get(settings));
      expect(reread.accessCode === rotated.accessCode, "Regenerated code persists").toBe(true);
      expect(reread.enabled).toBe(true);
      expect(reread.feedHash === saved.feedHash, "Code rotation preserves the private feed").toBe(
        true,
      );
      for (const actor of [anonymous, memberApi]) {
        await gateReads(actor);
        await discussionReads(actor, false);
      }
      expect((await enter(anonymous, accessCode)).status(), "Retired code is refused").toBe(200);
      await grant(anonymous, rotated.accessCode);
      await articleReads(anonymous, true);
      await discussionReads(anonymous, true);
      const reopen = await updateSettings(admin, { is_private: false });
      expect((await readPrivacy(reopen)).enabled).toBe(false);
      expect((await readPrivacy(await admin.get(settings))).enabled).toBe(false);
      await articleReads(outsider, false);
      await discussionReads(outsider, true, false);
    },
    { port: 2600 },
  );
});
