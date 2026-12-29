import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const require = createRequire(import.meta.url);
const GhostContentAPI = require("@tryghost/content-api");
type Post = { id: string; slug: string };
type Result = Post[] & { meta: { pagination: { total: number } } };

test("Content distinguishes two required authors from two fields of one author", async () => {
  await withMemberPublication(
    async ({ origin, page, owner, password, openViewer, mailUrl, read }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      const writer = await inviteAuthor(page, await openViewer(), mailUrl, origin);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      const client = new GhostContentAPI({ url: origin, key, version: "v6.0" });
      const browse = async (
        filter: string,
        order: string,
        page: number,
        limit = 1,
      ): Promise<Result> => {
        try {
          return await client.posts.browse({ filter, fields: "id,slug", order, page, limit });
        } catch {
          // The transport error can include the publication key.
          throw new Error("Coauthor browse failed for " + filter);
        }
      };
      const save = async (suffix: string, byline: string[]): Promise<Post> => {
        const slug = "byline-" + suffix;
        const resource = suffix === "page" ? "pages" : "posts";
        const status = suffix === "draft" ? "draft" : "published";
        const tag = suffix === "other" ? "other" : "byline";
        const authors = byline.map((id) => ({ id }));
        const fields = {
          title: slug,
          slug,
          status,
          authors,
          tags: [tag],
          lexical: content("Private fixture text").lexical,
        };
        const response = await staff.post(admin + resource + "/", {
          data: { [resource]: [fields] },
        });
        expect(response.status(), slug).toBe(201);
        const saved = (await response.json())[resource][0];
        expect(saved).toMatchObject({ slug, status, authors, tags: [{ slug: tag }] });
        return { id: saved.id, slug };
      };
      const both = [owner.id, writer.id];
      const bay = await save("bay", both);
      const cove = await save("cove", [...both].reverse());
      const solo = await save("owner", [owner.id]);
      const writerOnly = await save("writer", [writer.id]);
      await save("draft", both);
      await save("page", both);
      await save("other", both);

      async function compare(filter: string, matches: Post[]) {
        for (const order of ["slug asc", "slug desc"]) {
          const rows = order === "slug asc" ? matches : [...matches].reverse();
          const pages = Math.max(1, rows.length);
          for (let page = 1; page <= pages; page++) {
            const result = await browse(filter, order, page);
            const label = filter + ", " + order + ", page " + page;
            expect.soft({ rows: [...result], meta: result.meta }, label).toEqual({
              rows: rows.slice(page - 1, page),
              meta: {
                pagination: {
                  page,
                  limit: 1,
                  pages,
                  total: rows.length,
                  next: page < pages ? page + 1 : null,
                  prev: page > 1 ? page - 1 : null,
                },
              },
            });
          }
        }
      }

      // Ordinary publication tests can run without a source checkout.
      const changed = import.meta.env.MODE === "changed-nql-coauthors";
      if (!changed && import.meta.env.MODE !== "nql") {
        await compare("tag:byline+author:test+author:maya-torres", [bay, cove]);
        return;
      }
      const root =
        process.env.PARITY_GHOST_ROOT ??
        fileURLToPath(new URL("../../../upstream/ghost/", import.meta.url));
      const {
        allOf,
        escapeNqlString,
      }: {
        allOf(...filters: string[]): string | undefined;
        escapeNqlString(value: string): string;
      } = require(join(root, "packages/nql-string/src/index.ts"));
      const build = (...terms: string[]) => {
        const filter = allOf("tag:" + escapeNqlString("byline"), ...terms);
        assert(filter);
        return filter;
      };
      const ownerSlug = escapeNqlString("test");
      const writerSlug = escapeNqlString(writer.slug);
      const first = "author:" + ownerSlug;
      const second = "author:" + writerSlug;
      const writerId = "authors.id:" + escapeNqlString(writer.id);
      const required = build(first, second);
      const filter = changed ? build(first, second + "," + first) : required;
      if (changed) {
        const broadened = await browse(filter, "slug asc", 1, 3);
        expect([...broadened]).toEqual([bay, cove, solo]);
        expect(broadened.meta.pagination.total).toBe(3);
      }
      await compare(filter, [bay, cove]);
      await compare(build(writerId, second), [bay, cove, writerOnly]);
      await compare(build(writerId, first), []);
      await compare(build("primary_author:" + ownerSlug, second), [bay]);
      await compare(build(first, "author:-" + writerSlug), [solo]);
    },
    { port: 28367 },
  );
});
