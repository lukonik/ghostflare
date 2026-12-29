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

function pairedFilter(writer: string, changed: boolean) {
  // The ordinary client suite can run without a source checkout.
  if (!changed && import.meta.env.MODE !== "nql") {
    return "tag:voyage+(primary_tag:inlet+primary_author:test,primary_tag:reef+primary_author:maya-torres)";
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
  const inlet = allOf(
    "primary_tag:" + escapeNqlString("inlet"),
    "primary_author:" + escapeNqlString("test"),
  );
  const reef = allOf(
    "primary_tag:" + escapeNqlString("reef"),
    (changed ? "author:" : "primary_author:") + escapeNqlString(writer),
  );
  assert(inlet && reef);
  const filter = allOf("tag:" + escapeNqlString("voyage"), inlet + "," + reef);
  assert(filter);
  return filter;
}

test("each primary tag must match its paired primary author within the outer tag", async () => {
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
          throw new Error("Primary pair browse failed for " + filter);
        }
      };
      const save = async (suffix: string, tags: string[], byline: string[]): Promise<Post> => {
        const slug = "pair-" + suffix;
        const resource = suffix === "page" ? "pages" : "posts";
        const status = suffix === "draft" ? "draft" : "published";
        const authors = byline.map((id) => ({ id }));
        const fields = {
          title: slug,
          slug,
          status,
          authors,
          tags,
          lexical: content("Private fixture text").lexical,
        };
        const response = await staff.post(admin + resource + "/", {
          data: { [resource]: [fields] },
        });
        expect(response.status(), slug).toBe(201);
        const saved = (await response.json())[resource][0];
        expect(saved).toMatchObject({
          slug,
          status,
          authors,
          tags: tags.map((slug) => ({ slug })),
        });
        return { id: saved.id, slug };
      };
      const inlet = ["inlet", "reef", "voyage"];
      const reef = ["reef", "inlet", "voyage"];
      const ownerFirst = [owner.id, writer.id];
      const writerFirst = [writer.id, owner.id];
      const bay = await save("bay", inlet, ownerFirst);
      const cape = await save("cape", inlet, writerFirst);
      const cove = await save("cove", reef, writerFirst);
      const dock = await save("dock", reef, ownerFirst);
      await save("other-inlet", inlet.slice(0, 2), ownerFirst);
      await save("other-reef", reef.slice(0, 2), writerFirst);
      await save("draft", inlet, ownerFirst);
      await save("page", reef, writerFirst);

      const outer = await browse("tag:voyage", "slug asc", 1, 4);
      expect([...outer]).toEqual([bay, cape, cove, dock]);
      expect(outer.meta.pagination.total).toBe(4);
      const changed = import.meta.env.MODE === "changed-nql-primary-pairs";
      const filter = pairedFilter(writer.slug, changed);
      if (changed) {
        const broadened = await browse(filter, "slug asc", 1, 3);
        expect([...broadened]).toEqual([bay, cove, dock]);
        expect(broadened.meta.pagination.total).toBe(3);
      }
      for (const order of ["slug asc", "slug desc"]) {
        const rows = order === "slug asc" ? [bay, cove] : [cove, bay];
        for (const page of [1, 2]) {
          const result = await browse(filter, order, page);
          const label = filter + ", " + order + ", page " + page;
          expect.soft({ rows: [...result], meta: result.meta }, label).toEqual({
            rows: [rows[page - 1]],
            meta: {
              pagination: {
                page,
                limit: 1,
                pages: 2,
                total: 2,
                next: page === 1 ? 2 : null,
                prev: page === 2 ? 1 : null,
              },
            },
          });
        }
      }
    },
    { port: 28369 },
  );
});
