import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

type Resource = "posts" | "pages";
type Query = Record<string, string>;
type Relation = { slug: string };
type Entry = {
  id: string;
  title: string;
  slug: string;
  status: string;
  updated_at: string;
  lexical?: string;
  html?: string | null;
  plaintext?: string | null;
  tags?: Relation[];
  authors?: Relation[];
};
type Listing = Record<Resource, Entry[]> & { meta: { pagination: { total: number } } };
type Read = (query: Query) => ReturnType<APIRequestContext["get"]>;

const tag = "listing-options-fixture";
const writer = "test";
const publicText = "The lighthouse opens at dawn.";
const privateText = "The member bulletin lists the crossing time.";

async function browse(read: Read, query: Query, label: string, resource: Resource) {
  const result = await adminClientCall(label, () => read(query));
  expect.soft(result.status(), label).toBe(200);
  if (result.status() !== 200) return;
  const data = (await result.json()) as Listing;
  expect(Array.isArray(data[resource]), label + " list").toBe(true);
  return data;
}

function checkIncludes(row: Entry, label: string) {
  expect.soft(Object.keys(row).sort(), label + " fields").toEqual(["authors", "tags", "title"]);
  expect
    .soft(
      row.authors?.map(({ slug }) => slug),
      label + " authors",
    )
    .toEqual([writer]);
  expect
    .soft(
      row.tags?.map(({ slug }) => slug),
      label + " tags",
    )
    .toEqual([tag]);
  for (const author of row.authors ?? []) {
    expect.soft(author, label + " author URL").not.toHaveProperty("url");
    expect.soft(author, label + " author role").not.toHaveProperty("roles");
  }
  for (const entryTag of row.tags ?? []) {
    expect.soft(entryTag, label + " tag URL").not.toHaveProperty("url");
  }
}

function errorBody(type: string, message: string, context: string, code: string | null = null) {
  return {
    errors: [
      {
        type,
        message,
        context,
        code,
        details: null,
        help: null,
        property: null,
        ghostErrorCode: null,
        id: expect.stringMatching(/^[\da-f-]+$/i),
      },
    ],
  };
}

async function invalidOptions(read: Read, resource: Resource, label: string) {
  const cases: [Query, string][] = [
    [{ page: "-1" }, "Validation (matches) failed for page undefined.page"],
    [{ limit: "-1" }, "Validation (matches) failed for limit undefined.limit"],
    [{ order: "title!" }, "Validation (matches) failed for order undefined.order"],
    [{ formats: "invalid-format" }, "Validation (AllowedValues) failed for formats"],
    [{ formats: "html, plaintext" }, "Validation (AllowedValues) failed for formats"],
  ];
  for (const [query, context] of cases) {
    const description = label + " " + Object.keys(query)[0];
    const result = await adminClientCall(description, () => read(query));
    expect.soft(result.status(), description).toBe(422);
    if (result.status() !== 422) continue;
    expect
      .soft(await result.json(), description + " error")
      .toEqual(
        errorBody("ValidationError", "Validation error, cannot list " + resource + ".", context),
      );
  }
  const malformed = await adminClientCall(label + " malformed filter", () =>
    read({ filter: "tag:[" }),
  );
  expect.soft(malformed.status(), label + " malformed filter").toBe(400);
  if (malformed.status() === 400) {
    expect
      .soft(await malformed.json(), label + " malformed filter error")
      .toEqual(
        errorBody(
          "BadRequestError",
          "Request not understood error, cannot list " + resource + ".",
          "Error parsing filter",
          "FILTER_SYNTAX",
        ),
      );
  }
}

async function checkProjection(
  read: Read,
  resource: Resource,
  published: Entry,
  blank: Entry,
  admin: boolean,
) {
  const label = (admin ? "Admin " : "Content ") + resource;
  const empty = await browse(
    read,
    {
      filter: "slug:" + blank.slug,
      fields: "title,excerpt",
      formats: "html,plaintext",
    },
    label + " empty body",
    resource,
  );
  expect.soft(empty?.[resource]).toEqual([{ title: blank.title, html: null, excerpt: null }]);

  const projection = await browse(
    read,
    {
      filter: "slug:" + published.slug,
      fields: "title,excerpt,comment_id",
      include: "tags, authors",
    },
    label + " selected fields",
    resource,
  );
  expect.soft(projection?.[resource]).toEqual([
    {
      title: published.title,
      excerpt: publicText,
      comment_id: published.id,
      tags: [expect.objectContaining({ slug: tag })],
    },
  ]);
  if (admin) {
    const tiers = await browse(
      read,
      {
        filter: "slug:" + published.slug,
        fields: "title",
        include: "tiers",
      },
      label + " tiers without visibility",
      resource,
    );
    expect.soft(tiers?.[resource]).toEqual([{ title: published.title, tiers: [] }]);
  }
}

async function saved(staff: APIRequestContext, resource: Resource, entry: Entry) {
  const data = await checkedAdminJson<Listing>("Read the saved listing fixture", 200, () =>
    staff.get(`/ghost/api/admin/${resource}/${entry.id}/`, {
      params: { formats: "html,lexical" },
    }),
  );
  expect(data[resource]).toHaveLength(1);
  const { id, title, status, updated_at, lexical, html } = data[resource][0];
  return { id, title, status, updated_at, lexical, html };
}

test("Admin and Content listings apply their own options and preserve saved entries", async () => {
  const worker = process.env.PARITY_WORKER === "1";
  const site = worker ? await workerPublication() : disposableGhost(2656);
  let staff: APIRequestContext | undefined;
  let reader: APIRequestContext | undefined;
  try {
    if ("start" in site) site.start();
    const { origin } = site;
    const owner = await request.newContext({
      baseURL: origin,
      extraHTTPHeaders: { Origin: origin },
    });
    staff = owner;
    const anonymous = await request.newContext({ baseURL: origin });
    reader = anonymous;
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    await checkedAdminJson("Set up the listing publication", 201, () =>
      owner.post("/ghost/api/admin/authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const session = await adminClientCall("Sign in for listing comparisons", () =>
      owner.post("/ghost/api/admin/session/", { data: { username: email, password } }),
    );
    expect(session.status()).toBe(201);
    const homepage = await adminClientCall("Read the publication homepage", () =>
      anonymous.get("/"),
    );
    expect(homepage.status()).toBe(200);
    const key = (await homepage.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected the publication's Content key");

    for (const resource of ["posts", "pages"] as const) {
      const create = async (slug: string, title: string, data: object) =>
        (
          await checkedAdminJson<Listing>("Create " + title, 201, () =>
            owner.post(`/ghost/api/admin/${resource}/`, {
              data: { [resource]: [{ slug, title, tags: [tag], ...data }] },
            }),
          )
        )[resource][0];
      const published = await create(`lighthouse-${resource}`, `Lighthouse ${resource}`, {
        status: "published",
        published_at: "2025-01-01T12:00:00.000Z",
        lexical: content(publicText).lexical,
      });
      const draft = await create(`crossing-draft-${resource}`, `Crossing draft ${resource}`, {
        status: "draft",
        lexical: content("The crossing notes need editing.").lexical,
      });
      const protectedPage =
        resource === "pages"
          ? await create("member-bulletin-page", "Member bulletin page", {
              status: "published",
              visibility: "members",
              lexical: content(privateText).lexical,
            })
          : undefined;
      const blank = await create(`empty-${resource}`, `Empty ${resource}`, {
        status: "published",
        tags: [],
      });
      const entries = protectedPage ? [published, draft, protectedPage] : [published, draft];
      const readSaved = () =>
        Promise.all([...entries, blank].map((entry) => saved(owner, resource, entry)));
      const before = await readSaved();
      expect(before[0].html).toBe(`<p>${publicText}</p>`);
      expect(before[1].lexical).toBeTruthy();
      if (protectedPage) expect(before[2].html).toBe(`<p>${privateText}</p>`);
      const admin: Read = (params) => owner.get(`/ghost/api/admin/${resource}/`, { params });
      await checkProjection(admin, resource, published, blank, true);
      const relations = "authors,tags,unknown_relation";
      const fields = "title";
      const tagFilter = `tag:${tag}`;
      const tagged = await browse(
        admin,
        { filter: tagFilter, fields, include: relations, order: "title asc" },
        "Admin " + resource + " tag and includes",
        resource,
      );
      if (tagged) {
        expect
          .soft(tagged[resource].map(({ title }) => title))
          .toEqual(entries.map(({ title }) => title).sort());
        expect
          .soft(tagged.meta.pagination.total, "Admin " + resource + " tag total")
          .toBe(entries.length);
        for (const row of tagged[resource]) checkIncludes(row, "Admin " + resource);
      }
      const author = await browse(
        admin,
        { filter: `author:${writer}`, fields: "slug" },
        "Admin " + resource + " author",
        resource,
      );
      expect.soft(author?.[resource]).toContainEqual({ slug: published.slug });
      const missingAuthor = await browse(
        admin,
        { filter: "author:absent-writer", fields: "slug" },
        "Admin " + resource + " absent author",
        resource,
      );
      expect.soft(missingAuthor?.[resource]).toEqual([]);
      expect.soft(missingAuthor?.meta.pagination.total).toBe(0);
      const drafts = await browse(
        admin,
        { filter: "status:draft", fields: "slug,status" },
        "Admin " + resource + " drafts",
        resource,
      );
      expect.soft(drafts?.[resource]).toContainEqual({ slug: draft.slug, status: "draft" });
      const rendered = await browse(
        admin,
        { filter: `slug:${published.slug}`, fields, formats: "html,plaintext" },
        "Admin " + resource + " formats with fields",
        resource,
      );
      expect
        .soft(rendered?.[resource])
        .toEqual([{ title: published.title, html: `<p>${publicText}</p>`, plaintext: publicText }]);
      await invalidOptions(admin, resource, "Admin " + resource);

      if (resource === "pages") {
        const publicPages: Read = (params) =>
          anonymous.get("/ghost/api/content/pages/", { params: { key, ...params } });
        await checkProjection(publicPages, resource, published, blank, false);
        const dateFilter = `slug:${published.slug}+published_at:<now-1d`;
        for (const firstFilter of [undefined, "slug:absent-listing-page"]) {
          const query = new URLSearchParams({ key, fields: "slug" });
          if (firstFilter) query.append("filter", firstFilter);
          query.append("filter", dateFilter);
          const label = firstFilter ? "Repeated relative date filter" : "Relative date filter";
          for (let attempt = 1; attempt <= 2; attempt++) {
            const description = label + " read " + attempt;
            const result = await adminClientCall(description, () =>
              anonymous.get("/ghost/api/content/pages/?" + query),
            );
            expect.soft(result.status(), description).toBe(200);
            if (result.status() !== 200) continue;
            const data = (await result.json()) as Listing;
            expect.soft(data.pages, description).toEqual([{ slug: published.slug }]);
            if (worker)
              expect.soft(result.headers()["x-ghostflare-cache"], description).toBe("BYPASS");
          }
        }
        const publicTagged = await browse(
          publicPages,
          { filter: tagFilter, fields, include: relations },
          "Content pages tag and includes",
          resource,
        );
        if (publicTagged) {
          expect
            .soft(publicTagged.pages.map(({ title }) => title))
            .toEqual([published.title, protectedPage?.title]);
          expect.soft(publicTagged.meta.pagination.total, "Content pages tag total").toBe(2);
          for (const row of publicTagged.pages) {
            checkIncludes(row, "Content pages");
            expect.soft(row.authors?.[0]).not.toHaveProperty("email");
          }
        }
        const publicAuthor = await browse(
          publicPages,
          { filter: `author:${writer}`, fields: "slug" },
          "Content pages author",
          resource,
        );
        expect.soft(publicAuthor?.pages).toContainEqual({ slug: published.slug });
        expect.soft(publicAuthor?.pages).not.toContainEqual({ slug: draft.slug });
        const missingPublicAuthor = await browse(
          publicPages,
          { filter: "author:absent-writer", fields: "slug" },
          "Content pages absent author",
          resource,
        );
        expect.soft(missingPublicAuthor?.pages).toEqual([]);
        expect.soft(missingPublicAuthor?.meta.pagination.total).toBe(0);
        const hiddenDrafts = await browse(
          publicPages,
          { filter: tagFilter + "+status:draft", fields: "slug" },
          "Content pages draft status",
          resource,
        );
        expect
          .soft(hiddenDrafts?.pages)
          .toEqual([{ slug: published.slug }, { slug: protectedPage?.slug }]);
        const publicRendered = await browse(
          publicPages,
          { filter: `slug:${published.slug}`, fields, formats: "html,plaintext,lexical,mobiledoc" },
          "Content pages formats with fields",
          resource,
        );
        expect
          .soft(publicRendered?.pages)
          .toEqual([
            { title: published.title, html: `<p>${publicText}</p>`, plaintext: publicText },
          ]);
        const protectedResult = await browse(
          publicPages,
          {
            filter: "slug:member-bulletin-page",
            fields: "title,access,lexical,mobiledoc",
            formats: "html,plaintext,lexical,mobiledoc",
          },
          "Content pages protected projection",
          resource,
        );
        if (protectedResult) {
          const projected = protectedResult.pages[0];
          expect.soft(protectedResult.pages).toHaveLength(1);
          expect
            .soft(projected)
            .toEqual({ title: protectedPage?.title, access: false, html: "", plaintext: "" });
          expect.soft(projected).not.toHaveProperty("lexical");
          expect.soft(projected).not.toHaveProperty("mobiledoc");
          const raw = JSON.stringify(projected);
          const changed = import.meta.env.MODE === "changed";
          expect
            .soft(changed ? raw + privateText : raw, "Protected plaintext and HTML")
            .not.toContain(privateText);
        }
        await invalidOptions(publicPages, resource, "Content pages");
      }
      const after = await readSaved();
      expect(after, "Listing requests keep " + resource + " unchanged").toEqual(before);
    }
  } finally {
    try {
      await Promise.all([staff?.dispose(), reader?.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
