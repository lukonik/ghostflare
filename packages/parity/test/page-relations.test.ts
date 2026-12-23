import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { adminClientCall, checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { inviteAuthor, writerEmail } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const api = "/ghost/api/content/pages/";
const publicText = "The harbor office accepts walk-ins.";
const membersText = "Members can collect keys from locker eight.";
const relations = "include=tags,authors";
const primaries = "primary_tag,primary_author";
const relationKeys = ["tags", "authors", "primary_tag", "primary_author"];

type Author = { id: string; name: string; slug: string };
type Tag = { id: string; name: string; slug: string; visibility: string };
type Page = Omit<AdminPost, "authors"> & { authors: Author[]; tags: Tag[] };
type ContentRow = Record<string, unknown> & {
  tags?: Tag[];
  authors?: Author[];
  primary_tag?: Tag | null;
  primary_author?: Author | null;
};

test("Content page reads preserve Ghost's relationship shapes across publication changes", async () => {
  await withMemberPublication(
    async ({ page: manager, owner: staffOwner, openViewer, mailUrl, origin, password }) => {
      const anonymous = await request.newContext({ baseURL: origin });
      try {
        const owner = manager.request;
        const { email } = fixture;
        const login = await adminClientCall("Sign in as the fixture owner", () =>
          owner.post(admin + "session/", { data: { username: email, password } }),
        );
        expect(login.status()).toBe(201);
        const writer = await inviteAuthor(manager, await openViewer(), mailUrl, origin);
        const home = await adminClientCall("Read the publication home", () => anonymous.get("/"));
        const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
        assert(key, "Expected the publication's Content key");

        const create = async (
          slug: string,
          title: string,
          tags: string[],
          authors?: Author["id"][],
        ) =>
          (
            await checkedAdminJson<{ pages: Page[] }>("Create " + title, 201, () =>
              owner.post(admin + "pages/", {
                data: {
                  pages: [
                    {
                      slug,
                      title,
                      tags,
                      status: "published",
                      ...content(publicText),
                      ...(authors && { authors: authors.map((id) => ({ id })) }),
                    },
                  ],
                },
              }),
            )
          ).pages[0];
        const byline = [writer.id, staffOwner.id];
        let page = await create(
          "harbor-office",
          "Harbor office",
          ["Zinc", "#Dispatch", "Amber"],
          byline,
        );
        const untagged = await create("ticket-office", "Ticket office", []);
        const internalFirst = await create("dispatch-office", "Dispatch office", [
          "#Dispatch",
          "Amber",
        ]);
        const { id, slug, title, uuid } = page;
        const url = origin + "/" + slug + "/";
        expect(page.tags.map(({ name: tag }) => tag)).toEqual(["Zinc", "#Dispatch", "Amber"]);
        expect(page.tags.map(({ visibility }) => visibility)).toEqual([
          "public",
          "internal",
          "public",
        ]);
        expect(untagged.tags).toEqual([]);
        expect(internalFirst.tags.map(({ visibility }) => visibility)).toEqual([
          "internal",
          "public",
        ]);
        expect(page.authors.map((author) => author.id)).toEqual(byline);

        function expectedRelations(entry: Page, withUrl: boolean) {
          const tags = entry.tags.map(({ id, name, slug, visibility }) =>
            expect.objectContaining({
              id,
              name,
              slug,
              visibility,
              ...(withUrl && {
                url: origin + (visibility === "internal" ? "/404/" : "/tag/" + slug + "/"),
              }),
            }),
          );
          const authors = entry.authors.map(({ id, name, slug }) =>
            expect.objectContaining({
              id,
              name,
              slug,
              ...(withUrl && { url: origin + "/author/" + slug + "/" }),
            }),
          );
          return {
            tags,
            authors,
            primary_tag: entry.tags[0]?.visibility === "public" ? tags[0] : null,
            primary_author: authors[0] ?? null,
          };
        }
        const full = expectedRelations(page, true);
        const narrow = expectedRelations(page, false);
        const routes = { ID: id + "/", slug: "slug/" + slug + "/", browse: "" };
        const read = async (
          route: keyof typeof routes,
          query: string,
          label: string,
          status = 200,
        ) => {
          const params = new URLSearchParams(query);
          params.set("key", key);
          if (route === "browse") params.set("filter", "slug:" + slug);
          const response = await adminClientCall(label, () =>
            anonymous.get(api + routes[route] + "?" + params),
          );
          expect.soft(response.status(), label + " status").toBe(status);
          return response;
        };

        const inspect = (row: ContentRow, raw: string, label: string, withUrl: boolean) => {
          expect.soft(raw.includes(membersText), label + " omits gated text").toBe(false);
          for (const privateValue of [email, writerEmail]) {
            expect.soft(raw.includes(privateValue), label + " omits staff email").toBe(false);
          }
          for (const privateField of [
            "lexical",
            "mobiledoc",
            "password",
            "email",
            "roles",
            "status",
            "last_seen",
            "accessibility",
          ]) {
            expect
              .soft(raw.includes('"' + privateField + '":'), label + " omits " + privateField)
              .toBe(false);
          }
          if (!withUrl) {
            for (const nested of [
              ...(row.tags ?? []),
              ...(row.authors ?? []),
              row.primary_tag,
              row.primary_author,
            ]) {
              if (nested)
                expect.soft(nested, label + " omits nested URL").not.toHaveProperty("url");
            }
          }
          if (row.primary_tag)
            expect.soft(row.primary_tag, label + " primary tag").toEqual(row.tags?.[0]);
          if (row.primary_author)
            expect.soft(row.primary_author, label + " primary author").toEqual(row.authors?.[0]);
        };

        type Projection = [route: keyof typeof routes, query: string, expected: ContentRow];
        const exact: Projection[] = [
          ["ID", "fields=uuid,title&include=tags", { id, uuid, title, tags: [] }],
          ["slug", "fields=uuid&include=authors", { slug, uuid }],
        ];
        const projected: Projection[] = [
          ...exact,
          [
            "ID",
            "fields=uuid," + primaries + "&" + relations,
            {
              id,
              uuid,
              tags: [],
              authors: [],
              primary_tag: null,
              primary_author: null,
            },
          ],
          ["slug", "fields=uuid," + primaries + "&" + relations, { slug, uuid }],
          ["ID", "fields=uuid," + primaries, { id, uuid }],
          ["slug", "fields=uuid," + primaries, { slug, uuid }],
          ["ID", "fields=id,uuid," + primaries + "&" + relations, { id, uuid, ...narrow }],
          ["slug", "fields=id,uuid," + primaries + "&" + relations, { id, slug, uuid, ...narrow }],
          ["ID", "fields=url," + primaries + "&" + relations, { id, url, ...full }],
          ["slug", "fields=url," + primaries + "&" + relations, { slug, url, ...full }],
          [
            "browse",
            "fields=uuid,title&" + relations,
            { uuid, title, tags: narrow.tags, authors: narrow.authors },
          ],
          ["browse", "fields=id,url," + primaries + "&" + relations, { id, url, ...full }],
          ["browse", "fields=uuid," + primaries + "&" + relations, { uuid, ...narrow }],
        ];
        const includeOptions: Projection[] = [
          [
            "ID",
            "fields=id&include=TAGS,AUTHORS",
            { id, tags: narrow.tags, authors: narrow.authors },
          ],
          [
            "slug",
            "fields=id&include=tags&include=authors",
            { slug, id, tags: narrow.tags, authors: narrow.authors },
          ],
          [
            "slug",
            "fields=id&include[]=tags&include[]=authors",
            { slug, id, tags: narrow.tags, authors: narrow.authors },
          ],
          ["ID", "fields=id&include=tags,%20authors,unknown", { id, tags: narrow.tags }],
          ["slug", "fields=uuid&include=tags,authors,tiers", { slug, uuid }],
        ];
        const checkProjected = async (projections: Projection[], state: string) => {
          for (const [route, query, expected] of projections) {
            const label = state + " " + route + " " + query;
            const response = await read(route, query, label);
            if (response.status() !== 200) continue;
            if (worker && state.endsWith(" repeated")) {
              expect.soft(response.headers()["x-ghostflare-cache"], label + " cache").toBe("HIT");
            }
            const raw = await response.text();
            const { pages } = JSON.parse(raw) as { pages: ContentRow[] };
            expect(pages, label + " returns one page").toHaveLength(1);
            const [row] = pages;
            inspect(row, raw, label, Object.hasOwn(expected, "url"));
            const observed = { ...row };
            if (changed && state === "public") {
              if (query === exact[0][1]) delete observed.tags;
              if (query === exact[1][1]) observed.authors = [];
            }
            expect.soft(observed, label + " exact projection").toEqual(expected);
          }
        };

        const checkDefault = async (state: "public" | "members") => {
          for (const route of ["ID", "slug", "browse"] as const) {
            for (const query of ["", relations]) {
              const label = state + " " + route + " default" + (query ? " with includes" : "");
              const result = await read(route, query, label);
              if (result.status() !== 200) continue;
              const raw = await result.text();
              const { pages } = JSON.parse(raw) as { pages: ContentRow[] };
              expect(pages, label + " returns one page").toHaveLength(1);
              const [row] = pages;
              expect
                .soft(row, label)
                .toMatchObject({ id, slug, title, uuid, url, access: state === "public" });
              expect
                .soft(raw.includes(publicText), label + " public text")
                .toBe(state === "public");
              inspect(row, raw, label, true);
              const included = Object.fromEntries(
                Object.entries(row).filter(([key]) => relationKeys.includes(key)),
              );
              expect.soft(included, label + " relations").toEqual(query ? full : {});
            }
          }
        };
        const edit = async (status: "published" | "draft", patch: object = {}) => {
          const { pages } = await checkedAdminJson<{ pages: Page[] }>("Save " + status, 200, () =>
            owner.put(admin + "pages/" + id + "/", {
              data: { pages: [{ ...patch, status, updated_at: page.updated_at }] },
            }),
          );
          page = pages[0];
          expect(page).toMatchObject({ id, slug, uuid, status });
        };

        await checkDefault("public");
        await checkProjected(projected, "public");
        await checkProjected(exact, "public repeated");
        await checkProjected(includeOptions, "include syntax");
        for (const [query, context] of [
          ["fields=uuid&include[foo]=tags", "Params must be a string or array"],
          ["fields=uuid&include=true", "Params must be a string or array"],
          ["fields=uuid&include=", "The model layer expects using `withRelated`."],
          ["fields=uuid&include=false", "The model layer expects using `withRelated`."],
          ["fields[foo]=id", "Params must be a string or array"],
          ["fields[0]=id&fields[0]=url", "Params must contain only strings"],
        ]) {
          const response = await read("slug", query, query, 400);
          if (response.status() === 400) {
            expect.soft((await response.json()).errors, query).toMatchObject([
              {
                type: "IncorrectUsageError",
                message: "Incorrect usage error, cannot read page.",
                context,
              },
            ]);
          }
        }
        const defaultFields = await read("slug", "fields=false&include=tags", "false fields");
        if (defaultFields.status() === 200) {
          const { pages } = await defaultFields.json();
          expect
            .soft(pages)
            .toMatchObject([{ id, uuid, url, tags: full.tags, primary_tag: full.primary_tag }]);
          expect.soft(pages[0]).not.toHaveProperty("authors");
        }
        for (const route of ["ID", "slug", "browse"] as const) {
          const result = await read(
            route,
            "fields=authors,tags&" + relations,
            route + " relation fields",
            400,
          );
          if (result.status() !== 400) continue;
          expect.soft((await result.json()).errors).toMatchObject([
            {
              type: "BadRequestError",
              message:
                "Request not understood error, cannot " +
                (route === "browse" ? "list pages." : "read page."),
              context: "Could not understand request.",
              code: "SQLITE_ERROR",
            },
          ]);
        }
        for (const entry of [untagged, internalFirst]) {
          const { pages } = await checkedAdminJson<{ pages: ContentRow[] }>(
            "Read " + entry.title,
            200,
            () =>
              anonymous.get(api + entry.id + "/", {
                params: { key, fields: "id,url," + primaries, include: "tags,authors" },
              }),
          );
          expect.soft(pages, entry.title + " relation shape").toEqual([
            {
              id: entry.id,
              url: entry.url,
              ...expectedRelations(entry, true),
            },
          ]);
        }

        await edit("published", { visibility: "members", ...content(membersText) });
        expect(page.visibility).toBe("members");
        await checkDefault("members");
        await checkProjected(projected, "members");
        await checkProjected(exact, "members repeated");

        await edit("draft");
        for (const [route, query] of [...exact, projected[projected.length - 1]]) {
          const label = "withdrawn " + route;
          const result = await read(route, query, label, route === "browse" ? 200 : 404);
          const raw = await result.text();
          if (route === "browse") expect.soft(JSON.parse(raw).pages, label).toEqual([]);
          else expect.soft(Object.hasOwn(JSON.parse(raw), "pages"), label).toBe(false);
          for (const text of [uuid, publicText, membersText]) {
            expect.soft(raw.includes(text), label + " hides withdrawn data").toBe(false);
          }
        }
      } finally {
        await anonymous.dispose();
      }
    },
    { port: 2686 },
  );
});
