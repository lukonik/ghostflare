import { createRequire } from "node:module";
import { crc32 } from "node:zlib";
import { unzipSync } from "fflate";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { adminIntegration } from "../admin-client-helpers";
import { inviteEditor } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const download = "exports/download/?components=";
const routes = "settings/routes/yaml/";
const mode = import.meta.env.MODE;
const noFollow = { maxRedirects: 0 };
const privateCache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const defaultYaml =
  "routes:\n\ncollections:\n  /:\n    permalink: /{slug}/\n    template: index\n\ntaxonomies:\n  tag: /tag/{slug}/\n  author: /author/{slug}/\n";
const replacement = "302:\n  ^/old/([a-z]+)$: /archive/$1/\n";
const token: (credential: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);

function checkCache(response: APIResponse, label: string, zip = false) {
  expect(response.headers()["cache-control"], label).toBe(
    zip ? privateCache + ", no-transform" : privateCache,
  );
  expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
}

async function attachment(
  response: APIResponse,
  name: "routes" | "redirects",
  source: string,
  label: string,
) {
  checkCache(response, label);
  expect(response.status(), label).toBe(200);
  expect(response.headers()["content-type"], label).toBe("application/yaml; charset=utf-8");
  expect(response.headers()["content-disposition"], label).toBe(
    'Attachment; filename="' + name + '.yaml"',
  );
  const bytes = await response.body();
  expect(bytes, label + " " + name + ".yaml").toEqual(Buffer.from(source));
  return bytes;
}

async function error(response: APIResponse, status: number, label: string, invalid = false) {
  checkCache(response, label);
  const observed =
    mode === "changed-denial" && label === "Initial Editor" ? 200 : response.status();
  expect.soft(observed, label).toBe(status);
  expect(response.headers()["content-type"], label).toBe("application/json; charset=utf-8");
  expect(response.headers()["content-disposition"], label).toBeUndefined();
  const content = await response.body();
  for (const marker of ["PK\x03\x04", "permalink:", "^/old/"])
    expect(content.includes(Buffer.from(marker)), label).toBe(false);
  const { errors } = await response.json();
  expect(errors[0].type, label).toBe(status === 422 ? "ValidationError" : "NoPermissionError");
  const message =
    status === 422
      ? invalid
        ? "Validation (AllowedValues) failed for components"
        : "No export components selected"
      : label.includes("Guest")
        ? "Authorization failed"
        : label.includes("Integration")
          ? "API tokens do not have permission to access this endpoint"
          : "You do not have permission to export_content db";
  expect(errors[0].message, label).toBe(message);
}

async function archive(
  response: APIResponse,
  expected: { routes: Buffer; redirects: Buffer },
  label: string,
) {
  checkCache(response, label, true);
  expect(response.status(), label).toBe(200);
  expect(response.headers()["content-type"], label).toBe("application/zip");
  expect(response.headers()["content-disposition"], label).toMatch(
    /^Attachment; filename="ferry-journal\.ghost\.export\.\d{4}-\d{2}-\d{2}\.zip"$/,
  );
  const files = entries(await response.body());
  expect(Object.keys(files).sort(), label).toEqual(["redirects.yaml", "routes.yaml"]);
  const copy = Buffer.from(files["routes.yaml"]);
  if (mode === "changed-archive" && label === "Initial routes") copy[0] = 0;
  expect.soft(copy, label + " routes.yaml").toEqual(expected.routes);
  expect(Buffer.from(files["redirects.yaml"]), label + " redirects.yaml").toEqual(
    expected.redirects,
  );
}

async function checkRoles(
  owner: APIRequestContext,
  staff: APIRequestContext,
  guest: APIRequestContext,
  origin: string,
  adminKey: string,
) {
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
  async function check(client: APIRequestContext, role: string) {
    const read = await client.get(admin + routes, noFollow);
    if (role === "Guest") await error(read, 403, "Guest YAML");
    else await attachment(read, "routes", defaultYaml, role);
    const exportFile = await client.get(admin + download + "routes", noFollow);
    const allowed = role === "Owner" || role === "Administrator";
    if (allowed)
      await archive(
        exportFile,
        { routes: Buffer.from(defaultYaml), redirects: Buffer.from(replacement) },
        role,
      );
    else await error(exportFile, 403, role + " export");
    await error(await client.get(admin + download, noFollow), allowed ? 422 : 403, role + " empty");
  }
  async function signed(credential: string, role: string) {
    const api = await request.newContext({
      baseURL: origin,
      extraHTTPHeaders: { Authorization: "Ghost " + token(credential, "/admin/") },
    });
    try {
      await check(api, role);
    } finally {
      await api.dispose();
    }
  }
  await check(guest, "Guest");
  await signed(await personal(owner), "Owner");
  await signed(adminKey, "Integration");
  for (const name of ["Editor", "Super Editor", "Author", "Contributor", "Administrator"]) {
    if (name !== "Editor") {
      const role = roles.find((role: { name: string }) => role.name === name);
      const update = await owner.put(admin + "users/" + id + "/", {
        data: { users: [{ roles: [role.id] }] },
      });
      expect(update.status(), name).toBe(200);
    }
    expect((await identity()).roles).toMatchObject([{ name }]);
    await check(staff, name);
    await signed(key, name);
  }
}
function entries(zip: Buffer) {
  // These two tiny files use a classic ZIP central directory without a comment.
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  expect(zip.readUInt16LE(end + 10)).toBe(2);
  let offset = zip.readUInt32LE(end + 16);
  const files = unzipSync(zip);
  for (let i = 0; i < 2; i++) {
    expect(zip.readUInt32LE(offset)).toBe(0x02014b50);
    const length = zip.readUInt16LE(offset + 28);
    const name = zip.toString("utf8", offset + 46, offset + 46 + length);
    expect(files[name].length).toBe(zip.readUInt32LE(offset + 24));
    expect(crc32(files[name])).toBe(zip.readUInt32LE(offset + 16));
    offset += 46 + length + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  expect(offset).toBe(end);
  return files;
}

test("Routes-only site export and duplicate component", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, password, mailUrl }) => {
      const owner = page.request;
      const writer = await openViewer();
      const editor = writer.request;
      const guest = (await openViewer()).request;
      const { adminKey } = await adminIntegration(page, origin, password, "Routing");
      await inviteEditor(owner, writer, origin, mailUrl);
      const me = await (await editor.get(admin + "users/me/?include=roles")).json();
      expect(me.users[0].roles).toEqual([expect.objectContaining({ name: "Editor" })]);
      const draft = await owner.post(admin + "posts/", {
        data: { posts: [{ title: fixture.title }] },
      });
      expect(draft.status()).toBe(201);
      const post = admin + "posts/" + (await draft.json()).posts[0].id + "/";
      async function round(stage: string, expectedRedirects: string) {
        async function snapshot(label: string) {
          const saved = await owner.get(post);
          expect(saved.status()).toBe(200);
          const draft = (await saved.json()).posts[0];
          expect(draft).toMatchObject({ title: fixture.title, status: "draft" });
          return {
            post: draft,
            routes: await attachment(
              await owner.get(admin + routes, noFollow),
              "routes",
              defaultYaml,
              label,
            ),
            redirects: await attachment(
              await owner.get(admin + "redirects/download/", noFollow),
              "redirects",
              expectedRedirects,
              label,
            ),
          };
        }
        const before = await snapshot(stage + " before");
        for (const [label, client, selection, status] of [
          ["Empty", owner, "", 422],
          ["Guest", guest, "routes", 403],
          ["Editor", editor, "routes", 403],
        ] as const) {
          const response = await client.get(admin + download + selection, noFollow);
          await error(response, status, stage + " " + label);
        }
        const url = origin + admin + download + "routes";
        const cookies = (await page.context().cookies(url))
          .map((c) => c.name + "=" + c.value)
          .join("; ");
        const abandoned = await fetch(url, {
          headers: { cookie: cookies, origin },
          redirect: "manual",
        });
        // The tiny ZIP may already be buffered. This only abandons the client read.
        assert(abandoned.body);
        await abandoned.body.cancel();
        expect(abandoned.status, stage + " abandoned").toBe(200);
        for (const query of ["routes", "routes&components=routes"]) {
          const response = await owner.get(admin + download + query, noFollow);
          const label = stage + " " + query;
          await archive(response, before, label);
        }
        expect(await snapshot(stage + " after")).toEqual(before);
        return before.post;
      }
      const original = await round(
        "Initial",
        "# See https://docs.ghost.org/themes/routing/#redirects\n301: {}\n302: {}\n",
      );
      const multipart = new FormData();
      multipart.set(
        "redirects",
        new File(["# replacement\n" + replacement], "redirects.yaml", { type: "application/yaml" }),
      );
      const upload = await owner.post(admin + "redirects/upload/", { ...noFollow, multipart });
      expect(upload.status()).toBe(200);
      expect(await round("Replaced", replacement)).toEqual(original);
      await checkRoles(owner, editor, guest, origin, adminKey);
      for (const query of [
        "media",
        "routes,media",
        "routes&components=media",
        "routes&components=",
      ]) {
        await error(await owner.get(admin + download + query, noFollow), 422, query, true);
      }
      for (const query of ["routes,routes", "%20Routes%20"]) {
        await archive(
          await owner.get(admin + download + query, noFollow),
          { routes: Buffer.from(defaultYaml), redirects: Buffer.from(replacement) },
          query,
        );
      }
    },
    { port: 28176 },
  );
});
