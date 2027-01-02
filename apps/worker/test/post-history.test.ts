import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import type { Post } from "../src/admin/editor/content";
import { previewText, readHistory } from "../src/admin/editor/post-history";
import { content } from "../../../packages/database/test/content";

const writer = "writer";
const author = { id: writer, name: "Writer" };
const person = { ...author, status: "active", roles: [{ name: "Author" }] };
const draft: Post = {
  id: "current",
  uuid: "private",
  title: "Last",
  visibility: "public",
  status: "draft",
  url: "/draft/",
  updated_at: "saved",
  lexical: content("Latest text").lexical,
  authors: [author],
};
const older = {
  id: "first",
  post_id: draft.id,
  title: "First",
  author,
  lexical: content("Earlier text").lexical,
  post_status: "draft",
  created_at: new Date(100).toISOString(),
  created_at_ts: 100,
};
const latest = {
  ...older,
  id: "last",
  title: draft.title,
  lexical: draft.lexical,
  created_at_ts: 200,
};
const detail = { ...draft, post_revisions: [older, latest] };
const read = () => readHistory(draft, writer, new AbortController().signal);
afterEach(() => vi.unstubAllGlobals());
function serve(versions: object = detail, after: object = person, current: object = draft) {
  let loaded = false;
  const requests = vi.fn(async (url: string, options: RequestInit) => {
    if (options.method !== "GET") throw new Error("Unexpected write");
    if (url === "/ghost/api/admin/users/me/?include=roles")
      return Response.json({ users: [loaded ? after : person] });
    if (
      url ===
      "/ghost/api/admin/posts/current/?formats=lexical&include=post_revisions,post_revisions.author"
    ) {
      loaded = true;
      return Response.json({ posts: [versions] });
    }
    if (url.startsWith("/ghost/api/admin/posts/current/?"))
      return Response.json({ posts: [loaded ? current : draft] });
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", requests);
  return requests;
}

test("Check the writer and saved draft around the private read and show newest first", async () => {
  const requests = serve();
  // Keep only the display name from each private author profile.
  expect(await read()).toEqual(
    [latest, older].map((row) => ({ ...row, author: { name: row.author.name } })),
  );
  expect(requests.mock.calls.map(([, init]) => init.method)).toEqual([
    "GET",
    "GET",
    "GET",
    "GET",
    "GET",
  ]);
});

test.each([
  ["missing relation", draft],
  ["different post", { ...detail, id: "other" }],
  ["replaced draft", { ...detail, updated_at: "new" }],
  ["published post", { ...detail, status: "published" }],
  ["mixed drafts", { ...detail, post_revisions: [{ ...older, post_id: "other" }, latest] }],
  ["non-draft snapshot", { ...detail, post_revisions: [{ ...older, post_status: "published" }] }],
  ["duplicate rows", { ...detail, post_revisions: [latest, latest] }],
])("Do not expose revisions for %s", async (_, response) => {
  serve(response);
  await expect(read()).rejects.toThrow();
});

test.each([
  ["account switch", { ...person, id: "other" }, draft],
  ["lost role", { ...person, roles: [] }, draft],
  ["lost authorship", person, { ...draft, authors: [] }],
  ["concurrent save", person, { ...draft, updated_at: "new" }],
])("Reject %s while reading the private relation", async (_, user, post) => {
  serve(detail, user, post);
  await expect(read()).rejects.toThrow();
});

test("Escape text and reject non-text cards and malformed bodies", () => {
  const inert = "<img src=x onerror=alert(1)>";
  const escaped = "&lt;img src=x onerror=alert(1)&gt;";
  expect(renderToStaticMarkup(previewText(content(inert, 2).lexical))).toBe(
    escaped + "\n\n" + escaped,
  );
  expect(
    previewText(
      JSON.stringify({ root: { type: "root", children: [{ type: "html", html: inert }] } }),
    ),
  ).toBeNull();
  expect(previewText("invalid")).toBeNull();
  expect(previewText(null)).toBeNull();
});

test("Emphasize only the saved runs, preserving breaks and ignoring styles and other marks", () => {
  const paragraph = {
    type: "paragraph",
    children: [
      { type: "text", text: "Read " },
      { type: "extended-text", text: "<first>", format: 1, style: "background:url(/private)" },
      { type: "linebreak" },
      { type: "text", text: "next & last", format: 2 },
      { type: "extended-text", text: ".", format: 4 },
    ],
  };
  const body = (...children: object[]) => JSON.stringify({ root: { type: "root", children } });
  const html = renderToStaticMarkup(
    previewText(body(paragraph, { type: "paragraph", children: [] })),
  );
  expect(html).toBe("Read <strong>&lt;first&gt;</strong>\n<em>next &amp; last</em>.\n\n");
  expect(previewText(body(paragraph, { type: "image", src: "/private" }))).toBeNull();
});
