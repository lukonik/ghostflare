import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { request, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { adminIntegration } from "../admin-client-helpers";
import { inviteEditor } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication } from "../member-helpers";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const admin = "/ghost/api/admin/";
const download = admin + "redirects/download/";
const yaml = "302:\n  ^/old/([a-z]+)$: /archive/$1/\n";
const original = "# temporary archive links\n" + yaml;
const noFollow = { maxRedirects: 0 };
const mode = import.meta.env.MODE;
const worker = process.env.PARITY_WORKER === "1";
const privateCache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const token: (credential: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);

function upload(api: APIRequestContext, source: string, name = "redirects.yaml", extra?: string) {
  const multipart = new FormData();
  const file = new File([source], name, { type: "application/yaml" });
  multipart.append("redirects", file);
  if (extra) multipart.append(extra, file);
  return api.post(admin + "redirects/upload/", { ...noFollow, multipart });
}

async function checkRules(owner: APIRequestContext, guest: APIRequestContext, phase: string) {
  const response = await owner.get(download, noFollow);
  const alterDownload = mode === "changed-download" && phase === "Reopened";
  expect.soft(response.status(), phase + " download").toBe(200);
  if (response.ok()) {
    expect.soft(response.headers()["cache-control"]).toBe(privateCache);
    expect.soft(response.headers()["x-cache-invalidate"]).toBeUndefined();
    expect.soft(response.headers()["content-type"]).toBe("application/yaml; charset=utf-8");
    expect
      .soft(response.headers()["content-disposition"])
      .toBe('Attachment; filename="redirects.yaml"');
    const bytes = await response.body();
    expect.soft(bytes.equals(Buffer.from(original)), "Upload comment removed").toBe(false);
    const copy = Buffer.from(bytes);
    if (alterDownload) copy[0] = 0;
    expect.soft(copy, phase + " serialized bytes").toEqual(Buffer.from(yaml));
  }
  const redirect = await guest.get("/old/blue", noFollow);
  const result = { status: redirect.status(), location: redirect.headers().location };
  if (mode === "changed" && phase === "Reopened") result.location = "/archive/red/";
  expect.soft(result, phase + " capture").toEqual({ status: 302, location: "/archive/blue/" });
  expect.soft(redirect.headers()["cache-control"]).toBe("public, max-age=0");
  expect.soft((await guest.get("/", noFollow)).status(), phase + " home").toBe(200);
  const unrelated = await guest.get("/old/blue2/", noFollow);
  let status = unrelated.status();
  if (mode === "changed-nonmatch" && phase === "Reopened") status = 302;
  expect.soft(status, phase + " nonmatch").toBe(404);
}

test("Owner redirect uploads survive malformed YAML and reopening", async () => {
  const site = worker
    ? await workerPublication({}, false, false, false, true)
    : disposableGhost(28440);
  const options = { baseURL: site.origin, extraHTTPHeaders: { Origin: site.origin } };
  let owner: APIRequestContext | undefined;
  let guest: APIRequestContext | undefined;
  try {
    if ("start" in site) site.start();
    owner = await request.newContext(options);
    guest = await request.newContext(options);
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    const setup = await owner.post(admin + "authentication/setup/", {
      data: { setup: [{ blogTitle, name, email, password }] },
    });
    expect(setup.status()).toBe(201);
    const login = await owner.post(admin + "session/", { data: { username: email, password } });
    expect(login.status()).toBe(201);

    expect.soft((await guest.get(download, noFollow)).status(), "Guest download").toBe(403);
    const initial = await owner.get(download, noFollow);
    expect(initial.status()).toBe(200);
    expect(await initial.body()).toEqual(
      Buffer.from("# See https://docs.ghost.org/themes/routing/#redirects\n301: {}\n302: {}\n"),
    );
    const accepted = await upload(owner, original);
    let uploadStatus = accepted.status();
    if (mode === "changed-status") uploadStatus = 400;
    expect.soft(uploadStatus, "Owner upload").toBe(200);
    expect.soft(accepted.headers()["cache-control"]).toBe(privateCache);
    expect.soft(accepted.headers()["x-cache-invalidate"]).toBe("/*");
    if (accepted.ok()) expect.soft(await accepted.json()).toEqual({});
    await checkRules(owner, guest, "Uploaded");
    const denied = await upload(guest, original.replace("archive", "denied"));
    expect.soft(denied.status(), "Guest upload").toBe(403);
    expect.soft(denied.headers()["x-cache-invalidate"]).toBeUndefined();
    await checkRules(owner, guest, "Repeated");

    const refused = await upload(owner, "302:\n  /broken: [\n");
    expect.soft(refused.status(), "Malformed YAML").toBe(400);
    expect.soft(refused.headers()["x-cache-invalidate"]).toBeUndefined();
    if (refused.status() === 400) {
      const { errors } = await refused.json();
      expect
        .soft(errors)
        .toMatchObject([
          { type: "BadRequestError", message: expect.stringMatching(/^Could not parse YAML/) },
        ]);
    }
    await checkRules(owner, guest, "After refusal");
    const candidate = yaml.replace("archive", "candidate");
    for (const field of ["other", "redirects"]) {
      const extra = await upload(owner, candidate, "redirects.yaml", field);
      expect(extra.status(), field).toBe(400);
      expect((await extra.json()).errors).toMatchObject([
        { type: "BadRequestError", code: "LIMIT_UNEXPECTED_FILE" },
      ]);
      expect(extra.headers()["x-cache-invalidate"]).toBeUndefined();
      await checkRules(owner, guest, "Extra file in " + field);
    }
    const bare = await upload(owner, candidate, ".yaml");
    expect(bare.status()).toBe(415);
    expect((await bare.json()).errors[0].type).toBe("UnsupportedMediaTypeError");
    expect(bare.headers()["x-cache-invalidate"]).toBeUndefined();
    await checkRules(owner, guest, "Bare extension");

    // Reopen the same publication and restore only the Owner session.
    const state = await owner.storageState();
    await owner.dispose();
    await guest.dispose();
    await site.restart();
    owner = await request.newContext({ ...options, storageState: state });
    guest = await request.newContext(options);
    await checkRules(owner, guest, "Reopened");

    const replacement =
      yaml.replace("archive", "revised") + "  ^/shelf/([a-z]+)$: /book/$1/\n  ^/porch$: /yard/\n";
    expect((await upload(owner, replacement, "redirects.YAML")).status()).toBe(200);
    expect(await (await owner.get(download, noFollow)).body()).toEqual(Buffer.from(replacement));
    for (const [path, location] of [
      ["/old/blue?x=two+words&flag", "/revised/blue/?x=two%20words&flag="],
      ["/shelf/green", "/book/green/"],
      ["/porch", "/yard/"],
    ]) {
      const response = await guest.get(path, noFollow);
      expect([response.status(), response.headers().location], path).toEqual([302, location]);
    }
    const head = await guest.head("/old/blue", noFollow);
    expect([head.status(), head.headers().location, head.headers()["cache-control"]]).toEqual([
      302,
      "/revised/blue/",
      "public, max-age=0",
    ]);
    const ordinary = await guest.get("/old/blue2", noFollow);
    expect([ordinary.status(), ordinary.headers().location]).toEqual([301, "/old/blue2/"]);
    for (const [path, status] of [
      ["/old/blue/", 404],
      ["/p/blue/", 404],
      ["/members/api/member/", 204],
      ["/content/files/missing", 404],
      ["/ghost/api/content/posts/", 403],
      ["/unsubscribe/", 400],
    ] as const)
      expect((await guest.get(path, noFollow)).status(), path).toBe(status);
  } finally {
    try {
      await Promise.all([owner?.dispose(), guest?.dispose()]);
    } finally {
      await site.stop();
    }
  }
});

test("Redirect permissions follow the current staff role and the integration allowlist", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, password, mailUrl }) => {
      const { adminKey } = await adminIntegration(page, origin, password, "Redirects");
      const owner = page.request;
      const editor = await openViewer();
      await inviteEditor(owner, editor, origin, mailUrl);
      const staff = editor.request;
      const paths = admin + "users/me/?include=roles";
      const identity = async () => (await (await staff.get(paths)).json()).users[0];
      const { id } = await identity();
      const { roles } = await (await owner.get(admin + "roles/")).json();
      async function personal(api: APIRequestContext) {
        const result = await api.get(admin + "users/me/token/");
        expect(result.status()).toBe(200);
        const { apiKey } = await result.json();
        return apiKey.id + ":" + apiKey.secret;
      }
      const key = await personal(staff);
      async function check(client: APIRequestContext, allowed: boolean) {
        const expected = allowed ? 200 : 403;
        const read = await client.get(download, noFollow);
        expect(read.status()).toBe(expected);
        const write = await upload(client, allowed ? yaml : yaml.replace("archive", "denied"));
        expect(write.status()).toBe(expected);
        if (!allowed) {
          for (const response of [read, write])
            expect((await response.json()).errors[0].type).toBe("NoPermissionError");
        }
        expect(await (await owner.get(download, noFollow)).text()).toBe(yaml);
      }
      async function signed(credential: string, allowed: boolean) {
        const api = await request.newContext({
          baseURL: origin,
          extraHTTPHeaders: { Authorization: "Ghost " + token(credential, "/admin/") },
        });
        try {
          await check(api, allowed);
        } finally {
          await api.dispose();
        }
      }
      await signed(await personal(owner), true);
      await signed(adminKey, false);
      for (const name of ["Editor", "Super Editor", "Author", "Contributor", "Administrator"]) {
        if (name !== "Editor") {
          const role = roles.find((role: { name: string }) => role.name === name);
          const update = await owner.put(admin + "users/" + id + "/", {
            data: { users: [{ roles: [role.id] }] },
          });
          expect(update.status(), name).toBe(200);
        }
        expect((await identity()).roles).toMatchObject([{ name }]);
        await check(staff, name === "Administrator");
        await signed(key, name === "Administrator");
      }
    },
    { port: 28442 },
  );
});
