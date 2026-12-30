import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import { singlePostFixture } from "../publication";

const fields = [
  "id",
  "uuid",
  "title",
  "slug",
  "url",
  "status",
  "published_at",
  "visibility",
] as const;
type Entry = Pick<AdminPost, (typeof fields)[number]>;

function compareIndex(label: string, posts: Entry[], expected: AdminPost[]) {
  expect.soft(posts.length, label + " post count").toBe(expected.length);
  for (const post of expected) {
    const matches = posts.filter((item) => item.id === post.id);
    const description = label + " " + post.title;
    expect.soft(matches.length, description + " membership").toBe(1);
    if (matches.length !== 1) continue;
    const row = matches[0];
    expect
      .soft(Object.keys(row).sort(), description + " selected fields")
      .toEqual([...fields].sort());
    for (const field of fields) {
      expect
        .soft(Object.hasOwn(post, field) && row[field] === post[field], description + " " + field)
        .toBe(true);
    }
  }
}

test("Admin post search separates staff sessions from guests", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, owner, origin, mailUrl }) => {
      const staff = page.request;
      const login = await adminClientCall("Owner sign-in", () =>
        staff.post(admin + "session/", {
          data: { username: fixture.email, password },
        }),
      );
      expect(login.status()).toBe(201);
      await singlePostFixture(staff, origin);
      const author = await openViewer();
      const writer = await inviteAuthor(page, author, mailUrl, origin);
      const guest = await openViewer();

      async function seed(authorId: string, title: string, status: string) {
        const {
          posts: [saved],
        } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
          staff.post(admin + "posts/", {
            data: { posts: [{ title, status, authors: [{ id: authorId }] }] },
          }),
        );
        expect(saved.title === title && saved.status === status, title).toBe(true);
        const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Read " + title, 200, () =>
          staff.get(admin + "posts/" + saved.id + "/"),
        );
        expect(
          posts.length === 1 &&
            posts[0].id === saved.id &&
            posts[0].title === title &&
            posts[0].status === status &&
            posts[0].authors.length === 1 &&
            posts[0].authors[0].id === authorId,
          title + " ordinary read",
        ).toBe(true);
        return posts[0];
      }

      const own = await seed(writer.id, "Harbor notebook", "draft");
      const other = await seed(owner.id, "Captains log", "draft");
      const published = await seed(owner.id, "Open crossings", "published");
      const {
        pages: [island],
      } = await checkedAdminJson<{ pages: AdminPost[] }>("Create the page", 201, () =>
        staff.post(admin + "pages/", {
          data: { pages: [{ title: "Island map", status: "published" }] },
        }),
      );
      expect(island.title === "Island map" && island.status === "published" && !!island.id).toBe(
        true,
      );
      const pageRead = await checkedAdminJson<{ pages: AdminPost[] }>("Read the page", 200, () =>
        staff.get(admin + "pages/" + island.id + "/"),
      );
      expect(
        pageRead.pages.length === 1 &&
          pageRead.pages[0].id === island.id &&
          pageRead.pages[0].status === "published" &&
          pageRead.pages[0].title === island.title,
        "Published page ordinary read",
      ).toBe(true);

      // Ghost includes both drafts even for the Author. Compare the index to
      // ordinary reads without putting private URLs or identifiers in failures.
      const expectedPosts = [own, other, published];
      for (const [label, client] of [
        ["Owner", staff],
        ["Author", author.request],
        ["Guest", guest.request],
        ["Owner again", staff],
      ] as const) {
        const response = await adminClientCall(label + " search", () =>
          client.get(admin + "search-index/posts/", { maxRedirects: 0 }),
        );
        const anonymous = label === "Guest";
        const headers = response.headers();
        expect.soft(response.status(), label + " status").toBe(anonymous ? 403 : 200);
        expect
          .soft(headers["content-type"], label + " content type")
          .toBe("application/json; charset=utf-8");
        expect
          .soft(headers["cache-control"], label + " cache")
          .toBe(
            "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0",
          );
        if (!headers["content-type"]?.includes("application/json")) continue;
        const result = await adminClientCall(label + " search JSON", () => response.json());
        if (anonymous) {
          expect.soft(Object.keys(result), "Guest refusal").toEqual(["errors"]);
          expect.soft(result.errors?.length, "Guest error count").toBe(1);
          expect
            .soft(Object.keys(result.errors?.[0] ?? {}).sort(), "Guest error fields")
            .toEqual(
              [
                "message",
                "context",
                "type",
                "details",
                "property",
                "help",
                "code",
                "id",
                "ghostErrorCode",
              ].sort(),
            );
          expect.soft(result.errors?.[0]?.type, "Guest permission").toBe("NoPermissionError");
          const body = JSON.stringify(result);
          expect
            .soft(
              [own, other, published, island].some((item) =>
                [item.id, item.title, item.slug, item.uuid].some(
                  (value) => value && body.includes(value),
                ),
              ),
              "Guest post or page disclosure",
            )
            .toBe(false);
          continue;
        }
        expect.soft(Object.keys(result), label + " envelope").toEqual(["posts"]);
        expect.soft(Array.isArray(result.posts), label + " post index").toBe(true);
        if (!Array.isArray(result.posts)) continue;
        expect
          .soft(
            result.posts.some((post: Entry) => post.id === island.id),
            label + " page in post index",
          )
          .toBe(false);
        compareIndex(label, result.posts, expectedPosts);
      }
    },
    { port: 28270 },
  );
});
