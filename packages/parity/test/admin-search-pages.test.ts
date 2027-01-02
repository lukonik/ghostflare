import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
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
  expect.soft(posts.length, label + " page count").toBe(expected.length);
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

test("Admin page search separates staff sessions from guests", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, owner, origin, mailUrl }) => {
      const staff = page.request;
      const login = await adminClientCall("Owner sign-in", () =>
        staff.post(admin + "session/", {
          data: { username: fixture.email, password },
          maxRedirects: 0,
        }),
      );
      expect(login.status()).toBe(201);
      await singlePostFixture(staff, origin);
      if (!worker) {
        const { pages } = await checkedAdminJson<{ pages: AdminPost[] }>("Starter page", 200, () =>
          staff.get(admin + "pages/?filter=slug:about", { maxRedirects: 0 }),
        );
        expect(pages.length === 1 && pages[0].slug === "about").toBe(true);
        const removed = await adminClientCall("Remove starter page", () =>
          staff.delete(admin + "pages/" + pages[0].id + "/", { maxRedirects: 0 }),
        );
        expect(removed.status()).toBe(204);
      }
      const author = await openViewer();
      const writer = await inviteAuthor(page, author, mailUrl, origin);
      const guest = await openViewer();

      const mode = import.meta.env.MODE;
      async function seedPage(title: string, status: string) {
        const {
          pages: [saved],
        } = await checkedAdminJson<{ pages: AdminPost[] }>(title, 201, () =>
          staff.post(admin + "pages/", { data: { pages: [{ title, status }] }, maxRedirects: 0 }),
        );
        expect(saved.title === title && saved.status === status && !!saved.id, title).toBe(true);
        return saved;
      }
      const draft = await seedPage("Private lighthouse", "draft");
      const published = await seedPage("Harbor timetable", "published");
      const {
        posts: [control],
      } = await checkedAdminJson<{ posts: AdminPost[] }>("Post control", 201, () =>
        staff.post(admin + "posts/", {
          data: { posts: [{ title: "Separate bulletin", status: "published" }] },
          maxRedirects: 0,
        }),
      );
      expect(
        control.title === "Separate bulletin" && control.status === "published" && !!control.id,
      ).toBe(true);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Check control", 200, () =>
        staff.get(admin + "posts/" + control.id + "/", { maxRedirects: 0 }),
      );
      expect(
        posts[0].id === control.id &&
          posts[0].title === control.title &&
          posts[0].status === control.status,
      ).toBe(true);
      expect(new Set([draft.id, published.id, control.id]).size).toBe(3);
      const { roles } = await checkedAdminJson<{ roles: { name: string; id: string }[] }>(
        "Editor role",
        200,
        () => staff.get(admin + "roles/?permissions=assign", { maxRedirects: 0 }),
      );
      const editor = roles.find((role) => role.name === "Editor");
      expect(!!editor).toBe(true);
      for (const [label, client] of [
        ["Owner", staff],
        ["Author", author.request],
        ["Editor", author.request],
        ["Guest", guest.request],
        ["Owner again", staff],
      ] as const) {
        if (label === "Editor") {
          await checkedAdminJson("Promote Author", 200, () =>
            staff.put(admin + "users/" + writer.id + "/", {
              data: { users: [{ roles: [{ id: editor!.id }] }] },
              maxRedirects: 0,
            }),
          );
        }
        const anonymous = label === "Guest";
        if (!anonymous) {
          const { users } = await checkedAdminJson<{
            users: { id: string; roles: { name: string }[] }[];
          }>(label + " identity", 200, () =>
            client.get(admin + "users/me/?include=roles", { maxRedirects: 0 }),
          );
          const isOwner = label.startsWith("Owner");
          expect(
            users.length === 1 &&
              users[0].id === (isOwner ? owner.id : writer.id) &&
              users[0].roles[0].name === (isOwner ? "Owner" : label),
            label + " identity",
          ).toBe(true);
        }
        for (const item of [draft, published]) {
          const read = await adminClientCall(label + " read", () =>
            client.get(admin + "pages/" + item.id + "/", { maxRedirects: 0 }),
          );
          const denied = anonymous;
          expect.soft(read.status(), label + " ordinary " + item.status).toBe(denied ? 403 : 200);
          expect
            .soft(read.headers()["content-type"], label + " ordinary type")
            .toContain("application/json");
          if (read.headers()["content-type"]?.includes("application/json")) {
            const data = await adminClientCall(label + " read JSON", () => read.json());
            if (denied)
              expect
                .soft(data.errors?.[0]?.type, label + " ordinary permission")
                .toBe("NoPermissionError");
            else
              expect
                .soft(
                  data.pages?.length === 1 &&
                    data.pages[0].id === item.id &&
                    fields.every((field) => data.pages[0][field] === item[field]),
                  label + " ordinary fields",
                )
                .toBe(true);
          }
        }
        const response = await adminClientCall(label + " index", () =>
          client.get(admin + "search-index/pages/", { maxRedirects: 0 }),
        );
        const absent = worker && mode !== "strict" && !anonymous;
        const changePage = label === "Owner" && mode === "changed-page";
        const status = changePage && absent ? 418 : response.status();
        expect
          .soft(status, label + " page index status")
          .toBe(anonymous ? 403 : absent ? 404 : 200);
        const headers = response.headers();
        if (absent) {
          expect.soft((await response.body()).length, label + " missing body").toBe(0);
          expect.soft(headers["content-type"], label + " missing type").toBeUndefined();
          expect.soft(headers["cache-control"], label + " missing cache").toBeUndefined();
          continue;
        }
        expect
          .soft(headers["content-type"], label + " content type")
          .toBe("application/json; charset=utf-8");
        expect
          .soft(headers["cache-control"], label + " cache")
          .toBe(
            "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0",
          );
        if (!headers["content-type"]?.includes("application/json")) continue;
        const result = await adminClientCall(label + " JSON", () => response.json());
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
          expect
            .soft(
              mode === "changed-denied" ? "ValidationError" : result.errors?.[0]?.type,
              "Guest permission",
            )
            .toBe("NoPermissionError");
          const body = JSON.stringify(result);
          expect
            .soft(
              [draft, published, control].some((item) =>
                [item.id, item.title, item.slug, item.uuid].some(
                  (value) => value && body.includes(value),
                ),
              ),
              "Guest post or page disclosure",
            )
            .toBe(false);
          continue;
        }
        expect.soft(Object.keys(result), label + " envelope").toEqual(["pages"]);
        expect.soft(Array.isArray(result.pages), label + " page index").toBe(true);
        if (!Array.isArray(result.pages)) continue;
        expect
          .soft(
            result.pages.some((row: Entry) => row.id === control.id),
            label + " post in pages",
          )
          .toBe(false);
        const rows = result.pages.map((row: Entry) =>
          changePage && row.id === draft.id ? { ...row, title: published.title } : row,
        );
        compareIndex(label, rows, [draft, published]);
      }
    },
    { port: 28373 },
  );
});
