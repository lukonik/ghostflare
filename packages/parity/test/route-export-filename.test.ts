import { unzipSync } from "fflate";
import type { APIRequestContext, APIResponse } from "playwright";
import { expect, test } from "vitest";
import { inviteEditor } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const download = admin + "exports/download/?components=routes";
const settings = admin + "settings/";
const noFollow = { maxRedirects: 0 };
const privateCache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const stages = [
  ["Original", fixture.site, "ferry-journal"],
  ["Chinese", "你好世界", "ni-hao-shi-jie"],
  ["Accented", "Café Été", "cafe-ete"],
  ["Mixed", "Café 你好世界 Harbor", "cafe-ni-hao-shi-jie-harbor"],
  ["Restored", fixture.site, "ferry-journal"],
] as const;

// Keep the exact date and suffix checks even on the two known Worker differences.
function prefix(stage: string, slug: string) {
  if (worker && import.meta.env.MODE !== "strict") {
    if (stage === "Chinese") return "";
    if (stage === "Mixed") return "cafe-harbor.";
  }
  return slug + ".";
}

function headers(response: APIResponse, type: string, zip = false) {
  expect(response.headers()["content-type"]).toBe(type);
  expect(response.headers()["cache-control"]).toBe(
    zip ? privateCache + ", no-transform" : privateCache,
  );
  expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
}

async function denied(client: APIRequestContext, role: "Guest" | "Editor") {
  const response = await client.get(download, noFollow);
  expect(response.status(), role).toBe(403);
  headers(response, "application/json; charset=utf-8");
  expect(response.headers()["content-disposition"]).toBeUndefined();
  const body = await response.text();
  for (const marker of ["PK\x03\x04", "permalink:", "redirects.yaml"])
    expect(body.includes(marker), role).toBe(false);
  const payload = JSON.parse(body);
  expect(payload.errors).toMatchObject([
    {
      type: "NoPermissionError",
      message:
        role === "Guest"
          ? "Authorization failed"
          : "You do not have permission to export_content db",
    },
  ]);
  const visible = JSON.stringify([response.headers(), payload]);
  for (const [, title, prefix] of stages) {
    expect(visible, role).not.toContain(title);
    expect(visible, role).not.toContain(prefix);
  }
}

async function active(owner: APIRequestContext, path: string, name: string) {
  const response = await owner.get(admin + path, noFollow);
  expect(response.status()).toBe(200);
  headers(response, "application/yaml; charset=utf-8");
  expect(response.headers()["content-disposition"]).toBe('Attachment; filename="' + name + '"');
  const bytes = await response.body();
  expect(bytes.length).toBeGreaterThan(0);
  return bytes;
}

test("Routing ZIP follows the saved publication title and UTC day", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password }) => {
      const owner = page.request;
      const login = await owner.post(admin + "session/", {
        ...noFollow,
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      const writer = await openViewer();
      const guest = (await openViewer()).request;
      await inviteEditor(owner, writer, origin, mailUrl);
      const me = await writer.request.get(admin + "users/me/?include=roles", noFollow);
      expect((await me.json()).users[0].roles).toMatchObject([{ name: "Editor" }]);

      for (const [stage, title, slug] of stages) {
        if (stage !== "Original") {
          const saved = await owner.put(settings, {
            ...noFollow,
            data: { settings: [{ key: "title", value: title }] },
          });
          expect(saved.status(), stage).toBe(200);
        }
        const read = await owner.get(settings, noFollow);
        expect(read.status(), stage).toBe(200);
        const rows = (await read.json()).settings.filter(
          (row: { key: string }) => row.key === "title",
        );
        expect(rows, stage).toMatchObject([{ value: title }]);
        await denied(writer.request, "Editor");
        await denied(guest, "Guest");
        const routes = await active(owner, "settings/routes/yaml/", "routes.yaml");
        const redirects = await active(owner, "redirects/download/", "redirects.yaml");

        const start = new Date().toISOString().slice(0, 10);
        const response = await owner.get(download, noFollow);
        const end = new Date().toISOString().slice(0, 10);
        expect(response.status(), stage).toBe(200);
        headers(response, "application/zip", true);
        // A local request can straddle UTC midnight. Accept either observed day.
        const names = [start, end].map(
          (day) => `Attachment; filename="${prefix(stage, slug)}ghost.export.${day}.zip"`,
        );
        let disposition = response.headers()["content-disposition"];
        if (import.meta.env.MODE === "changed-filename" && stage === "Original")
          disposition = disposition.replace("ferry-journal", "changed");
        expect.soft(names, stage + " filename").toContain(disposition);

        // Like the routing export control, require a classic ZIP without a comment.
        // A filename map alone could silently collapse duplicate entries.
        const zip = await response.body();
        const directoryEnd = zip.length - 22;
        expect(zip.readUInt32LE(directoryEnd)).toBe(0x06054b50);
        expect(zip.readUInt16LE(directoryEnd + 10)).toBe(2);
        const files = unzipSync(zip);
        expect(Object.keys(files).sort(), stage).toEqual(["redirects.yaml", "routes.yaml"]);
        const copy = Buffer.from(files["routes.yaml"]);
        if (import.meta.env.MODE === "changed-archive" && stage === "Original") copy[0] ^= 1;
        expect.soft(copy, stage + " routes.yaml").toEqual(routes);
        expect(Buffer.from(files["redirects.yaml"]), stage).toEqual(redirects);
      }
    },
    { port: 28186 },
  );
});
