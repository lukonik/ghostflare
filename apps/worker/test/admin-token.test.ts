import { randomBytes } from "node:crypto";
import { addIntegration, deleteIntegration, staffToken } from "@ghostflare/database";
import { SignJWT, type JWTPayload } from "jose";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import {
  databaseRuntime,
  migratePosts,
  type TestDatabase,
} from "../../../packages/database/test/d1";
import { authenticateAdminToken } from "../src/auth/admin-token";

const runtime = databaseRuntime();
let DB: TestDatabase;
type Key = { id?: string; secret: string };

beforeAll(async () => {
  DB = await runtime.getD1Database("DB");
  await migratePosts(DB);
});
afterEach(() => vi.useRealTimers());
afterAll(() => runtime.dispose());

async function sign(key: Key, claims: JWTPayload = {}, alg = "HS256") {
  const secret = key.secret.split(":").at(-1)!;
  const value = await new SignJWT({ aud: "/admin/", iat: Math.floor(Date.now() / 1000), ...claims })
    .setProtectedHeader({ typ: "JWT", kid: key.id, alg })
    .sign(Buffer.from(secret, "hex"));
  return "Ghost " + value;
}

function authenticate(authorization?: string, path = "posts/", method = "GET") {
  const headers = new Headers({
    Cookie: "ghost-admin-api-session=unrelated",
    Origin: "https://other.example.test",
  });
  if (authorization) headers.set("Authorization", authorization);
  const request = new Request("https://publication.example.test/ghost/api/admin/" + path, {
    method,
    headers,
  });
  return authenticateAdminToken(request, { DB });
}

async function refusal(
  result: Awaited<ReturnType<typeof authenticate>>,
  status: number,
  code: string | null,
  message?: string,
) {
  if (!(result instanceof Response)) throw new Error("Expected the credential to be refused");
  expect(result.status).toBe(status);
  expect(result.headers.get("Cache-Control")).toContain("private");
  expect(result.headers.has("Set-Cookie")).toBe(false);
  const { errors } = await result.json();
  expect(errors).toHaveLength(1);
  expect(errors[0].code).toBe(code);
  if (message) expect(errors[0].message).toBe(message);
}

test("only an absent credential falls through to cookies and URL tokens are ignored", async () => {
  expect(await authenticate(undefined, "posts/?token=ignored")).toBeUndefined();
  for (const header of ["Ghost", "Ghost  invalid", "Bearer invalid"])
    await refusal(await authenticate(header), 401, "INVALID_AUTH_HEADER");
  for (const header of ["Ghost broken", "Ghost x.y.z", "Ghost x.y.z.a.b"])
    await refusal(await authenticate(header), 400, "INVALID_JWT");
  const secret = randomBytes(32).toString("hex");
  await refusal(await authenticate(await sign({ secret })), 400, "MISSING_ADMIN_API_KID");
  const unknown = await sign({ id: "unknown", secret });
  await refusal(await authenticate(unknown), 401, "UNKNOWN_ADMIN_API_KEY");
});

test("Ghost validates HS256, the Admin audience and an exclusive five minute lifetime", async () => {
  const key = (await staffToken(DB, "owner"))!;
  const now = Math.floor(Date.now() / 1000);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now * 1000);
  const accepted = await sign(key, { aud: ["/content/", "/v4/admin/"], nbf: now, iat: now - 299 });
  expect(await authenticate(accepted.replace("Ghost", "gHoSt"))).toMatchObject({
    kind: "staff",
    user: { id: "owner", role: "Owner" },
  });
  const invalid: [JWTPayload, string][] = [
    [{ exp: now }, "jwt expired"],
    [{ nbf: now + 1 }, "jwt not active"],
    [{ iat: undefined }, "iat required when maxAge is specified"],
    [{ iat: now - 300, exp: now + 90 }, "maxAge exceeded"],
    [{ aud: "/content/" }, "jwt audience invalid. expected: " + /\/?admin\/?$/],
  ];
  for (const [claims, reason] of invalid)
    await refusal(
      await authenticate(await sign(key, claims)),
      401,
      "INVALID_JWT",
      "Invalid token: " + reason,
    );
  const otherAlgorithm = await sign(key, {}, "HS384");
  await refusal(
    await authenticate(otherAlgorithm),
    401,
    "INVALID_JWT",
    "Invalid token: invalid algorithm",
  );
  const wrongSecret = await sign({ ...key, secret: randomBytes(32).toString("hex") });
  await refusal(
    await authenticate(wrongSecret),
    401,
    "INVALID_JWT",
    "Invalid token: invalid signature",
  );
});

test("only authenticated staff activity updates last seen, at most once per hour", async () => {
  const key = (await staffToken(DB, "guest"))!;
  const lastSeen = () =>
    DB.prepare("SELECT last_seen FROM staff_user WHERE id = 'guest'").first("last_seen");
  const now = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  await refusal(await authenticate(await sign(key, { exp: 0 })), 401, "INVALID_JWT");
  expect(await lastSeen()).toBeNull();
  await authenticate(await sign(key));
  expect(await lastSeen()).toBe(now);
  vi.setSystemTime(now + 3_599_999);
  await authenticate(await sign(key));
  expect(await lastSeen()).toBe(now);
  vi.setSystemTime(now + 3_600_000);
  await authenticate(await sign(key));
  expect(await lastSeen()).toBe(now + 3_600_000);
});

test("a staff credential uses the current role and stops working on rotation or suspension", async () => {
  const token = await sign((await staffToken(DB, "writer"))!);
  for (const role of ["Author", "Administrator", "Editor", "Super Editor", "Contributor"]) {
    await DB.prepare("UPDATE staff_user SET role = ? WHERE id = 'writer'").bind(role).run();
    expect(await authenticate(token, "users/me/")).toMatchObject({
      kind: "staff",
      user: { id: "writer", role },
    });
  }
  await refusal(
    await authenticate(token, "db/"),
    403,
    null,
    "You do not have permission to export_content db",
  );
  const replacement = await sign((await staffToken(DB, "writer", true))!);
  await refusal(await authenticate(token), 401, "INVALID_JWT", "Invalid token: invalid signature");
  expect(await authenticate(replacement)).toMatchObject({ kind: "staff" });
  await DB.prepare("UPDATE staff_user SET status = 'inactive' WHERE id = 'writer'").run();
  await refusal(await authenticate(replacement), 401, "UNKNOWN_ADMIN_API_KEY");
});

test("staff token restrictions apply to owners regardless of URL casing or trailing slash", async () => {
  const token = await sign((await staffToken(DB, "owner"))!);
  for (const [method, path] of [
    ["DELETE", "db"],
    ["PUT", "users/owner"],
    ["POST", "authentication/reset"],
  ]) {
    for (const route of [path, path + "/", path.toUpperCase(), path.toUpperCase() + "/?query=1"])
      await refusal(
        await authenticate(token, route, method),
        403,
        null,
        "Staff tokens are not allowed to access this endpoint",
      );
  }
  expect(await authenticate(token, "db/")).toMatchObject({ kind: "staff" });
});

test("an integration uses its own method grants and never resolves a staff identity or key", async () => {
  const integration = (await addIntegration(DB, "owner", { name: "Calendar" }))!;
  const key = integration.api_keys.find((entry) => entry.type === "admin")!;
  const content = integration.api_keys.find((entry) => entry.type === "content")!;
  const token = await sign(key);
  await refusal(await authenticate(await sign(content)), 401, "INVALID_API_KEY_TYPE");
  for (const [method, path] of [
    ["GET", "users/"],
    ["GET", "users/slug/token/"],
    ["GET", "roles/"],
    ["GET", "settings/"],
    ["POST", "posts/"],
    ["PUT", "pages/id/"],
    ["DELETE", "tags/id/"],
    ["POST", "images/upload/"],
    ["PUT", "themes/example/activate/"],
    ["POST", "invites/"],
    ["GET", "members/"],
  ]) {
    expect(await authenticate(token, path, method)).toEqual({
      kind: "integration",
      integrationId: integration.id,
      keyId: key.id,
    });
  }
  for (const [method, path] of [
    ["GET", "integrations/"],
    ["GET", "invites/"],
    ["PUT", "settings/"],
    ["PUT", "users/owner/"],
    ["PUT", "media/thumbnail/upload/"],
    ["GET", "themes/"],
    ["GET", "tinybird/token/"],
    ["GET", "stats/"],
    ["DELETE", "session/"],
    ["DELETE", "comments/id/"],
    ["PATCH", "posts/id/"],
    ["GET", "unlisted/?god_mode=true"],
  ]) {
    await refusal(
      await authenticate(token, path, method),
      403,
      null,
      "API tokens do not have permission to access this endpoint",
    );
  }
  await refusal(
    await authenticate(token, "db/"),
    403,
    null,
    "You do not have permission to export_content db",
  );
  for (const path of ["users/me/", "users/%6De/"])
    await refusal(await authenticate(token, path), 404, null);
  for (const path of ["users/me/token/", "users/owner/token/"])
    await refusal(await authenticate(token, path), 500, "UNEXPECTED_ERROR");
  await deleteIntegration(DB, "owner", integration.id);
  await refusal(await authenticate(token), 401, "UNKNOWN_ADMIN_API_KEY");
});
