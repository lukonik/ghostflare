import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const users = admin + "users/";
type Listing = {
  users: { name: string; slug: string; roles?: { name: string }[] }[];
  meta: { pagination: { limit: number } };
};

test("An Owner can page through ordered staff names and slugs without receiving full profiles", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, mailUrl, origin, owner, read }) => {
      const staff = page.request;
      const session = await adminClientCall("Owner sign-in", () =>
        staff.post(admin + "session/", { data: { username: fixture.email, password } }),
      );
      expect(session.status()).toBe(201);
      await singlePostFixture(staff, origin);
      if (!worker) {
        // The Owner's count includes the reference's starter page as well as posts.
        const { pages } = await checkedAdminJson<{ pages: { id: string; slug: string }[] }>(
          "Find the About page",
          200,
          () => staff.get(admin + "pages/?filter=slug:about"),
        );
        expect(pages).toMatchObject([{ slug: "about" }]);
        expect((await staff.delete(admin + "pages/" + pages[0].id + "/")).status()).toBe(204);
      }
      const writer = await inviteAuthor(page, await openViewer(), mailUrl, origin);
      await checkedAdminJson("Create an Owner draft", 201, () =>
        staff.post(admin + "posts/", { data: { posts: [{ title: "A new crossing" }] } }),
      );
      const editor = { name: fixture.name, slug: "test" };
      const author = { name: writer.name, slug: writer.slug };
      const ascending = [author, editor];
      const descending = [editor, author];
      const browse = async (query: string) => {
        const response = await adminClientCall(query, () => staff.get(users + "?" + query));
        expect(response.status(), query).toBe(200);
        expect(response.headers()["x-cache-invalidate"], query).toBeUndefined();
        return (await response.json()) as Listing;
      };
      const snapshot = () =>
        browse("include=roles,count.posts&order=count.posts%20desc,name%20asc");
      const before = await snapshot();
      expect(before.users).toMatchObject([
        { ...editor, id: owner.id, roles: [{ name: "Owner" }], count: { posts: 1 } },
        { ...author, id: writer.id, roles: [{ name: "Author" }], count: { posts: 0 } },
      ]);
      expect((await read(users + "?fields=name,slug&limit=1")).status).toBe(403);

      const filtered = await browse("filter=roles.name:Owner&include=roles");
      expect(filtered.users).toMatchObject([{ id: owner.id, roles: [{ name: "Owner" }] }]);
      expect(filtered.meta.pagination).toMatchObject({ total: 1 });

      // A relation and a computed column take different paths through Ghost's field selection.
      const projected = await browse("fields=id,name&include=roles,count.posts&order=name%20asc");
      expect.soft(projected.users, "Role includes with selected staff columns").toEqual([
        { id: writer.id, name: author.name, roles: before.users[1].roles },
        { id: owner.id, name: editor.name, roles: before.users[0].roles },
      ]);

      const changed = import.meta.env.MODE === "changed";
      for (const [limit, order, fields, expected] of [
        ["1", "asc", "fields=name,slug", ascending],
        ["1", "DESC", "fields=NAME,%20Slug", descending],
        ["101", "asc", "fields=name&fields=slug", ascending],
        ["all", "DESC", "fields=name,slug", descending],
        ["nonsense", "asc", "fields=name,slug", ascending],
      ] as const) {
        const pages = limit === "1" ? 2 : 1;
        for (let page = 1; page <= pages; page++) {
          const query = `limit=${limit}&order=name%20${order}&${fields}&page=${page}`;
          const { users: rows, meta } = await browse(query);
          const pagination =
            changed && limit === "101" ? { ...meta.pagination, limit: 101 } : meta.pagination;
          expect.soft(pagination, query + " pagination").toEqual({
            page,
            pages,
            limit: pages === 2 ? 1 : 100,
            total: 2,
            prev: page === 2 ? 1 : null,
            next: page < pages ? 2 : null,
          });
          const result = changed && limit === "all" ? [...rows].reverse() : rows;
          expect
            .soft(result, query + " ordered fields")
            .toEqual(pages === 2 ? [expected[page - 1]] : expected);
        }
      }

      for (const [field, value] of [
        ["limit", "1x"],
        ["page", "-1"],
        ["order", "name!"],
      ]) {
        const response = await adminClientCall("Invalid " + field, () =>
          staff.get(users, { params: { [field]: value } }),
        );
        expect.soft(response.status(), field + " status").toBe(422);
        if (response.status() !== 422) continue;
        expect.soft(await response.json(), field + " error").toMatchObject({
          errors: [
            {
              type: "ValidationError",
              message: "Validation error, cannot list users.",
              context: "Validation (matches) failed for " + field + " undefined." + field,
            },
          ],
        });
      }
      for (const [query, context] of [
        ["fields[x]=slug", "Params must be a string or array"],
        ["fields=name&fields[x]=slug", "Params must contain only strings"],
        ["fields[0]=name&fields[0]=slug", "Params must contain only strings"],
        ["order=password%20asc", "Restricted fields cannot be used in order."],
        ["order=name%20asc,word%20desc", "Restricted fields cannot be used in order."],
        ["order=users.password%20desc", "Restricted fields cannot be used in order."],
      ]) {
        const response = await adminClientCall("Invalid user options", () =>
          staff.get(users + "?" + query),
        );
        expect.soft(response.status(), query).toBe(400);
        if (response.status() !== 400) continue;
        const restricted = query.startsWith("order=");
        expect.soft(await response.json(), query).toMatchObject({
          errors: [
            {
              type: restricted ? "BadRequestError" : "IncorrectUsageError",
              message: restricted
                ? "Request not understood error, cannot list users."
                : "Incorrect usage error, cannot list users.",
              context,
            },
          ],
        });
      }
      expect(await snapshot(), "Staff records after successful and rejected reads").toEqual(before);
    },
    { port: 28256 },
  );
});
