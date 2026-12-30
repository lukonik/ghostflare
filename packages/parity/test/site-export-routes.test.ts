import { crc32 } from "node:zlib";
import { unzipSync } from "fflate";
import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteEditor, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const download = "exports/download/?components=";
const routes = "settings/routes/yaml/";
const mode = import.meta.env.MODE;
// The routes YAML and authenticated export requests still fall through.
// Use --mode strict to compare each of them with Ghost instead.
const missing = worker && mode !== "strict";

async function missingEndpoint(response: APIResponse, label: string, status = response.status()) {
  expect
    .soft(
      {
        status,
        type: response.headers()["content-type"],
        disposition: response.headers()["content-disposition"],
        bytes: (await response.body()).length,
      },
      label,
    )
    .toEqual({ status: 404, type: undefined, disposition: undefined, bytes: 0 });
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
      await staffLogin(page, fixture.email, password);
      await inviteEditor(owner, writer, origin, mailUrl);
      const me = await (await editor.get(admin + "users/me/?include=roles")).json();
      expect(me.users[0].roles).toEqual([expect.objectContaining({ name: "Editor" })]);
      const draft = await owner.post(admin + "posts/", {
        data: { posts: [{ title: fixture.title }] },
      });
      expect(draft.status()).toBe(201);
      const post = admin + "posts/" + (await draft.json()).posts[0].id + "/";
      async function snapshot(stage: string) {
        const saved = await owner.get(post);
        expect(saved.status()).toBe(200);
        const draft = (await saved.json()).posts[0];
        expect(draft).toMatchObject({ title: fixture.title, status: "draft" });
        async function downloadYaml(path: string) {
          const response = await owner.get(admin + path, { maxRedirects: 0 });
          if (path !== routes) {
            expect(response.status(), stage + path).toBe(200);
            expect(response.headers()["content-disposition"]).toBe(
              'Attachment; filename="redirects.yaml"',
            );
            expect(await response.body()).toEqual(
              Buffer.from(
                "# See https://docs.ghost.org/themes/routing/#redirects\n301: {}\n302: {}\n",
              ),
            );
          } else if (missing) await missingEndpoint(response, stage + path);
          else expect.soft(response.status(), stage + path).toBe(200);
          return response.body();
        }
        return {
          post: draft,
          routes: await downloadYaml(routes),
          redirects: await downloadYaml("redirects/download/"),
        };
      }
      const before = await snapshot("Before ");
      for (const [label, client, selection, status] of [
        ["Empty", owner, "", 422],
        ["Guest", guest, "routes", 403],
        ["Editor", editor, "routes", 403],
      ] as const) {
        const response = await client.get(admin + download + selection, { maxRedirects: 0 });
        const observed = mode === "changed-denial" && label === "Editor" ? 200 : response.status();
        if (missing && label !== "Guest") {
          await missingEndpoint(response, label, observed);
          continue;
        }
        expect
          .soft(
            {
              status: observed,
              type: response.headers()["content-type"],
              disposition: response.headers()["content-disposition"],
              zip: (await response.body()).includes(Buffer.from("PK\x03\x04")),
            },
            label,
          )
          .toEqual({
            status,
            type: expect.stringMatching(/^application\/json/),
            disposition: undefined,
            zip: false,
          });
        if (response.status() === status)
          expect((await response.json()).errors[0].type).toBe(
            status === 422 ? "ValidationError" : "NoPermissionError",
          );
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
      expect.soft(abandoned.status, "Abandoned").toBe(missing ? 404 : 200);
      for (const query of ["routes", "routes&components=routes"]) {
        const response = await owner.get(admin + download + query, { maxRedirects: 0 });
        const status = response.status();
        const changed = mode === "changed-archive" && query === "routes";
        if (missing) {
          await missingEndpoint(response, query, changed ? 410 : status);
          continue;
        }
        expect
          .soft(
            {
              status,
              type: response.headers()["content-type"],
              disposition: response.headers()["content-disposition"],
            },
            query,
          )
          .toEqual({
            status: 200,
            type: expect.stringMatching(/^application\/zip/),
            disposition: expect.stringMatching(
              /^Attachment; filename="[A-Za-z0-9._-]*ghost\.export\.\d{4}-\d{2}-\d{2}\.zip"$/,
            ),
          });
        if (status !== 200) continue;
        const files = entries(await response.body());
        expect(Object.keys(files).sort()).toEqual(["redirects.yaml", "routes.yaml"]);
        const observed: typeof files = changed
          ? { ...files, "routes.yaml": Buffer.from("Changed") }
          : files;
        expect
          .soft(Buffer.from(observed["routes.yaml"]), query + " routes.yaml")
          .toEqual(before.routes);
        expect.soft(Buffer.from(observed["redirects.yaml"])).toEqual(before.redirects);
      }
      expect(await snapshot("After ")).toEqual(before);
    },
    { port: 28176 },
  );
});
