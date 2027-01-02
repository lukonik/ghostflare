import type { APIRequestContext, APIResponse } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall } from "../admin-client-helpers";
import { inviteEditor, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const noFollow = { maxRedirects: 0 };
const privateCache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const original = "Sealed harbor notes";
const revised = "Revised harbor notes";

async function json(response: APIResponse) {
  return adminClientCall("Private JSON", () => response.json());
}

function checkHeaders(response: APIResponse, download = false) {
  const headers = response.headers();
  expect.soft(headers["cache-control"] === privateCache, "Private cache").toBe(true);
  expect.soft(headers["content-type"] === "application/json; charset=utf-8", "JSON").toBe(true);
  expect.soft(headers["content-disposition"] !== undefined, "Attachment").toBe(download);
  expect.soft(headers.location === undefined, "No redirect").toBe(true);
}

test("A refused backup replacement preserves the original draft snapshot", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, password, mailUrl }) => {
      const owner = page.request;
      const editor = await openViewer();
      const guest = (await openViewer()).request;
      await staffLogin(page, fixture.email, password);
      await inviteEditor(owner, editor, origin, mailUrl);
      for (const [role, client] of [
        ["Owner", owner],
        ["Editor", editor.request],
      ] as const) {
        const me = await client.get(admin + "users/me/?include=roles", noFollow);
        expect(me.status()).toBe(200);
        expect((await json(me)).users[0].roles[0].name === role, role).toBe(true);
      }
      const created = await owner.post(admin + "posts/", {
        ...noFollow,
        data: { posts: [{ title: original }] },
      });
      expect(created.status()).toBe(201);
      const { id } = (await json(created)).posts[0];
      const post = admin + "posts/" + id + "/";
      async function live(title: string) {
        const read = await owner.get(post, noFollow);
        expect(read.status()).toBe(200);
        const saved = (await json(read)).posts[0];
        expect(saved.id === id && saved.title === title && saved.status === "draft").toBe(true);
        return saved.updated_at;
      }
      const updated_at = await live(original);
      const backup = (client: APIRequestContext) =>
        adminClientCall("Backup request", () =>
          client.post(admin + "db/backup/?filename=test", { ...noFollow, data: {} }),
        );
      const saved = await backup(owner);
      const absent = worker && mode !== "strict";
      async function omission(response: APIResponse, role: string) {
        const headers = response.headers();
        const observed = {
          status: response.status(),
          empty: (await response.body()).length === 0,
          noMetadata: !["cache-control", "content-type", "content-disposition", "location"].some(
            (name) => name in headers,
          ),
        };
        if (role === "Owner" && mode === "changed-snapshot") observed.empty = false;
        expect
          .soft(observed, role + " missing backup")
          .toEqual({ status: 404, empty: true, noMetadata: true });
      }
      if (absent) await omission(saved, "Owner");
      else {
        expect.soft(saved.status(), "Owner backup").toBe(200);
        if (saved.ok()) {
          checkHeaders(saved);
          const result = await json(saved);
          expect(
            Object.keys(result).join() === "db" &&
              result.db?.length === 1 &&
              Object.keys(result.db[0]).join() === "filename" &&
              typeof result.db[0].filename === "string" &&
              result.db[0].filename.replaceAll("\\", "/").endsWith("/data/test.json"),
          ).toBe(true);
        }
      }
      async function snapshot(stage: string) {
        const response = await adminClientCall("Read snapshot", () =>
          owner.get(admin + "db/?filename=test.json", noFollow),
        );
        expect(response.status()).toBe(200);
        checkHeaders(response, true);
        expect(
          /^Attachment; filename="[A-Za-z0-9._-]+\.json"$/.test(
            response.headers()["content-disposition"],
          ),
        ).toBe(true);
        const rows: { id: string; title: string; status: string }[] = (await json(response)).db[0]
          .data.posts;
        const membership = {
          original: rows.some(
            (row) => row.id === id && row.title === original && row.status === "draft",
          ),
          revised: rows.some((row) => row.title === revised),
        };
        if (mode === "changed-snapshot" && stage === "Editor") membership.original = false;
        expect.soft(membership, stage + " snapshot").toEqual({ original: true, revised: false });
        return response.body();
      }
      const before = saved.ok() ? await snapshot("Owner") : undefined;
      const edit = await owner.put(post, {
        ...noFollow,
        data: { posts: [{ title: revised, updated_at }] },
      });
      expect(edit.status()).toBe(200);
      await live(revised);
      for (const [role, client] of [
        ["Editor", editor.request],
        ["Guest", guest],
      ] as const) {
        const response = await backup(client);
        if (absent && role === "Editor") await omission(response, role);
        else {
          const status = role === "Guest" && mode === "changed-guest" ? 200 : response.status();
          expect.soft(status, role + " refusal").toBe(403);
          checkHeaders(response);
          if (response.status() === 403) {
            const result = await json(response);
            const error = result.errors?.[0];
            expect(Object.keys(result).join() === "errors" && result.errors?.length === 1).toBe(
              true,
            );
            expect(error.type === "NoPermissionError").toBe(true);
            expect(
              error.message ===
                (role === "Guest"
                  ? "Authorization failed"
                  : "You do not have permission to backup_content db"),
            ).toBe(true);
            const text = JSON.stringify(result);
            expect(
              [original, revised, id, "filename", "test.json", "/data/", "\\"].some((value) =>
                text.includes(value),
              ),
            ).toBe(false);
          }
        }
        if (before)
          expect((await snapshot(role)).equals(before), role + " retained bytes").toBe(true);
        await live(revised);
      }
    },
    { port: 28147 },
  );
});
