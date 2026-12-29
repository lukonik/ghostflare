import { afterEach, beforeEach, expect, test } from "vitest";
import { createPostRepository, publicRevision, type Draft } from "../src";
import { content } from "./content";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let repo: ReturnType<typeof createPostRepository>;

const base: Draft = {
  id: "a",
  slug: "harbor",
  title: "Harbor's Log",
  authorId: "owner",
  publishedAt: "2022-06-11T12:00:00.991Z",
  tags: [{ name: "Fleet" }, { name: "Weather" }],
  ...content("Open"),
};

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  repo = createPostRepository(db);
  await repo.create({ ...base, featured: true, authorIds: ["owner", "writer"] }, "owner");
  await repo.create(
    {
      ...base,
      id: "b",
      slug: "channel",
      title: "Channel",
      visibility: "members",
      publishedAt: "2022-06-11T12:00:00.001Z",
      authorId: "writer",
      tags: [{ name: "#Proof" }, { name: "Fleet" }],
      html: "<p>Lead</p><!--members-only--><p>Members timetable</p>",
      email_subject: "Crossing",
    },
    "writer",
  );
  await repo.create(
    {
      ...base,
      id: "c",
      slug: "tide",
      title: "Tide",
      visibility: "paid",
      publishedAt: "2022-05-10T12:30:00.000Z",
      html: "<p>Paid body</p>",
      tags: [],
    },
    "owner",
  );
  await repo.create({ ...base, id: "d", slug: "draft", publishedAt: null });
  await createPostRepository(db, "page").create({ ...base, id: "e", slug: "page" }, "owner");
});

afterEach(() => runtime.dispose());

async function ids(filter?: string, order?: string) {
  const page = await repo.listContent({ filter, order, page: 1, limit: 100 });
  expect(page.total).toBe(page.posts.length);
  return page.posts.map((post) => post.id);
}

test("enforces post and publication scope before anonymous projection and withdrawal", async () => {
  const saved = (await repo.findById("b"))!;
  const row = await repo.findContentBySlug("channel");
  expect(row).toMatchObject({
    access: false,
    uuid: saved.uuid,
    html: "<p>Lead</p>",
    readingTime: 0,
    email_subject: "Crossing",
  });
  expect(await repo.findContentById("b")).toEqual(row);
  expect(await repo.findContentById("c")).toMatchObject({ access: false, html: "" });
  expect(await repo.findContentById("d")).toBeNull();
  expect(await repo.findContentBySlug("page")).toBeNull();
  const reader = await repo.findPublicById("b", "anonymous");
  for (const field of ["uuid", "email_subject", "readingTime"])
    expect(reader).not.toHaveProperty(field);
  const page = await repo.listContent({ filter: "status:draft,type:post", page: 1, limit: 100 });
  expect(page.posts.map((post) => post.id)).toEqual(["b", "a", "c"]);
  expect(JSON.stringify(page)).not.toMatch(/Members timetable|Paid body|lexical|@example\.test/);
  await repo.edit(saved.id, saved.updatedAt, { status: "draft" });
  expect(await repo.findContentBySlug("channel")).toBeNull();
  expect(await ids("uuid:" + saved.uuid)).toEqual([]);
  expect(await ids("email_subject:Crossing")).toEqual([]);
  expect(await ids("type:page")).toEqual([]);
});

test("keeps related rows, totals and page boundaries in sync with compound NQL", async () => {
  const filter = "tag:fleet+(featured:true,visibility:members)";
  expect(await ids(filter)).toEqual(["b", "a"]);
  for (const page of [1, 2, 3]) {
    const result = await repo.listContent({ filter, limit: 1, page });
    expect(result.total).toBe(2);
    expect(result.posts).toMatchObject(
      page === 1
        ? [
            {
              id: "b",
              primaryTag: null,
              tags: [{ slug: "hash-proof" }, { slug: "fleet" }],
              authors: [{ slug: "writer" }],
            },
          ]
        : page === 2
          ? [
              {
                id: "a",
                primaryTag: { slug: "fleet" },
                tags: [{ slug: "fleet" }, { slug: "weather" }],
                authors: [{ slug: "owner" }, { slug: "writer" }],
              },
            ]
          : [],
    );
  }
  expect(await ids("tag:fleet+-(primary_tag:fleet,visibility:paid)")).toEqual(["b"]);
  expect(await ids("visibility:paid,visibility:members+featured:true")).toEqual(["c"]);
  expect(await ids("visibility:-[public,members]")).toEqual(["c"]);
  expect(await ids("visibility:[members,public]+featured:false")).toEqual(["b"]);
});

test("uses whole-second dates, literal text, explicit order and bounded list bindings", async () => {
  expect(await ids("published_at:'2022-06-11 12:00:00'")).toEqual(["b", "a"]);
  expect(await ids("published_at:>2022-05-31+published_at:<='2022-06-11 12:00:00'")).toEqual([
    "b",
    "a",
  ]);
  expect(await ids("published_at:<now-1d")).toEqual(["b", "a", "c"]);
  expect(await ids("title:~^'har'+title:~$'Log'")).toEqual(["a"]);
  expect(await ids("title:'Harbor\\'s Log'")).toEqual(["a"]);
  expect(await ids("title:-~'ar'")).toEqual(["b", "c"]);
  expect(await ids("email_subject:-null")).toEqual(["b"]);
  expect(await ids("email_subject:-[Crossing,Other]")).toEqual(["a", "c"]);
  expect(await ids("posts_meta.meta_title:-missing")).toEqual(["b", "a", "c"]);
  expect(await ids("custom_excerpt:-missing")).toEqual([]);
  expect(await ids("-(email_subject:Crossing)")).toEqual(["a", "c"]);
  expect(await ids("featured:false", "published_at asc")).toEqual(["c", "b"]);
  expect(await ids(undefined, "featured desc,title ASC")).toEqual(["a", "b", "c"]);
  expect(await ids(undefined, "published_at desc")).toEqual(["a", "b", "c"]);
  expect(await ids(undefined, "unknown asc")).toEqual(["a", "b", "c"]);
  const many = Array.from({ length: 240 }, (_, i) => "missing" + i);
  const filter = "slug:[tide,harbor," + many.join(",") + ",channel]";
  expect(await ids(filter)).toEqual(["c", "a", "b"]);
  expect(await ids(filter, "slug asc")).toEqual(["b", "a", "c"]);
});

test("matches primary and additional tags and authors without duplicating posts", async () => {
  const fleetId = (await repo.findById("a"))!.primaryTag!.id;
  expect(await ids("tags.id:" + fleetId + "+tags.slug:weather")).toEqual([]);
  expect(await ids("tags.id:" + fleetId + "+tags.slug:fleet")).toEqual(["b", "a"]);
  expect(await ids("tag:fleet+tag:weather")).toEqual(["a"]);
  expect(await ids("tag:fleet+tags.visibility:internal")).toEqual([]);
  expect(await ids("tag:-null")).toEqual(["c"]);
  expect(await ids("primary_tag:-weather")).toEqual(["a"]);
  expect(await ids("tag:hash-proof")).toEqual(["b"]);
  expect(await ids("primary_tag:hash-proof")).toEqual([]);
  expect(await ids("tags:[weather+fleet]")).toEqual(["a"]);
  expect(await ids("tags:-weather")).toEqual(["b", "c"]);
  expect(await ids("tags:-[weather,hash-proof]")).toEqual(["c"]);
  expect(await ids("authors.id:writer+author:owner")).toEqual([]);
  expect(await ids("authors.id:writer+author:writer")).toEqual(["b", "a"]);
  expect(await ids("author:writer+author:owner")).toEqual(["a"]);
  expect(await ids("authors.slug:writer+primary_author:writer")).toEqual(["b"]);
  expect(await ids("authors:[writer,guest]")).toEqual(["b", "a"]);
  expect(await ids("author:-writer")).toEqual(["c"]);
});

test("a large gated post returns reading minutes without the protected suffix", async () => {
  const hidden = "Private ".repeat(110000);
  const saved = await repo.create(
    {
      ...base,
      id: "large",
      slug: "large",
      visibility: "paid",
      html: "<p>Lead</p><!--members-only--><p>" + hidden + "</p>",
    },
    "owner",
  );
  const result = await repo.listContent({ filter: "uuid:" + saved.uuid, page: 1, limit: 1 });
  expect(result.posts).toMatchObject([{ html: "<p>Lead</p>", readingTime: 400, access: false }]);
  expect(JSON.stringify(result)).not.toContain("Private");
});

function traceContentQueries() {
  const queries: string[] = [];
  const bindings: unknown[][] = [];
  const projected = createPostRepository(
    new Proxy(db, {
      get(target, key) {
        if (key === "prepare")
          return (query: string) => {
            queries.push(query);
            return new Proxy(target.prepare(query), {
              get(statement, method) {
                if (method === "bind")
                  return (...values: unknown[]) => {
                    bindings.push(values);
                    return statement.bind(...values);
                  };
                const value = Reflect.get(statement, method);
                return typeof value === "function" ? value.bind(statement) : value;
              },
            });
          };
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }),
  );
  return { projected, queries, bindings };
}

test("grouped title alternatives and a tag keep escaped text in D1 bindings", async () => {
  const title = "Deck \\ 'Starboard' and \\\"Port\\\",tag:other+notes";
  const other = "Captain's log \\";
  const tagged = { ...base, title, tags: [{ name: "Query Builder" }] };
  await repo.create({ ...tagged, id: "f", slug: "builder-bay" }, "owner");
  await repo.create({ ...tagged, title: other, id: "g", slug: "builder-cove" }, "owner");
  await repo.create({ ...tagged, tags: [], id: "h", slug: "builder-arch" }, "owner");

  // The wire filter from the pinned builder in content-client.test.ts.
  // Repository tests also run without the separate Ghost checkout.
  const filter = String.raw`(title:'Deck \ \'Starboard\' and \\"Port\\",tag:other+notes',title:'Captain\'s log \')+(tag:query-builder)`;
  const { projected, queries, bindings } = traceContentQueries();
  const result = await projected.listContent({
    filter,
    order: "slug asc",
    page: 1,
    limit: 1,
    body: false,
  });
  expect(result).toMatchObject({ total: 2, posts: [{ id: "f", title, html: "" }] });
  expect(queries.join(" ")).not.toMatch(/\bhtml\b|Deck|Captain/);
  const bytes = queries.map((sql) => Buffer.byteLength(sql));
  const peak = Math.max(...bindings.map((values) => values.length));
  // The page, total, tags, authors and tiers share the same filter in one batch.
  expect(queries).toHaveLength(5);
  expect(bindings).toHaveLength(queries.length);
  for (const values of bindings) {
    expect(values).toEqual(expect.arrayContaining([title, other, "query-builder"]));
  }
  console.log("Grouped title browse on local D1", { statements: queries.length, peak, bytes });
  expect(peak).toBeLessThanOrEqual(100);
  expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
});

test.each([3, 8])(
  "requires all %i tag joins and excludes blocked posts on local D1",
  async (size) => {
    const prefix = "join-" + size + "-";
    const required = Array.from({ length: size }, (_, i) => prefix + "tag-" + i);
    const blocked = prefix + "blocked";
    const save = async (suffix: string, names: string[]) => {
      const slug = prefix + suffix;
      const id = "id-" + slug;
      const tags = names.map((name) => ({ name }));
      const target = suffix === "page" ? createPostRepository(db, "page") : repo;
      const publishedAt = suffix === "draft" ? null : base.publishedAt;
      await target.create(
        { ...base, id, slug, tags, publishedAt },
        publishedAt ? "owner" : undefined,
      );
      expect(await target.findById(id)).toMatchObject({
        slug,
        status: publishedAt ? "published" : "draft",
        tags: names.map((slug) => ({ slug })),
      });
      return { id, slug };
    };
    const first = await save("bay", required);
    const second = await save("cove", [...required].reverse());
    for (const missing of required) {
      await save(
        "missing-" + missing,
        required.filter((tag) => tag !== missing),
      );
    }
    await save("excluded", [...required, blocked]);
    await save("draft", required);
    await save("page", required);

    // Reproduce the pinned builder's wire form without requiring the Ghost checkout.
    for (const key of ["tag", "tags.slug"]) {
      const terms = required.map((tag) => "(" + key + ":'" + tag + "')");
      const filter = [...terms, "(" + key + ":-'" + blocked + "')"].join("+");
      for (const order of ["slug asc", "slug desc"]) {
        const rows = order === "slug asc" ? [first, second] : [second, first];
        for (const page of [1, 2]) {
          const { projected, queries, bindings } = traceContentQueries();
          const result = await projected.listContent({
            filter,
            order,
            page,
            limit: 1,
            body: false,
          });
          expect(result.total).toBe(2);
          expect(result.posts.map(({ id, slug }) => ({ id, slug }))).toEqual([rows[page - 1]]);
          expect(queries).toHaveLength(5);
          expect(queries.join(" ")).not.toMatch(/\b(?:html|lexical)\b|join-\d-/);
          expect(bindings).toHaveLength(queries.length);
          for (const values of bindings) {
            expect(values).toEqual(expect.arrayContaining([...required, blocked]));
          }
          const peak = Math.max(...bindings.map((values) => values.length));
          const bytes = queries.map((query) => Buffer.byteLength(query));
          console.log("Repeated tag joins on local D1", {
            size,
            key,
            order,
            page,
            statements: queries.length,
            peak,
            bytes,
          });
          expect(peak).toBeLessThanOrEqual(100);
          expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
        }
      }
    }
  },
);

test("coauthor filters match one or both saved authors on local D1", async () => {
  // Match a fresh publication, with stored slugs for both staff records.
  await db.prepare("UPDATE staff_user SET slug = 'test' WHERE id = 'owner'").run();
  await db.prepare("UPDATE staff_user SET slug = 'maya-torres' WHERE id = 'writer'").run();
  const save = async (suffix: string, authorIds: string[]) => {
    const slug = "byline-" + suffix;
    const id = "id-" + slug;
    const target = suffix === "page" ? createPostRepository(db, "page") : repo;
    const publishedAt = suffix === "draft" ? null : base.publishedAt;
    const tags = [{ name: suffix === "other" ? "other" : "byline" }];
    await target.create(
      { ...base, id, slug, tags, authorIds, publishedAt },
      publishedAt ? "owner" : undefined,
    );
    expect(await target.findById(id)).toMatchObject({
      slug,
      status: publishedAt ? "published" : "draft",
      tags,
      authors: authorIds.map((id) => ({ id, slug: id === "owner" ? "test" : "maya-torres" })),
    });
    return { id, slug };
  };
  const both = ["owner", "writer"];
  const bay = await save("bay", both);
  const cove = await save("cove", [...both].reverse());
  const solo = await save("owner", ["owner"]);
  const writerOnly = await save("writer", ["writer"]);
  await save("draft", both);
  await save("page", both);
  await save("other", both);

  // The pinned builder's wire forms with the independent D1 fixture's writer ID.
  for (const [terms, matches, parameters] of [
    ["(author:'test')+(author:'maya-torres')", [bay, cove], ["test", "maya-torres"]],
    [
      "(authors.id:'writer')+(author:'maya-torres')",
      [bay, cove, writerOnly],
      ["writer", "maya-torres"],
    ],
    ["(authors.id:'writer')+(author:'test')", [], ["writer", "test"]],
    ["(primary_author:'test')+(author:'maya-torres')", [bay], ["test", "maya-torres"]],
    ["(author:'test')+(author:-'maya-torres')", [solo], ["test", "maya-torres"]],
  ] as const) {
    const filter = "(tag:'byline')+" + terms;
    for (const order of ["slug asc", "slug desc"]) {
      const rows = order === "slug asc" ? matches : [...matches].reverse();
      for (let page = 1; page <= Math.max(1, rows.length); page++) {
        const { projected, queries, bindings } = traceContentQueries();
        const result = await projected.listContent({ filter, order, page, limit: 1, body: false });
        expect(result.total).toBe(rows.length);
        expect(result.posts.map(({ id, slug }) => ({ id, slug }))).toEqual(
          rows.slice(page - 1, page),
        );
        // Check the owner lookup and all five filtered statements separately.
        expect(queries).toHaveLength(6);
        expect(queries.join(" ")).not.toMatch(
          /\b(?:html|lexical)\b|byline|maya-torres|'test'|'writer'/,
        );
        expect(bindings).toHaveLength(queries.length);
        expect(bindings[0]).toEqual([]);
        for (const values of bindings.slice(1)) {
          expect(values).toEqual(expect.arrayContaining(["byline", ...parameters]));
        }
        const peak = Math.max(...bindings.map((values) => values.length));
        const bytes = queries.map((query) => Buffer.byteLength(query));
        console.log("Coauthor browse on local D1", {
          filter,
          order,
          page,
          statements: queries.length,
          peak,
          bytes,
        });
        expect(peak).toBeLessThanOrEqual(100);
        expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
      }
    }
  }
});

test("paired primary tags and authors retain the outer tag on local D1", async () => {
  await db.prepare("UPDATE staff_user SET slug = 'test' WHERE id = 'owner'").run();
  await db.prepare("UPDATE staff_user SET slug = 'maya-torres' WHERE id = 'writer'").run();
  const save = async (suffix: string, names: string[], authorIds: string[]) => {
    const slug = "pair-" + suffix;
    const id = "id-" + slug;
    const target = suffix === "page" ? createPostRepository(db, "page") : repo;
    const publishedAt = suffix === "draft" ? null : base.publishedAt;
    const tags = names.map((name) => ({ name }));
    await target.create(
      { ...base, id, slug, tags, authorIds, publishedAt },
      publishedAt ? "owner" : undefined,
    );
    expect(await target.findById(id)).toMatchObject({
      slug,
      status: publishedAt ? "published" : "draft",
      tags: names.map((slug) => ({ slug })),
      authors: authorIds.map((id) => ({ id, slug: id === "owner" ? "test" : "maya-torres" })),
    });
    return { id, slug };
  };
  const inlet = ["inlet", "reef", "voyage"];
  const reef = ["reef", "inlet", "voyage"];
  const ownerFirst = ["owner", "writer"];
  const writerFirst = ["writer", "owner"];
  const bay = await save("bay", inlet, ownerFirst);
  await save("cape", inlet, writerFirst);
  const cove = await save("cove", reef, writerFirst);
  await save("dock", reef, ownerFirst);
  await save("other-inlet", inlet.slice(0, 2), ownerFirst);
  await save("other-reef", reef.slice(0, 2), writerFirst);
  await save("draft", inlet, ownerFirst);
  await save("page", reef, writerFirst);

  // Match the nested allOf calls in content-primary-pairs.test.ts without loading Ghost.
  const filter =
    "(tag:'voyage')+((primary_tag:'inlet')+(primary_author:'test')," +
    "(primary_tag:'reef')+(primary_author:'maya-torres'))";
  for (const order of ["slug asc", "slug desc"]) {
    const rows = order === "slug asc" ? [bay, cove] : [cove, bay];
    for (const page of [1, 2]) {
      const { projected, queries, bindings } = traceContentQueries();
      const result = await projected.listContent({ filter, order, page, limit: 1, body: false });
      expect(result.total).toBe(2);
      expect(result.posts.map(({ id, slug }) => ({ id, slug }))).toEqual([rows[page - 1]]);
      expect(queries).toHaveLength(6);
      expect(queries.join(" ")).not.toMatch(
        /\b(?:html|lexical)\b|voyage|inlet|reef|maya-torres|'test'/,
      );
      expect(bindings).toHaveLength(queries.length);
      expect(bindings[0]).toEqual([]);
      for (const values of bindings.slice(1)) {
        expect(values).toEqual(
          expect.arrayContaining(["voyage", "inlet", "reef", "test", "maya-torres"]),
        );
      }
      const peak = Math.max(...bindings.map((values) => values.length));
      const bytes = queries.map((query) => Buffer.byteLength(query));
      console.log("Primary pairs on local D1", {
        order,
        page,
        statements: queries.length,
        peak,
        bytes,
      });
      expect(peak).toBeLessThanOrEqual(100);
      expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
    }
  }
});

test("bare and qualified metadata titles retain missing values on negation in local D1", async () => {
  const title = `Captain's "Log",tag:other+notes`;
  const tagged = { ...base, tags: [{ name: "Query Metadata" }] };
  for (const [id, slug, ordinary, meta_title] of [
    ["f", "meta-anchorage", "Anchorage", title],
    ["g", "meta-bay", "Bay", title],
    ["h", "meta-cove", title, "Different notes"],
    ["i", "meta-empty", "No metadata", null],
  ] as const) {
    await repo.create({ ...tagged, id, slug, title: ordinary, meta_title }, "owner");
    expect(await repo.findContentBySlug(slug, false)).toMatchObject({
      id,
      title: ordinary,
      meta_title,
      tags: tagged.tags,
    });
  }
  await repo.create({ ...base, id: "j", slug: "meta-other", meta_title: title }, "owner");
  await repo.create({
    ...tagged,
    id: "k",
    slug: "meta-draft",
    meta_title: title,
    publishedAt: null,
  });
  await createPostRepository(db, "page").create(
    { ...tagged, id: "l", slug: "meta-page", meta_title: title },
    "owner",
  );

  // Use the pinned builder's wire form without loading Ghost in the D1 tests.
  const literal = String.raw`'Captain\'s \"Log\",tag:other+notes'`;
  for (const key of ["meta_title", "posts_meta.meta_title"]) {
    for (const negative of [false, true]) {
      const filter = "(" + key + ":" + (negative ? "-" : "") + literal + ")+(tag:query-metadata)";
      const matches = negative ? ["h", "i"] : ["f", "g"];
      for (const order of ["slug asc", "slug desc"]) {
        const expected = order === "slug asc" ? matches : [...matches].reverse();
        for (const page of [1, 2]) {
          const { projected, queries, bindings } = traceContentQueries();
          const result = await projected.listContent({
            filter,
            order,
            page,
            limit: 1,
            body: false,
          });
          expect(result.total).toBe(2);
          expect(result.posts.map((row) => row.id)).toEqual([expected[page - 1]]);
          expect(queries).toHaveLength(5);
          expect(queries.join(" ")).not.toMatch(/\bhtml\b|Captain|query-metadata/);
          expect(bindings).toHaveLength(queries.length);
          for (const values of bindings) {
            expect(values).toEqual(expect.arrayContaining([title, "query-metadata"]));
          }
          const peak = Math.max(...bindings.map((values) => values.length));
          const bytes = queries.map((query) => Buffer.byteLength(query));
          console.log("Metadata title on local D1", {
            key,
            negative,
            order,
            page,
            statements: queries.length,
            peak,
            bytes,
          });
          expect(peak).toBeLessThanOrEqual(100);
          expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
        }
      }
    }
  }
});

test("quoted slug lists bind JSON for membership and first-occurrence order on local D1", async () => {
  for (const slug of ["builder-bay", "builder-cove", "builder-near", "builder-unlisted"]) {
    await repo.create({ ...base, id: slug, slug, tags: [{ name: "Query Builder" }] }, "owner");
  }
  // Use the same wire filters as the pinned builder in content-client.test.ts.
  // This package also runs without the separate Ghost checkout.
  for (const size of [99, 100, 101, 243]) {
    const slugs = [
      "builder-cove",
      "builder-arch",
      "builder-draft",
      "builder-page",
      ...Array.from({ length: size - 7 }, (_, i) => "missing-" + i),
      "builder-near",
      "builder-cove",
      "builder-bay",
    ];
    expect(slugs).toHaveLength(size);
    const filter = "(slug:['" + slugs.join("','") + "'])+(tag:query-builder)";
    const json = JSON.stringify(slugs);
    for (const order of [undefined, "slug asc"]) {
      const { projected, queries, bindings } = traceContentQueries();
      const result = await projected.listContent({ filter, order, page: 1, limit: 2, body: false });
      expect(result.total).toBe(3);
      expect(result.posts.map((row) => row.slug)).toEqual(
        order ? ["builder-bay", "builder-cove"] : ["builder-cove", "builder-near"],
      );
      expect(queries).toHaveLength(5);
      expect(queries.join(" ")).not.toMatch(/\bhtml\b|builder-|missing-|query-builder/);
      // Every statement filters with one list. Only the page and its three
      // relation reads need a second binding when ordering by the list.
      expect(bindings).toHaveLength(queries.length);
      for (const values of bindings) expect(values).toContain("query-builder");
      const copies = bindings.map((values) => values.filter((value) => value === json).length);
      expect(copies).toEqual(order ? [1, 1, 1, 1, 1] : [2, 1, 2, 2, 2]);
      const peak = Math.max(...bindings.map((values) => values.length));
      const bytes = queries.map((query) => Buffer.byteLength(query));
      console.log("Quoted slug browse on local D1", {
        size,
        order: order ?? "first occurrence",
        statements: queries.length,
        peak,
        listBytes: Buffer.byteLength(json),
        bytes,
      });
      expect(peak).toBeLessThanOrEqual(100);
      expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
    }
  }
});

test("repeated Content post order terms keep the final slug key on local D1", async () => {
  const tagged = { ...base, tags: [{ name: "Query Builder" }] };
  for (const [id, slug, featured] of [
    ["f", "builder-bay", false],
    ["g", "builder-cove", false],
    ["h", "builder-near", false],
    ["i", "builder-aboard", true],
    ["j", "builder-unlisted", false],
  ] as const) {
    await repo.create({ ...tagged, id, slug, featured }, "owner");
    expect(await repo.findContentBySlug(slug, false)).toMatchObject({
      id,
      slug,
      featured,
      tags: tagged.tags,
    });
  }
  await repo.create({ ...base, id: "k", slug: "builder-arch" }, "owner");
  await repo.create({ ...tagged, id: "l", slug: "builder-draft", publishedAt: null });
  await createPostRepository(db, "page").create(
    { ...tagged, id: "m", slug: "builder-page" },
    "owner",
  );

  // Match the pinned builder's wire form without loading Ghost in the database tests.
  const slugs = [
    "builder-cove",
    "builder-arch",
    "builder-draft",
    "builder-page",
    "builder-aboard",
    "builder-near",
    "builder-bay",
  ];
  const filter = "(slug:['" + slugs.join("','") + "'])+(tag:query-builder)";
  for (const count of [15, 16, 17]) {
    for (const direction of ["asc", "desc"]) {
      const order = "featured asc,".repeat(count - 1) + "slug " + direction;
      const expected = direction === "asc" ? ["f", "g", "h", "i"] : ["h", "g", "f", "i"];
      for (const page of [1, 2]) {
        const { projected, queries, bindings } = traceContentQueries();
        const result = await projected.listContent({ filter, order, page, limit: 2, body: false });
        expect(result.total).toBe(4);
        expect(result.posts.map((row) => row.id)).toEqual(expected.slice((page - 1) * 2, page * 2));
        expect(queries).toHaveLength(5);
        expect(queries.join(" ")).not.toMatch(/\bhtml\b|builder-|query-builder/);
        expect(bindings).toHaveLength(queries.length);
        for (const values of bindings) {
          expect(values).toEqual(expect.arrayContaining([JSON.stringify(slugs), "query-builder"]));
        }
        const peak = Math.max(...bindings.map((values) => values.length));
        const bytes = queries.map((query) => Buffer.byteLength(query));
        console.log("Repeated order on local D1", {
          count,
          direction,
          page,
          statements: queries.length,
          peak,
          bytes,
        });
        expect(peak).toBeLessThanOrEqual(100);
        expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
      }
    }
  }
});

test("Content post order keeps precedence, length and column limits without changing pages or Admin", async () => {
  const before = await publicRevision(db);
  const excessive = { code: "FILTER_UNSUPPORTED" };
  const distinct = [
    "slug",
    "id",
    "uuid",
    "title",
    "type",
    "status",
    "visibility",
    "featured",
    "feature_image",
    "comment_id",
    "canonical_url",
    "custom_excerpt",
    "created_at",
    "updated_at",
    "published_at",
    "auto_excerpt",
    "reading_time",
  ].map((key) => key + " asc");
  await expect(ids(undefined, distinct.join(","))).rejects.toMatchObject(excessive);
  const order = "featured asc,".repeat(16) + "slug desc";
  expect(await ids(undefined, "featured asc,featured desc,slug desc")).toEqual(["a", "c", "b"]);
  expect(await ids(undefined, "featured desc,featured asc,slug desc")).toEqual(["c", "b", "a"]);
  expect(await ids(undefined, "featured asc,slug desc,featured desc")).toEqual(["a", "c", "b"]);
  expect(await ids(undefined, "html asc," + order)).toEqual(["c", "b", "a"]);
  expect(await ids(undefined, order.padEnd(1024))).toEqual(["c", "b", "a"]);
  await expect(ids(undefined, order.padEnd(1025))).rejects.toMatchObject(excessive);
  const pages = createPostRepository(db, "page");
  await expect(
    pages.listContentPages({ page: 1, limit: 2, query: { order } }),
  ).rejects.toMatchObject(excessive);
  await expect(repo.listAdmin(1, 2, { query: { order } })).rejects.toMatchObject(excessive);
  await expect(repo.listPublic({ page: 1, limit: 2, query: { order } })).rejects.toMatchObject(
    excessive,
  );
  expect(await publicRevision(db)).toBe(before);
});

test("nested primary tag and featured alternatives keep both relations on local D1", async () => {
  // Use a stored owner slug as on a new publication. The standard owner is legacy.
  await db.prepare("UPDATE staff_user SET slug = 'test' WHERE id = 'owner'").run();
  const fleet = { name: "Query Fleet" };
  const weather = { name: "Weather" };
  for (const [id, slug, featured, tags, visibility] of [
    ["f", "query-markers", false, [weather, fleet], "public"],
    ["g", "query-opening", true, [fleet, weather], "public"],
    ["h", "query-members", false, [fleet, weather], "members"],
    ["i", "query-paid", false, [fleet, weather], "paid"],
  ] as const) {
    await repo.create({ ...base, id, slug, featured, tags: [...tags], visibility }, "owner");
    expect(await repo.findContentBySlug(slug, false)).toMatchObject({
      id,
      featured,
      visibility,
      authors: [{ slug: "test" }],
      primaryTag: tags[0],
      tags,
    });
  }

  // Exact wire filters from the two calls to allOf in content-client.test.ts.
  // Keep these measurements independent of a Ghost checkout.
  for (const [tag, author, expected] of [
    ["query-fleet", "test", ["f", "g"]],
    ["query-fleet", "missing-author", []],
    ["missing-tag", "test", []],
  ] as const) {
    const filter =
      "(tag:" + tag + ")+((primary_tag:weather,featured:true)+(author:" + author + "))";
    for (const order of ["slug asc", "slug desc"]) {
      const ids = order === "slug asc" ? expected : [...expected].reverse();
      for (const page of ids.length ? [1, 2] : [1]) {
        const { projected, queries, bindings } = traceContentQueries();
        const result = await projected.listContent({ filter, order, page, limit: 1, body: false });
        expect(result.total).toBe(ids.length);
        expect(result.posts.map((post) => post.id)).toEqual(ids.slice(page - 1, page));
        // Author slug lookup precedes the page, count, tags, authors and tiers.
        expect(queries).toHaveLength(6);
        expect(queries.join(" ")).not.toMatch(/\bhtml\b|query-fleet|missing-|weather|'test'/);
        expect(bindings).toHaveLength(queries.length);
        expect(bindings[0]).toEqual([]);
        for (const values of bindings.slice(1)) {
          expect(values).toEqual(expect.arrayContaining([tag, "weather", author]));
        }
        const peak = Math.max(...bindings.map((values) => values.length));
        const bytes = queries.map((query) => Buffer.byteLength(query));
        console.log("Nested relation browse on local D1", {
          filter,
          order,
          page,
          statements: queries.length,
          peak,
          bytes,
        });
        expect(peak).toBeLessThanOrEqual(100);
        expect(Math.max(...bytes)).toBeLessThanOrEqual(100_000);
      }
    }
  }
});

test("narrow projections skip HTML in the D1 selection and omit computed reading time", async () => {
  const { projected, queries } = traceContentQueries();
  const { posts } = await projected.listContent({ page: 1, limit: 100, body: false });
  expect(posts).toMatchObject([
    { slug: "channel", access: false, html: "", readingTime: undefined },
    { slug: "harbor", access: true, html: "", readingTime: undefined },
    { slug: "tide", access: false, html: "", readingTime: undefined },
  ]);
  expect(await projected.findContentById("a", false)).toEqual(posts[1]);
  expect(await projected.findContentBySlug("channel", false)).toEqual(posts[0]);
  expect(queries.join(" ")).toMatch(/select/i);
  expect(queries.join(" ")).not.toMatch(/\bhtml\b/i);
  expect(await projected.findContentById("a")).toMatchObject({ html: base.html, readingTime: 0 });
  expect(queries.join(" ")).toMatch(/\bhtml\b/i);
});

test("matches stored values and distinguishes post columns from metadata", async () => {
  expect(await ids("comment_id:b")).toEqual(["b"]);
  expect(await ids("posts.comment_id:b+posts_meta.email_subject:Crossing")).toEqual(["b"]);
  expect(await ids("posts.canonical_url:null+posts_meta.meta_title:null")).toEqual(["b", "a", "c"]);
  for (const key of [
    "reading_time",
    "auto_excerpt",
    "custom_template",
    "codeinjection_head",
    "codeinjection_foot",
    "frontmatter",
    "feature_image_caption",
    "posts_meta.frontmatter",
    "posts.reading_time",
  ])
    expect(await ids(key + ":null"), key).toEqual(["b", "a", "c"]);
  expect(await ids("reading_time:0")).toEqual([]);
  for (const key of ["feature_image", "accent_color", "codeinjection_head", "codeinjection_foot"]) {
    expect(await ids("tags." + key + ":null"), key).toEqual(["b", "a"]);
  }
  for (const key of [
    "posts.meta_title",
    "posts_meta.canonical_url",
    "posts.frontmatter",
    "posts_meta.reading_time",
  ]) {
    await expect(ids(key + ":null")).rejects.toMatchObject({ code: "SQLITE_ERROR" });
  }
});

test("drops restricted filters, negated groups and order suffixes without using hidden bytes", async () => {
  for (const filter of [
    "authors.email:~'@'",
    "authors.password.x:guess",
    "primary_author.status:active",
    "authors.roles.name:Owner",
    "tags.created_at:null",
    "show_title_and_feature_image:false",
    "published_by:owner",
    "post_revisions.author_id:owner",
    "-(authors.email:~'@')",
    "posts.html:~'Paid body'",
    "lexical:~'Paid body'",
    "plaintext:~'Paid body'",
  ]) {
    expect(await ids(filter), filter).toEqual(["b", "a", "c"]);
    expect(await ids("featured:true+(" + filter + ")")).toEqual(["a"]);
  }
  for (const order of [
    "email_only asc",
    "recipient_filter asc",
    "by asc",
    "show_title_and_feature_image desc",
    "html asc",
  ])
    expect(await ids(undefined, order), order).toEqual(["b", "a", "c"]);
});

test("rejects unsupported keys and excessive queries without changing publication data", async () => {
  const revision = await publicRevision(db);
  for (const [filter, code] of [
    ["featured:", "FILTER_SYNTAX"],
    ["tag:(", "FILTER_SYNTAX"],
    ["not_a_column:x", "SQLITE_ERROR"],
    ["access:true", "SQLITE_ERROR"],
    ["tag.slug:fleet", "SQLITE_ERROR"],
    ["__proto__:x", "SQLITE_ERROR"],
    [Array(33).fill("tag:fleet").join("+"), "FILTER_UNSUPPORTED"],
    ["-(".repeat(11) + "tag:fleet" + ")".repeat(11), "FILTER_UNSUPPORTED"],
    ["slug:" + "a".repeat(8192), "FILTER_UNSUPPORTED"],
  ])
    await expect(ids(filter)).rejects.toMatchObject({ code });
  expect(await ids("title:'x\\' OR 1=1 --'")).toEqual([]);
  await expect(repo.listContent({ page: 1, limit: 101 })).rejects.toThrow(RangeError);
  expect(await publicRevision(db)).toBe(revision);
  expect(await ids()).toEqual(["b", "a", "c"]);
});

test.each(["post", "page"] as const)(
  "Admin %s browse orders related rows and counts within the matching status and byline",
  async (type) => {
    const entries = createPostRepository(db, type);
    if (type === "page") {
      await entries.create(
        { ...base, id: "z", slug: "channel-page", title: "Channel", tags: [{ name: "Fleet" }] },
        "owner",
      );
      await entries.create({ ...base, id: "y", slug: "draft-page" });
    }
    const browse = (page: number, filter: string) =>
      entries.listAdmin(page, 1, { formats: [], query: { filter, order: "title asc" } });
    const filter = "tag:fleet+status:published+author:" + (type === "page" ? "owner" : "writer");
    const first = await browse(1, filter);
    expect(first.total).toBe(2);
    expect(first.rows).toMatchObject([
      {
        type,
        title: "Channel",
        tags: type === "page" ? [{ slug: "fleet" }] : [{ slug: "hash-proof" }, { slug: "fleet" }],
        authors: [{ slug: type === "page" ? "owner" : "writer" }],
      },
    ]);
    expect(first.rows[0]).not.toHaveProperty("lexical");
    expect(await browse(2, filter)).toMatchObject({
      total: 2,
      rows: [{ type, title: base.title, tags: [{ slug: "fleet" }, { slug: "weather" }] }],
    });
    expect(await browse(3, filter)).toEqual({ total: 2, rows: [] });
    expect(await browse(1, "status:draft+tag:fleet")).toMatchObject({
      total: 1,
      rows: [{ type, status: "draft" }],
    });
  },
);

test("only keyed page reads return published UUIDs alongside the anonymous preview", async () => {
  const pages = createPostRepository(db, "page");
  const page = await pages.create({
    ...base,
    id: "timetable",
    slug: "sailings",
    visibility: "members",
    html: "<p>Lead</p><!--members-only--><p>Members timetable</p>",
  });
  const byId = () => pages.findContentPage({ id: page.id });
  const bySlug = () => pages.findContentPage({ slug: page.slug });
  const browse = () =>
    pages.listContentPages({ page: 1, limit: 1, query: { filter: "slug:sailings" } });
  expect(await byId()).toBeNull();
  expect(await bySlug()).toBeNull();
  expect(await browse()).toEqual({ total: 0, posts: [] });
  expect(await pages.findContentPage({ id: "a" })).toBeNull();
  const published = (await pages.edit(page.id, page.updatedAt, { status: "published" }))!;
  const row = await byId();
  expect(row).toMatchObject({ uuid: page.uuid, html: "<p>Lead</p>", access: false });
  expect(row).not.toHaveProperty("lexical");
  expect(row).not.toHaveProperty("email_subject");
  expect(await bySlug()).toEqual(row);
  expect(await browse()).toEqual({ total: 1, posts: [row] });
  expect(await pages.findPublicById(page.id, "anonymous")).not.toHaveProperty("uuid");
  const reader = await pages.listPublic({ page: 1, limit: 10, reader: "member" });
  expect(reader.posts.map((post) => post.id)).toContain(page.id);
  for (const post of reader.posts) expect(post).not.toHaveProperty("uuid");
  const paid = (await pages.edit(page.id, published.updatedAt, {
    visibility: "paid",
    ...content("Subscribers only"),
  }))!;
  expect(await bySlug()).toMatchObject({ uuid: page.uuid, html: "", access: false });
  await pages.edit(page.id, paid.updatedAt, { status: "draft" });
  expect(await byId()).toBeNull();
  expect(await bySlug()).toBeNull();
  expect(await browse()).toEqual({ total: 0, posts: [] });
});

test("Content pages keep the public scope and gated body through filtering and ordering", async () => {
  const pages = createPostRepository(db, "page");
  await pages.create({
    ...base,
    id: "draft-page",
    slug: "draft-page",
    title: "Zinc",
  });
  await pages.create(
    {
      ...base,
      id: "gated",
      slug: "gated",
      title: "Tour",
      authorId: "writer",
      tags: [{ name: "Fleet" }],
      visibility: "members",
      html: "<p>Secret</p>",
    },
    "writer",
  );
  const browse = (filter: string | string[], order?: string) =>
    pages.listContentPages({ page: 1, limit: 1, query: { filter, order } });
  const filtered = "status:draft+tag:fleet";
  expect(await browse(filtered, "title desc")).toMatchObject({
    total: 2,
    posts: [{ title: "Tour", html: "", access: false, authors: [{ slug: "writer" }] }],
  });
  expect(await browse(["author:writer", "tag:missing"])).toMatchObject({
    total: 1,
    posts: [{ id: "gated" }],
  });
  for (const order of ["email_subject desc", "subject desc", "html desc"]) {
    expect(await browse("posts_meta.email_subject:Hidden", order)).toMatchObject({
      total: 2,
      posts: [{ id: "e", html: base.html }],
    });
  }
  const original = (await pages.findById("e"))!;
  expect(await pages.listContentPages({ page: 1, limit: 1, query: { body: false } })).toMatchObject(
    {
      posts: [{ id: "e", uuid: original.uuid, html: "" }],
    },
  );
  expect((await pages.listPublic({ page: 1, limit: 1 })).posts[0].html).toBe(base.html);
});

test("invalid listing options leave revisions, drafts and relations intact", async () => {
  const before = await publicRevision(db);
  const draft = await repo.findById("d");
  await expect(repo.listAdmin(1, 1, { query: { filter: ["tag:[x", "y]"] } })).rejects.toMatchObject(
    {
      code: "FILTER_SYNTAX",
    },
  );
  await expect(
    repo.listAdmin(1, 1, { query: { filter: "authors.password:ignored" } }),
  ).rejects.toMatchObject({
    code: "FILTER_KEY_REFUSED",
  });
  await expect(
    repo.listAdmin(1, 1, { query: { order: "title desc,token asc" } }),
  ).rejects.toMatchObject({
    code: "ORDER_RESTRICTED",
  });
  expect(await publicRevision(db)).toBe(before);
  expect(await repo.findById("d")).toEqual(draft);
});
