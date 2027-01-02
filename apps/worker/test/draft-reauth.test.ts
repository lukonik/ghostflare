import { afterEach, expect, test, vi } from "vitest";
import { AdminError } from "../src/admin/api";
import type { Post } from "../src/admin/editor/content";
import { confirmDraftWriter, expiredSession } from "../src/admin/editor/use-draft";

const draft: Post = {
  id: "post",
  uuid: "private",
  title: "Private draft",
  lexical: null,
  visibility: "public",
  url: "/draft/",
  status: "draft",
  updated_at: "original",
  authors: [{ id: "writer", name: "Writer" }],
};
const editor = { id: "writer", status: "active", roles: [{ name: "Editor" }] };

afterEach(() => vi.unstubAllGlobals());

test("Only a lost staff session can offer sign-in", () => {
  expect(expiredSession(new AdminError("Authorization failed", 403))).toBe(true);
  expect(expiredSession(new AdminError("Unauthorized", 401))).toBe(true);
  expect(expiredSession(new AdminError("Permission error, cannot edit post.", 403))).toBe(false);
  expect(
    expiredSession(
      new AdminError("User must verify session to login.", 403, "2FA_NEW_DEVICE_DETECTED"),
    ),
  ).toBe(false);
  expect(expiredSession(new AdminError("Authorization failed", 422))).toBe(false);
  expect(expiredSession(new Error("Authorization failed"))).toBe(false);
});

function responses(current: object, post: object = draft) {
  const request = vi.fn(async (url: string, _init: RequestInit) => {
    if (url === "/ghost/api/admin/users/me/?include=roles")
      return Response.json({ users: [current] });
    if (url.startsWith("/ghost/api/admin/posts/post/?")) return Response.json({ posts: [post] });
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", request);
  return request;
}

test("Check the writer and actual draft without replacing the saved revision", async () => {
  const request = responses(editor);
  await confirmDraftWriter(draft, editor.id);
  expect(request).toHaveBeenCalledTimes(2);
  for (const [, init] of request.mock.calls) expect(init.method).toBe("GET");
});

test("An expired or pending session cannot authorize the held save", async () => {
  const request = vi.fn(async () =>
    Response.json({ errors: [{ message: "Authorization failed" }] }, { status: 403 }),
  );
  vi.stubGlobal("fetch", request);
  await expect(confirmDraftWriter(draft, editor.id)).rejects.toMatchObject({ status: 403 });
  expect(request).toHaveBeenCalledTimes(1);
});

test.each([
  ["a different Editor", { ...editor, id: "other" }],
  ["a suspended writer", { ...editor, status: "inactive" }],
  ["a missing role", { ...editor, roles: [] }],
  ["an unknown role", { ...editor, roles: [{ name: "Unknown" }] }],
])("Reject %s before accessing the draft", async (_, person) => {
  const request = responses(person);
  await expect(confirmDraftWriter(draft, editor.id)).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});

test.each([
  ["revision", { updated_at: "changed" }],
  ["publication", { status: "published" }],
  ["scheduled publication", { status: "scheduled" }],
  ["another draft", { id: "other" }],
  ["lost authorship", { authors: [{ id: "other" }] }],
])("Reject %s on recovery", async (_, change) => {
  responses({ ...editor, roles: [{ name: "Author" }] }, { ...draft, ...change });
  await expect(confirmDraftWriter(draft, editor.id)).rejects.toThrow();
});
