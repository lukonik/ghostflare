import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const require = createRequire(import.meta.url);
const GhostAdminAPI = require("@tryghost/admin-api");
const GhostContentAPI = require("@tryghost/content-api");
const integrations = admin + "integrations/";
const posts = admin + "posts/";
const members = admin + "members/";
const invites = admin + "invites/";
const users = admin + "users/";
const me = users + "me/?include=roles";
const personalKey = users + "me/token/";
const writerEmail = "token-writer@example.test";

type Post = { id: string; title: string; status: string; authors: { id: string }[] };
type ApiKey = {
  id: string;
  type: string;
  secret: string;
  user_id: string | null;
  integration_id: string | null;
};
type Integration = { id: string; name: string; api_keys: ApiKey[] };
type Role = { id: string; name: string };
type KeyAction = {
  resource_id: string;
  resource_type: string;
  event: string;
  actor_type: string;
  actor_id: string;
  actor?: { id: string };
};

async function readRefreshes(manager: APIRequestContext, key: ApiKey, ownerId: string) {
  const query = new URLSearchParams({ filter: `resource_id:'${key.id}'`, include: "actor" });
  const response = await manager.get(admin + "actions/?" + query, { maxRedirects: 0 });
  const headers = response.headers();
  const body = await response.json().catch(() => null);
  const actions: KeyAction[] | undefined = Array.isArray(body?.actions) ? body.actions : undefined;
  const refreshes = actions?.filter((action) => action?.event === "refreshed");
  return {
    status: response.status(),
    privateCache: /(?:^|,)\s*private\s*(?:,|$)/i.test(headers["cache-control"] ?? ""),
    json: headers["content-type"]?.startsWith("application/json") ?? false,
    scoped: actions?.every(
      (action) => action?.resource_type === "api_key" && action.resource_id === key.id,
    ),
    count: refreshes?.length,
    attributed: refreshes?.every(
      (action) =>
        action.actor_type === "user" && action.actor_id === ownerId && action.actor?.id === ownerId,
    ),
  };
}

async function checked(response: APIResponse | Response, status: number, label: string) {
  expect(typeof response.status === "number" ? response.status : response.status(), label).toBe(
    status,
  );
  if (status === 204) return;
  try {
    return await response.json();
  } catch {
    throw new Error(label + " returned invalid JSON");
  }
}

function keySecret(key: ApiKey, kind: "admin" | "content") {
  const idMatches = /^[a-f0-9]{24}$/.test(key.id);
  const expectedSecret = kind === "content" ? /^[a-f0-9]{26}$/ : /^[a-f0-9]{64}$/;
  const secret = key.integration_id && kind === "admin" ? key.secret.split(":")[1] : key.secret;
  if (key.integration_id && kind === "admin") {
    assert(key.secret === `${key.id}:${secret}`, "Integration credential includes its key ID");
  }
  assert(idMatches && expectedSecret.test(secret), `Expected Ghost ${kind} key format`);
  return secret;
}

// The official client signs normal requests. Sign controlled validation cases
// locally so their claims and signing key can be varied independently.
function credential(
  key: ApiKey,
  options: { keyId?: string | null; claims?: object; secret?: Buffer } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const kid = options.keyId === null ? undefined : (options.keyId ?? key.id);
  const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encoded({ alg: "HS256", typ: "JWT", kid });
  const payload = encoded({ aud: "/admin/", iat: now, exp: now + 240, ...options.claims });
  const hex = keySecret(key, key.type === "content" ? "content" : "admin");
  const signature = createHmac("sha256", options.secret ?? Buffer.from(hex, "hex"))
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `Ghost ${header}.${payload}.${signature}`;
}

async function tokenRequest(
  origin: string,
  path: string,
  authorization?: string,
  init?: RequestInit,
) {
  const headers = new Headers(init?.headers);
  headers.set("Accept-Version", "v6.0");
  if (authorization) headers.set("Authorization", authorization);
  try {
    // This client has no session cookie jar or Origin header.
    return await fetch(origin + path, {
      ...init,
      headers,
      redirect: "manual",
      credentials: "omit",
    });
  } catch {
    throw new Error("Admin token request failed to reach the disposable publication");
  }
}

async function denial(
  response: Response | APIResponse,
  label: string,
  status: number,
  type: string,
  expected: { code?: string | null; message?: string } = {},
) {
  const result = await checked(response, status, label);
  expect(result.errors?.length, label).toBe(1);
  const error = result.errors[0];
  expect(error.type === type, label + " error type").toBe(true);
  if ("code" in expected) expect(error.code === expected.code, label + " error code").toBe(true);
  if (expected.message) expect(error.message === expected.message, label + " message").toBe(true);
  if (response instanceof Response) {
    expect(response.headers.get("content-type"), label).toContain("application/json");
    expect(response.headers.get("cache-control"), label).toContain("private");
    expect(response.headers.has("x-cache-invalidate"), label).toBe(false);
  }
}

async function createDraft(origin: string, key: ApiKey, title: string, authorId: string) {
  let article: Post;
  try {
    const api = new GhostAdminAPI({
      url: origin,
      key: `${key.id}:${keySecret(key, "admin")}`,
      version: "v6.0",
    });
    const draft = key.user_id ? { title, authors: [{ id: key.user_id }] } : { title };
    article = await api.posts.add(draft, { include: "authors" });
  } catch (error) {
    // Axios errors include the Authorization header and request configuration.
    const { response, name } = error as { response?: { status?: number }; name?: string };
    const kind = name && /^[a-z]+Error$/i.test(name) ? name : "transport error";
    throw new Error(`${title}: Ghost Admin client failed (${response?.status ?? kind})`);
  }
  expect({
    title: article.title,
    status: article.status,
    authors: article.authors.map((a) => a.id),
  }).toEqual({ title, status: "draft", authors: [authorId] });
  return article.id;
}

async function signIn(api: APIRequestContext, username: string, password: string) {
  let response: APIResponse;
  try {
    response = await api.post(admin + "session/", { data: { username, password } });
  } catch {
    throw new Error("Could not reach the staff session API");
  }
  expect(response.status(), "Create a staff session").toBe(201);
}

function findRole(roles: Role[], name: string) {
  const role = roles.find((candidate) => candidate.name === name);
  assert(role, `Missing ${name} role`);
  return role.id;
}

test("Publication-issued integration credentials authorize their API scopes and stop working after rotation or deletion", async () => {
  await withMemberPublication(
    async ({ page, origin, owner, password, mailUrl }) => {
      const manager = page.request;
      const send = (path: string, authorization?: string, init?: RequestInit) =>
        tokenRequest(origin, path, authorization, init);
      await signIn(manager, fixture.email, password);
      const name = "Timetable integration";
      const created = await manager.post(integrations, { data: { integrations: [{ name }] } });
      const newIntegration: Integration = (await checked(created, 201, "Create integration"))
        .integrations[0];
      const path = integrations + newIntegration.id + "/";
      expect(new URL(created.headers().location, origin).pathname).toBe(path);
      expect(newIntegration.name).toBe(name);
      expect(newIntegration.api_keys.map((key) => key.type).sort()).toEqual(["admin", "content"]);

      function integrationKey(integration: Integration, type: "admin" | "content") {
        const key = integration.api_keys.find((candidate) => candidate.type === type);
        assert(key, `Expected an integration ${type} key`);
        expect(key.integration_id === integration.id && key.user_id === null).toBe(true);
        keySecret(key, type);
        return key;
      }

      const key = integrationKey(newIntegration, "admin");
      const contentKey = integrationKey(newIntegration, "content");
      const title = "Integration timetable draft";
      const id = await createDraft(origin, key, title, owner.id);
      const post = posts + id + "/";
      const original = credential(key);
      await denial(
        await send(admin + "slugs/post/integration-timetable-draft/" + id + "/", original),
        "An integration cannot request editor slug suggestions",
        403,
        "NoPermissionError",
        { message: "API tokens do not have permission to access this endpoint" },
      );
      await checked(
        await manager.put(users + owner.id + "/", { data: { users: [{ slug: "token" }] } }),
        200,
        "Set a staff slug that also names a credential route",
      );
      const profileBySlug = users + "slug/token/";
      for (const response of [
        await manager.get(profileBySlug),
        await send(profileBySlug, original),
      ]) {
        const profile = await checked(response, 200, "Token slug resolves to a profile");
        expect(profile.users[0].id).toBe(owner.id);
        expect("apiKey" in profile).toBe(false);
      }
      const details = await checked(await manager.get(path), 200, "Read integration metadata");
      expect("api_keys" in details.integrations[0]).toBe(false);
      const edit = await checked(
        await manager.put(path, { data: { integrations: [{ description: "Runs daily" }] } }),
        200,
        "Edit metadata without replacing the credentials",
      );
      expect(edit.integrations[0].description).toBe("Runs daily");
      expect(integrationKey(edit.integrations[0], "admin").secret === key.secret).toBe(true);
      const read = await checked(await send(post, original), 200, "Read integration draft");
      expect(read.posts[0]).toMatchObject({ id, title, status: "draft" });
      for (const version of ["v2", "v3", "v4", "canary"]) {
        const legacy = post.replace("/api/admin/", `/api/${version}/admin/`);
        const scoped = credential(key, { claims: { aud: `/${version}/admin/` } });
        const response = await send(legacy, scoped);
        const row = await checked(response, 200, `${version} scoped token`);
        expect(row.posts[0].id).toBe(id);
        expect(response.headers.get("Deprecation")).toBe(
          `version="${version === "canary" ? "v4" : version}"`,
        );
        expect(response.headers.get("Link")).toBe(`<${origin}${post}>; rel="latest-version"`);
        await denial(
          await send(legacy, original),
          `${version} requires a scoped audience`,
          401,
          "UnauthorizedError",
          { code: "INVALID_JWT" },
        );
      }
      expect(
        (await checked(await send(users, original), 200, "Integration lists users")).users.some(
          (user: { id: string }) => user.id === owner.id,
        ),
      ).toBe(true);
      await denial(
        await send(me, original),
        "An integration has no staff identity",
        404,
        "NotFoundError",
      );

      const blocked = "API tokens do not have permission to access this endpoint";
      await denial(
        await send(personalKey, original),
        "An integration cannot obtain a staff key",
        500,
        "InternalServerError",
        { code: "UNEXPECTED_ERROR" },
      );
      await denial(
        await send(admin + "settings/", original, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: [{ key: "title", value: "Unexpected title" }] }),
        }),
        "Integration cannot edit settings",
        403,
        "NoPermissionError",
        { message: blocked },
      );
      expect(
        (await checked(await manager.get(admin + "site/"), 200, "Original title")).site.title,
      ).toBe(fixture.site);
      for (const [path, label] of [
        [integrations, "browse integrations"],
        [invites, "browse invites"],
        [admin + "stats/top-content/", "read staff traffic reports"],
      ]) {
        await denial(
          await send(path, original),
          `Integration cannot ${label}`,
          403,
          "NoPermissionError",
          {
            message: blocked,
          },
        );
      }

      const { roles }: { roles: Role[] } = await checked(
        await send(admin + "roles/?permissions=assign", original),
        200,
        "Integration reads roles for invitation",
      );
      const authorEmail = "integration-author@example.test";
      expect(roles.map((role) => role.name).sort()).toEqual(
        [
          "Administrator",
          "Author",
          "Contributor",
          "Editor",
          "Super Editor",
          "Admin Integration",
          "DB Backup Integration",
          "Scheduler Integration",
          "Self-Serve Migration Integration",
        ].sort(),
      );
      const administratorEmail = "integration-admin@example.test";
      const invite = (role: string, email: string) =>
        send(invites, original, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ invites: [{ email, role_id: findRole(roles, role) }] }),
        });
      const invited = await invite("Author", authorEmail);
      const accepted = (await checked(invited, 201, "Integration may invite an Author")).invites[0];
      expect(accepted.email === authorEmail && accepted.role_id === findRole(roles, "Author")).toBe(
        true,
      );
      expect(new URL(invited.headers.get("location") ?? "", origin).pathname).toBe(
        invites + accepted.id + "/",
      );
      await denial(
        await invite("Administrator", administratorEmail),
        "Integration cannot invite an Administrator",
        403,
        "NoPermissionError",
      );
      const savedInvites = (await checked(await manager.get(invites), 200, "Read invites as Owner"))
        .invites;
      expect(savedInvites.map((pending: { email: string }) => pending.email)).toEqual([
        authorEmail,
      ]);
      const delivered: { to: string; invitationLink?: string }[] = await (
        await fetch(mailUrl)
      ).json();
      expect(
        delivered.filter((message) => message.invitationLink).map((message) => message.to),
      ).toEqual([authorEmail]);

      const malformedCases: [string, string, number, string][] = [
        ["Scheme without token", "Ghost", 401, "INVALID_AUTH_HEADER"],
        ["Malformed token", "Ghost invalid", 400, "INVALID_JWT"],
        ["Missing key ID", credential(key, { keyId: null }), 400, "MISSING_ADMIN_API_KID"],
        [
          "Unknown key ID",
          credential(key, { keyId: randomBytes(12).toString("hex") }),
          401,
          "UNKNOWN_ADMIN_API_KEY",
        ],
        ["Wrong audience", credential(key, { claims: { aud: "/content/" } }), 401, "INVALID_JWT"],
        [
          "Future not-before",
          credential(key, { claims: { nbf: Math.floor(Date.now() / 1000) + 3600 } }),
          401,
          "INVALID_JWT",
        ],
        [
          "Expired token",
          credential(key, { claims: { exp: Math.floor(Date.now() / 1000) - 3600 } }),
          401,
          "INVALID_JWT",
        ],
        [
          "Token issued more than five minutes ago",
          credential(key, { claims: { iat: Math.floor(Date.now() / 1000) - 3600 } }),
          401,
          "INVALID_JWT",
        ],
        ["Wrong signing key", credential(key, { secret: randomBytes(32) }), 401, "INVALID_JWT"],
        ["Content key presented to Admin", credential(contentKey), 401, "INVALID_API_KEY_TYPE"],
      ];
      for (const [label, authorization, status, code] of malformedCases) {
        await denial(
          await send(posts, authorization),
          label,
          status,
          status === 400 ? "BadRequestError" : "UnauthorizedError",
          { code },
        );
      }
      await denial(await send(post), "No token or session", 403, "NoPermissionError");

      try {
        const content = new GhostContentAPI({
          url: origin,
          key: contentKey.secret,
          version: "v6.0",
        });
        await content.posts.browse({ limit: 1 });
      } catch {
        throw new Error("Integration Content key could not read public posts");
      }

      await denial(
        await send("/ghost/api/content/posts/?key=" + contentKey.secret + "&key=other"),
        "Repeated Content credentials are ambiguous",
        400,
        "BadRequestError",
        { code: "INVALID_REQUEST" },
      );
      await denial(
        await send("/ghost/api/content/pages?key=" + keySecret(key, "admin")),
        "An Admin credential cannot authorize a Content redirect",
        401,
        "UnauthorizedError",
        { code: "INVALID_API_KEY_TYPE" },
      );
      const refresh = path + `api_key/${key.id}/refresh/`;
      const actor = (await checked(await manager.get(me, { maxRedirects: 0 }), 200, "Acting staff"))
        .users[0];
      expect(actor.id === owner.id && actor.roles.some((role: Role) => role.name === "Owner")).toBe(
        true,
      );
      const beforeAdmin = await readRefreshes(manager, key, actor.id);
      const beforeContent = await readRefreshes(manager, contentKey, actor.id);
      expect(
        (
          await manager.post(refresh, {
            data: { integrations: [{ id: newIntegration.id }] },
            maxRedirects: 0,
          })
        ).status(),
        "Refresh integration key",
      ).toBe(200);
      const saved: Integration = (
        await checked(
          await manager.get(path + "?include=api_keys"),
          200,
          "Read refreshed integration",
        )
      ).integrations[0];
      const rotated = integrationKey(saved, "admin");
      const afterAdmin = await readRefreshes(manager, key, actor.id);
      const afterContent = await readRefreshes(manager, contentKey, actor.id);
      expect(
        rotated.id === key.id && rotated.secret !== key.secret,
        "Rotation preserves the key ID and replaces its secret",
      ).toBe(true);
      expect(
        integrationKey(saved, "content").id === contentKey.id &&
          integrationKey(saved, "content").secret === contentKey.secret,
        "Refresh preserves the other key",
      ).toBe(true);
      await denial(
        await send(post, original),
        "Previous integration JWT after refresh",
        401,
        "UnauthorizedError",
        { code: "INVALID_JWT" },
      );
      const replacement = credential(rotated);
      expect(
        (await checked(await send(post, replacement), 200, "Replacement integration JWT")).posts[0]
          .id,
      ).toBe(id);
      await checked(await manager.delete(path), 204, "Delete integration");
      await denial(await manager.get(path), "Deleted integration is missing", 404, "NotFoundError");
      await denial(
        await send(post, replacement),
        "Deleted integration JWT",
        401,
        "UnauthorizedError",
        { code: "UNKNOWN_ADMIN_API_KEY" },
      );
      await denial(
        await send("/ghost/api/content/posts/?limit=1&key=" + contentKey.secret),
        "Deleted integration Content key",
        401,
        "UnauthorizedError",
        { code: "UNKNOWN_CONTENT_API_KEY" },
      );
      expect(
        (
          await checked(
            await manager.get(post),
            200,
            "Owner reads the original draft after integration deletion",
          )
        ).posts[0].title,
      ).toBe(title);

      // Compare after revocation so an unavailable audit route cannot mask credential checks.
      const adminCopy = { ...afterAdmin };
      const siblingCopy = { ...afterContent };
      // If a list is unavailable, perturb only its observed HTTP status.
      if (import.meta.env.MODE === "changed-actor") {
        if (adminCopy.attributed === undefined) adminCopy.status = 503;
        else adminCopy.attributed = false;
      }
      if (import.meta.env.MODE === "changed-sibling") {
        if (siblingCopy.count === undefined) siblingCopy.status = 503;
        else siblingCopy.count = 1;
      }
      expect(adminCopy.status, "Admin actions status across refresh").toBe(beforeAdmin.status);
      expect(siblingCopy.status, "Content actions status across refresh").toBe(
        beforeContent.status,
      );
      const unchanged = {
        status: 200,
        privateCache: true,
        json: true,
        scoped: true,
        count: 0,
        attributed: true,
      };
      // A missing route supplies no list, count or actor. Strict mode keeps all four comparisons.
      const unavailable = {
        status: 404,
        privateCache: false,
        json: false,
        scoped: undefined,
        count: undefined,
        attributed: undefined,
      };
      const missing = worker && import.meta.env.MODE !== "strict";
      const baseline = missing ? unavailable : unchanged;
      expect.soft(beforeAdmin, "Admin key actions before refresh").toStrictEqual(baseline);
      expect.soft(beforeContent, "Content key actions before refresh").toStrictEqual(baseline);
      expect
        .soft(adminCopy, "Admin key refresh by the Owner")
        .toStrictEqual(missing ? unavailable : { ...unchanged, count: 1 });
      expect.soft(siblingCopy, "Content key actions after Admin refresh").toStrictEqual(baseline);
    },
    { port: 2530 },
  );
});

test("Staff credentials use the current user's role and enforce the staff-token blocklist", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, owner, password }) => {
      const manager = page.request;
      const writer = (await openViewer()).request;
      const send = (path: string, authorization: string, init?: RequestInit) =>
        tokenRequest(origin, path, authorization, init);
      await signIn(manager, fixture.email, password);
      const { roles }: { roles: Role[] } = await checked(
        await manager.get(admin + "roles/"),
        200,
        "List roles",
      );
      await checked(
        await manager.post(invites, {
          data: { invites: [{ email: writerEmail, role_id: findRole(roles, "Author") }] },
        }),
        201,
        "Invite the writer",
      );
      const messages: { to: string; invitationLink?: string }[] = await (
        await fetch(mailUrl)
      ).json();
      const href = messages.find((message) => message.to === writerEmail)?.invitationLink;
      assert(href && new URL(href).origin === origin, "Expected a loopback staff invitation");
      const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
      const writerPassword = randomUUID();
      let accepted: APIResponse;
      try {
        accepted = await writer.post(admin + "authentication/invitation/", {
          data: {
            invitation: [
              { token, name: "Timetable writer", email: writerEmail, password: writerPassword },
            ],
          },
        });
      } catch {
        throw new Error("Could not reach the invitation acceptance API");
      }
      await checked(accepted, 200, "Accept the writer invitation");
      await signIn(writer, writerEmail, writerPassword);
      const identity = (await checked(await writer.get(me), 200, "Read writer identity")).users[0];
      const staffKey = async (session: APIRequestContext, userId: string, rotate = false) => {
        const response = rotate ? await session.put(personalKey) : await session.get(personalKey);
        const key: ApiKey = (
          await checked(response, 200, rotate ? "Rotate personal key" : "Read personal key")
        ).apiKey;
        expect(key.type === "admin" && key.user_id === userId && key.integration_id === null).toBe(
          true,
        );
        keySecret(key, "admin");
        return key;
      };
      await denial(
        await manager.get(users + identity.id + "/token/"),
        "Owner cannot read another user's key",
        403,
        "NoPermissionError",
        {
          message: "You do not have permission to perform this action",
        },
      );
      const key = await staffKey(writer, identity.id);
      const original = credential(key);
      async function assertIdentity(authorization: string, role: string) {
        const {
          users: [actor],
        } = await checked(await send(me, authorization), 200, `Token acts as ${role}`);
        expect(actor).toMatchObject({
          id: identity.id,
          email: writerEmail,
          roles: [{ name: role }],
        });
      }
      await assertIdentity(original, "Author");
      await denial(
        await send(integrations, original),
        "Author cannot browse credentials",
        403,
        "NoPermissionError",
      );
      const editTitle = (value: string) =>
        send(admin + "settings/", original, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: [{ key: "title", value }] }),
        });
      await denial(
        await editTitle("Unexpected title"),
        "Author cannot edit settings",
        403,
        "NoPermissionError",
      );
      const draftId = await createDraft(origin, key, "Staff timetable draft", identity.id);
      const suggestion = await send(
        admin + "slugs/post/staff-timetable-draft/" + draftId + "/",
        original,
      );
      expect(await checked(suggestion, 200, "An Author can reuse their draft slug")).toEqual({
        slugs: [{ slug: "staff-timetable-draft" }],
      });
      const readFromOwner = await manager
        .get(me, { headers: { Authorization: original } })
        .catch(() => {
          throw new Error("Could not compare a staff token with an independent session cookie");
        });
      expect(
        (await checked(readFromOwner, 200, "Token identity takes precedence over cookie")).users[0]
          .id,
      ).toBe(identity.id);
      await denial(
        await send(members, original),
        "Author cannot browse members",
        403,
        "NoPermissionError",
      );

      const changeRole = async (name: string) => {
        const response = await manager.put(users + identity.id + "/", {
          data: { users: [{ roles: [{ id: findRole(roles, name) }] }] },
        });
        await checked(response, 200, `Assign ${name}`);
        await assertIdentity(original, name);
      };
      await changeRole("Administrator");
      await checked(await editTitle("Updated by staff"), 200, "Administrator edits settings");
      const issued = await checked(
        await send(integrations, original, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ integrations: [{ name: "Morning edition" }] }),
        }),
        201,
        "Administrator creates an integration",
      );
      const metadataPath = integrations + issued.integrations[0].id + "/?include=api_keys";
      const details = await checked(
        await send(metadataPath, original),
        200,
        "Administrator reads keys",
      );
      expect(details.integrations[0].api_keys.length).toBe(2);
      expect(
        (
          await checked(
            await send(members, original),
            200,
            "Promoted staff token can browse members",
          )
        ).members,
      ).toEqual([]);
      await changeRole("Editor");
      await denial(
        await send(metadataPath, original),
        "Editor cannot read keys after demotion",
        403,
        "NoPermissionError",
      );
      await denial(
        await editTitle("Unexpected title"),
        "Editor cannot edit settings after demotion",
        403,
        "NoPermissionError",
      );
      expect(
        (
          await checked(
            await manager.get(admin + "site/"),
            200,
            "Only the authorized change persisted",
          )
        ).site.title,
      ).toBe("Updated by staff");
      const invalidWithCookie = await manager.get(me, {
        headers: { Authorization: "Ghost invalid" },
      });
      await denial(
        invalidWithCookie,
        "A bad token cannot fall back to the owner's cookie",
        400,
        "BadRequestError",
        { code: "INVALID_JWT" },
      );
      const deniedMembers = await send(members, original);
      await denial(
        deniedMembers,
        "Demoted staff token cannot browse members",
        403,
        "NoPermissionError",
      );
      const copy = { status: deniedMembers.status };
      if (import.meta.env.MODE === "changed") copy.status = 200;
      expect(copy.status, "Demoted staff token member-directory status").toBe(403);

      const ownerKey = credential(await staffKey(manager, owner.id));
      await denial(
        await send(
          "/ghost/api/v4/admin/users/owner/",
          credential(await staffKey(manager, owner.id), { claims: { aud: "/v4/admin/" } }),
          { method: "PUT" },
        ),
        "Staff token blocklist also applies to versioned clients",
        403,
        "NoPermissionError",
        { message: "Staff tokens are not allowed to access this endpoint" },
      );
      await checked(await send(invites, ownerKey), 200, "Owner staff token can browse invites");
      for (const [method, path] of [
        ["DELETE", "db"],
        ["PUT", "users/owner"],
        ["POST", "authentication/reset"],
      ]) {
        const mixedCase = path.replace(
          /(^|\/)([a-z])/g,
          (_, prefix, character) => prefix + character.toUpperCase(),
        );
        for (const variant of [path, path + "/", mixedCase]) {
          await denial(
            await send(admin + variant, ownerKey, { method }),
            `Staff token blocklist: ${method} ${variant}`,
            403,
            "NoPermissionError",
            {
              message: "Staff tokens are not allowed to access this endpoint",
            },
          );
        }
      }
      expect(
        (await checked(await manager.get(me), 200, "Owner remains assigned")).users[0].id,
      ).toBe(owner.id);
      expect(
        (await checked(await send(posts + draftId + "/", original), 200, "Draft remains readable"))
          .posts[0].title,
      ).toBe("Staff timetable draft");

      const rotated = await staffKey(writer, identity.id, true);
      expect(
        rotated.id === key.id && rotated.secret !== key.secret,
        "Rotation preserves the key ID and replaces its secret",
      ).toBe(true);
      await denial(
        await send(me, original),
        "Previous staff JWT after refresh",
        401,
        "UnauthorizedError",
        { code: "INVALID_JWT" },
      );
      const replacement = credential(rotated);
      await assertIdentity(replacement, "Editor");
      expect(
        (await writer.delete(admin + "session/")).status(),
        "End the issuing browser session",
      ).toBe(204);
      await denial(await writer.get(me), "Browser session ended", 403, "NoPermissionError");
      await assertIdentity(replacement, "Editor");
    },
    { port: 2530 },
  );
});
