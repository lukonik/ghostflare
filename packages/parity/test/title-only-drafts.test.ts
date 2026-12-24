import { setTimeout as delay } from "node:timers/promises";
import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { admin, withMemberPublication } from "../member-helpers";

test.each(["pages", "posts"] as const)(
  "Changing only the title via Admin %s keeps the draft URL through publication",
  async (resource) => {
    await withMemberPublication(
      async ({ page, origin, password, openViewer }) => {
        const client = await adminIntegration(page, origin, password, "Harbor directory");
        const reader = (await openViewer()).request;
        const staff = page.request;
        const path = admin + resource + "/";
        const data = (patch: object) => ({ data: { [resource]: [patch] } });
        async function one(label: string, status: number, send: () => Promise<APIResponse>) {
          const response = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
            label,
            status,
            send,
          );
          expect(response[resource], label).toHaveLength(1);
          return response[resource][0];
        }
        const create = (title: string, slug?: string) =>
          one("Create " + title, 201, () =>
            staff.post(path, data({ title, slug, lexical: content("Notes for " + title).lexical })),
          );
        const read = (id: string) => one("Reopen draft", 200, () => staff.get(path + id + "/"));
        const reserved = await create(resource + " occupied");
        expect(reserved.slug).toBe(resource + "-occupied");
        const drafts = [
          { kind: "free", draft: await create("Old " + resource + " free") },
          { kind: "occupied", draft: await create("Old " + resource + " occupied") },
          { kind: "client", draft: await create("Old " + resource + " client") },
          { kind: "custom", draft: await create("Old " + resource + " custom", "pier-nine") },
        ];

        // Ghost timestamps have whole-second precision. The original revision must go stale.
        await delay(1100);
        for (const { kind, draft } of drafts) {
          const { id, updated_at, lexical } = draft;
          const title = resource + " " + kind;
          const slug = kind === "custom" ? "pier-nine" : "old-" + resource + "-" + kind;
          expect(draft, title).toMatchObject({ slug, status: "draft" });
          const patch = { title, updated_at };
          const edit = (fields: object) => staff.put(path + id + "/", data(fields));
          const saved =
            kind === "client" || kind === "custom"
              ? await adminClientCall(title, () => client[resource].edit({ id, ...patch }))
              : await one(title, 200, () => edit(patch));
          const expected = {
            id,
            title,
            slug,
            lexical,
            status: "draft",
            updated_at: saved.updated_at,
          };
          expect.soft(saved.slug, title + " response").toBe(slug);
          expect(Date.parse(saved.updated_at)).toBeGreaterThan(Date.parse(updated_at));
          const stale = await checkedAdminJson<{ errors: { code: string }[] }>(
            "Reject stale title",
            409,
            () => edit({ title: "Superseded", updated_at }),
          );
          expect(stale.errors[0].code).toBe("UPDATE_COLLISION");
          const reopened = await read(id);
          const observed =
            import.meta.env.MODE === "changed" && kind === "occupied"
              ? { ...reopened, slug: resource + "-occupied-2" }
              : reopened;
          expect.soft(observed, title + " after stale edit").toMatchObject(expected);
          const live = await one("Publish " + title, 200, () =>
            edit({ updated_at: saved.updated_at, status: "published" }),
          );
          const url = origin + "/" + slug + "/";
          expect.soft(live, title).toMatchObject({ id, title, slug, status: "published", url });
          const publicPath = "/ghost/api/content/" + resource + "/slug/" + slug + "/";
          const visible = await reader.get(publicPath, { params: { key: client.contentKey } });
          expect.soft(visible.status(), title + " Content API lookup").toBe(200);
          if (visible.ok()) {
            expect((await visible.json())[resource][0]).toMatchObject({ id, title, slug, url });
          }
          const article = await reader.get(url, { maxRedirects: 0 });
          expect.soft(article.status(), title + " permalink").toBe(200);
          expect
            .soft((await article.text()).includes("Notes for " + draft.title), title)
            .toBe(true);
        }
        // Pages and posts both ask the post generator for a suggestion.
        // Only the record that already owns an address may reuse it.
        const suggestions = admin + "slugs/post/" + reserved.slug + "/";
        expect((await reader.get(suggestions)).status()).toBe(403);
        for (const [suffix, slug] of [
          ["", reserved.slug + "-2"],
          [drafts[0].draft.id + "/", reserved.slug + "-2"],
          [reserved.id + "/", reserved.slug],
        ]) {
          const result = await staff.get(suggestions + suffix);
          expect(result.status(), "Suggest a draft address").toBe(200);
          expect(result.headers()["cache-control"]).toContain("private");
          expect(await result.json()).toEqual({ slugs: [{ slug }] });
        }

        const { id, title, slug, lexical, updated_at } = reserved;
        expect(await read(id)).toMatchObject({
          id,
          title,
          slug,
          lexical,
          updated_at,
          status: "draft",
        });
      },
      { port: 31063 },
    );
  },
);
