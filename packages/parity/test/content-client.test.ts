import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { request, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const api = "/ghost/api/content/";
const GhostContentAPI = createRequire(import.meta.url)("@tryghost/content-api");
const tag = "query-fleet";
const group = "tag:" + tag;
const lead = "The harbor opens at seven.";
const membersBody = "Member timetable behind the gate.";
const paidBody = "Paid crossing details behind the gate.";
const june = "2022-06-11T12:00:00.000Z";
const may = "2022-05-11T12:00:00.000Z";
const subject = "A different subject for subscribers";

type Fields = Record<string, unknown>;
type Pagination = {
  page: number;
  limit: number;
  pages: number;
  total: number;
  next: number | null;
  prev: number | null;
};
type Browse = Fields[] & { meta: { pagination?: Pagination } };
type Endpoint = {
  read(identifier: { id: string } | { slug: string }, options?: Fields): Promise<Fields>;
  browse(options?: Fields): Promise<Browse>;
};
type ClientError = Error & {
  response?: { status: number; data: unknown };
};
type AdminRecord = {
  id: string;
  uuid: string;
  slug: string;
  title: string;
  created_at: string;
  updated_at: string;
  published_at: string;
};

const contentDate = (date: string) => new Date(date).toISOString().replace(/Z$/, "+00:00");

async function checked(response: APIResponse, status: number) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function successful<T>(operation: Promise<T>, label: string): Promise<T> {
  return operation.catch((error: ClientError) => {
    // The transport error also carries a request URL containing the key.
    throw new Error(label + " failed (" + (error.response?.status ?? "no HTTP response") + ")");
  });
}

function errorBody(type: string, message: string, context: string | null, code: string | null) {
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

async function rejected(
  operation: Promise<unknown>,
  status: number,
  body: ReturnType<typeof errorBody>,
) {
  const error: unknown = await operation.then(
    () => null,
    (cause: unknown) => cause,
  );
  expect(error instanceof Error).toBe(true);
  const { response, name, message } = error as ClientError;
  expect(response?.status).toBe(status);
  expect(response?.data).toEqual(body);
  expect(name).toBe(body.errors[0].type);
  expect(message).toBe(body.errors[0].message);
}

function expectPage(result: Browse, slugs: string[], pagination: Pagination) {
  expect([...result]).toEqual(slugs.map((slug) => ({ slug })));
  expect(result.meta).toEqual({ pagination });
}

async function checkPostQueryProtocol(
  client: Endpoint,
  publicationOrigin: string,
  key: string,
  slug: string,
) {
  for (const [option, invalid, rule] of [
    ["page", "-1", "matches"],
    ["limit", "-1", "matches"],
    ["order", "title!", "matches"],
    ["formats", "invalid-format", "AllowedValues"],
  ] as const) {
    const target = rule === "AllowedValues" ? option : option + " undefined." + option;
    await rejected(
      client.browse({ [option]: invalid }),
      422,
      errorBody(
        "ValidationError",
        "Validation error, cannot list posts.",
        "Validation (" + rule + ") failed for " + target,
        null,
      ),
    );
  }
  await rejected(
    client.browse({ filter: "unknown_content_field:true" }),
    400,
    errorBody(
      "BadRequestError",
      "Request not understood error, cannot list posts.",
      "Could not understand request.",
      "SQLITE_ERROR",
    ),
  );

  const path = api + "posts/slug/" + slug + "/?" + new URLSearchParams({ key, fields: "slug" });
  const origin = "https://reader.example.test";
  // Miniflare's internal worker proxy rejects a foreign Origin. Exercise the
  // publication's HTTP listener for browser preflights on both targets.
  const raw = (path: string, init: RequestInit) =>
    fetch(publicationOrigin + path, { redirect: "manual", ...init });
  const redirected = await raw(path.replace("/?", "?"), {});
  expect(redirected.status).toBe(301);
  expect(redirected.headers.get("location") === path, "Keep query parameters on redirect").toBe(
    true,
  );
  const preflight = await raw(api + "posts/slug/" + slug + "/", {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "accept-version",
    },
  });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
  expect(preflight.headers.get("access-control-allow-methods")).toBe(
    "GET,HEAD,PUT,PATCH,POST,DELETE",
  );
  expect(preflight.headers.get("access-control-allow-headers")).toBe("accept-version");
  expect(preflight.headers.get("content-version")).toBe("v6.85");
  expect(await preflight.text()).toBe("");
  for (const method of ["GET", "HEAD"]) {
    const response = await raw(path, {
      method,
      headers: { Origin: origin, "Accept-Version": "v6.0" },
    });
    expect(response.status, method).toBe(200);
    expect(response.headers.get("access-control-allow-origin"), method).toBe("*");
    expect(response.headers.get("content-version"), method).toBe("v6.85");
    if (method === "GET") expect(await response.json()).toEqual({ posts: [{ slug }] });
    else expect(await response.text()).toBe("");
  }
}

function leadingPaywall(text: string) {
  const document = JSON.parse(content(text).lexical);
  document.root.children.unshift({ type: "paywall", version: 1 });
  return JSON.stringify(document);
}

function nqlBuilder(): {
  escapeNqlString(value: string): string;
  allOf(...filters: (string | undefined)[]): string | undefined;
} {
  // Only the dedicated NQL modes load the verified source checkout. Run the
  // original builder in Node, outside both applications and the Worker bundle.
  const root =
    process.env.PARITY_GHOST_ROOT ??
    fileURLToPath(new URL("../../../upstream/ghost/", import.meta.url));
  return createRequire(import.meta.url)(join(root, "packages/nql-string/src/index.ts"));
}

async function checkNestedRelations(
  posts: Endpoint,
  opening: AdminRecord,
  markers: AdminRecord,
  members: AdminRecord,
  paid: AdminRecord,
) {
  const { allOf } = nqlBuilder();
  const browse = (filter: string, order: string, page: number, limit = 1) =>
    successful(
      posts.browse({ filter, order, page, limit, fields: "id,slug,featured" }),
      "Nested relation filter",
    );
  // Weather is secondary on the featured post and on both unfeatured decoys.
  // Verify that all four match the tags and author before narrowing the query.
  const fleet = allOf(group, "tag:weather", "author:test");
  assert(fleet);
  const matches = [
    { id: markers.id, slug: "query-markers", featured: false },
    { id: opening.id, slug: "query-opening", featured: true },
  ];
  expect([...(await browse(fleet, "slug asc", 1, 4))]).toEqual([
    matches[0],
    { id: members.id, slug: "query-members", featured: false },
    matches[1],
    { id: paid.id, slug: "query-paid", featured: false },
  ]);

  for (const [tagSlug, author] of [
    [tag, "test"],
    [tag, "missing-author"],
    ["missing-tag", "test"],
  ]) {
    const nested = allOf("primary_tag:weather,featured:true", "author:" + author);
    const built = allOf("tag:" + tagSlug, nested);
    assert(built);
    const hit = tagSlug === tag && author === "test";
    // Removing the grouping lets markers bypass the author and opening bypass the tag.
    const filter =
      import.meta.env.MODE === "changed-nql-relations" ? built.replace(/[()]/g, "") : built;
    for (const order of ["slug asc", "slug desc"]) {
      const rows = order === "slug asc" ? matches : [...matches].reverse();
      for (const page of hit ? [1, 2] : [1]) {
        const result = await browse(filter, order, page);
        const label = built + ", " + order + ", page " + page;
        expect.soft({ rows: [...result], meta: result.meta }, label).toEqual({
          rows: hit ? [rows[page - 1]] : [],
          meta: {
            pagination: {
              page,
              limit: 1,
              pages: hit ? 2 : 1,
              total: hit ? 2 : 0,
              next: hit && page === 1 ? 2 : null,
              prev: page === 2 ? 1 : null,
            },
          },
        });
      }
    }
  }
}

async function checkTagJoins(
  posts: Endpoint,
  create: (resource: "posts" | "pages", fields: object) => Promise<AdminRecord>,
) {
  const { allOf, escapeNqlString } = nqlBuilder();
  for (const size of [3, 8]) {
    const prefix = "join-" + size + "-";
    const required = Array.from({ length: size }, (_, i) => prefix + "tag-" + i);
    const blocked = prefix + "blocked";
    const save = async (suffix: string, tags: string[]) => {
      const slug = prefix + suffix;
      const status = suffix === "draft" ? "draft" : "published";
      const record = await create(suffix === "page" ? "pages" : "posts", {
        slug,
        title: slug,
        status,
        tags,
        lexical: content("Tag membership").lexical,
      });
      expect(record).toMatchObject({ slug, status, tags: tags.map((slug) => ({ slug })) });
      return { id: record.id, slug };
    };
    const first = await save("bay", required);
    const second = await save("cove", [...required].reverse());
    const misses = [];
    for (const missing of required) {
      misses.push(
        await save(
          "missing-" + missing,
          required.filter((tag) => tag !== missing),
        ),
      );
    }
    await save("excluded", [...required, blocked]);
    await save("draft", required);
    await save("page", required);

    for (const key of ["tag", "tags.slug"]) {
      const terms = required.map((tag) => key + ":" + escapeNqlString(tag));
      const exclude = key + ":-" + escapeNqlString(blocked);
      const built = allOf(...terms, exclude);
      assert(built);
      const changed = import.meta.env.MODE === "changed-nql-joins";
      const filter = changed ? allOf(...terms.slice(0, -1), exclude) : built;
      assert(filter);
      if (changed) {
        // Prove exactly which post enters before checking the original page contract.
        const result = await successful(
          posts.browse({ filter, fields: "id,slug", order: "slug asc", limit: 3 }),
          filter,
        );
        expect([...result]).toEqual([first, second, misses.at(-1)]);
        expect(result.meta.pagination?.total).toBe(3);
      }
      for (const order of ["slug asc", "slug desc"]) {
        const rows = order === "slug asc" ? [first, second] : [second, first];
        for (const page of [1, 2]) {
          const label = built + ", " + order + ", page " + page;
          const result = await successful(
            posts.browse({ filter, fields: "id,slug", order, page, limit: 1 }),
            label,
          );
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
    }
  }
}

async function checkMetadataFilters(
  posts: Endpoint,
  create: (resource: "posts" | "pages", fields: object) => Promise<AdminRecord>,
  ghostSql?: (statement: string) => void,
) {
  const { allOf, escapeNqlString } = nqlBuilder();
  const title = `Captain's "Log",tag:other+notes`;
  const save = async (
    slug: string,
    ordinary: string,
    metadata: string | null,
    options: { draft?: boolean; tag?: string; page?: boolean } = {},
  ) => {
    const status = options.draft ? "draft" : "published";
    const name = options.tag ?? "Query Metadata";
    const record = await create(options.page ? "pages" : "posts", {
      slug,
      title: ordinary,
      ...(metadata === null ? {} : { meta_title: metadata }),
      tags: [name],
      status,
      lexical: content("Publication notes").lexical,
    });
    expect(record).toMatchObject({
      slug,
      title: ordinary,
      meta_title: metadata,
      tags: [{ name }],
      status,
    });
    return { id: record.id, slug };
  };
  const first = await save("meta-anchorage", "Anchorage", title);
  const second = await save("meta-bay", "Bay", title);
  const decoy = await save("meta-cove", title, "Different notes");
  const missing = await save("meta-empty", "No metadata", null);
  await save("meta-other", "Other", title, { tag: "Other" });
  await save("meta-draft", "Draft", title, { draft: true });
  await save("meta-page", "Page", title, { page: true });

  // A null API field alone cannot distinguish an absent row from an empty column.
  ghostSql?.(`CREATE TEMP TABLE absent_meta (n INTEGER CHECK (n = 1));
    INSERT INTO absent_meta SELECT count(*) FROM posts p
      LEFT JOIN posts_meta m ON m.post_id = p.id WHERE p.slug = 'meta-empty' AND m.id IS NULL;`);
  for (const key of ["meta_title", "posts_meta.meta_title"]) {
    for (const negative of [false, true]) {
      const predicate = key + ":" + (negative ? "-" : "") + escapeNqlString(title);
      const built = allOf(predicate, "tag:query-metadata");
      assert(built);
      const filter =
        import.meta.env.MODE === "changed-nql-meta" ? built.replace(key + ":", "title:") : built;
      const matches = negative ? [decoy, missing] : [first, second];
      for (const order of ["slug asc", "slug desc"]) {
        const rows = order === "slug asc" ? matches : [...matches].reverse();
        for (const page of [1, 2]) {
          const label = built + ", " + order + ", page " + page;
          const result = await successful(
            posts.browse({ filter, fields: "id,slug", order, page, limit: 1 }),
            label,
          );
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
    }
  }
}

async function checkBuiltFilters(
  posts: Endpoint,
  create: (resource: "posts" | "pages", fields: object) => Promise<AdminRecord>,
) {
  const { escapeNqlString, allOf } = nqlBuilder();

  const title = "Deck \\ 'Starboard' and \\\"Port\\\",tag:other+notes";
  const other = "Captain's log \\";
  const common = {
    title,
    status: "published",
    tags: ["Query Builder"],
    lexical: content("Test the exact title.").lexical,
  };
  const first = await create("posts", { ...common, slug: "builder-bay" });
  const second = await create("posts", { ...common, title: other, slug: "builder-cove" });
  const outside = await create("posts", { ...common, slug: "builder-arch", tags: ["Other"] });
  const near = await create("posts", { ...common, title: title + "x", slug: "builder-near" });
  // A matching tag alone must not admit a published post missing from the list.
  await create("posts", { ...common, title: "Unlisted ferry", slug: "builder-unlisted" });
  const draft = await create("posts", { ...common, status: "draft", slug: "builder-draft" });
  const pageRecord = await create("pages", { ...common, slug: "builder-page" });
  expect([first.title, second.title, outside.title]).toEqual([title, other, title]);
  // The independent D1 cost check uses these exact slugs in the wire filter.
  expect([first, second, outside, near, draft, pageRecord].map((row) => row.slug)).toEqual([
    "builder-bay",
    "builder-cove",
    "builder-arch",
    "builder-near",
    "builder-draft",
    "builder-page",
  ]);

  const predicate = (value: string) => "title:" + escapeNqlString(value);
  const browse = (filter: string, order = "slug asc", page = 1, limit = 2) =>
    successful(
      posts.browse({ filter, order, page, limit, fields: "id,title,slug" }),
      "Built title filter",
    );
  const project = ({ id, title, slug }: AdminRecord) => ({ id, title, slug });
  const exact = await browse(predicate(title));
  expect([...exact]).toEqual([outside, first].map(project));
  expect(exact.meta.pagination?.total).toBe(2);
  expect([...(await browse(predicate(other)))]).toEqual([project(second)]);

  const alternatives = predicate(title) + "," + predicate(other);
  const related = "tag:query-builder";
  // Without parentheses the first alternative also admits the off-tag post.
  const filter =
    import.meta.env.MODE === "changed-nql"
      ? alternatives + "+" + related
      : allOf(alternatives, undefined, related);
  assert(filter);
  for (const order of ["slug asc", "slug desc"]) {
    const rows = order === "slug asc" ? [first, second] : [second, first];
    for (const page of [1, 2]) {
      const results = await browse(filter, order, page, 1);
      expect(results.meta, "Both title alternatives must match the tag").toEqual({
        pagination: {
          page,
          limit: 1,
          pages: 2,
          total: 2,
          next: page === 1 ? 2 : null,
          prev: page === 2 ? 1 : null,
        },
      });
      expect([...results]).toEqual([project(rows[page - 1])]);
    }
  }
  // A trailing backslash matches alone and before the bare tag slug. A
  // following quoted value changes where the lexer ends the title literal.
  const quotedTag = allOf(alternatives, undefined, "tag:" + escapeNqlString("query-builder"));
  assert(quotedTag);
  // Ghost uses the first occurrence of each matching slug unless the caller
  // supplies an order. Repeat the first match after the second and put the
  // last match at the very end, beyond the D1 parameter budget for long lists.
  const listFilter = (slugs: string[]) => {
    const list = allOf("slug:[" + slugs.map(escapeNqlString).join(",") + "]", related);
    assert(list);
    return list;
  };
  if (["nql", "changed-nql-order"].includes(import.meta.env.MODE)) {
    // The featured post must stay last even when its slug would sort first.
    const featured = await create("posts", {
      ...common,
      title: "Featured ferry",
      slug: "builder-aboard",
      featured: true,
    });
    expect(featured.slug).toBe("builder-aboard");
    const list = listFilter([
      second.slug,
      outside.slug,
      draft.slug,
      pageRecord.slug,
      featured.slug,
      near.slug,
      first.slug,
    ]);
    // The first occurrence sets priority and the last sets direction.
    for (const [order, rows] of [
      ["featured asc,featured desc,slug asc", [featured, first, second, near]],
      ["featured desc,featured asc,slug asc", [first, second, near, featured]],
      ["featured desc,slug asc,featured asc", [first, second, near, featured]],
      ["featured asc,slug desc,featured desc", [featured, near, second, first]],
    ] as const) {
      const result = await successful(
        posts.browse({ filter: list, order, page: 1, limit: 4, fields: "slug" }),
        order,
      );
      expect([...result], order).toEqual(rows.map(({ slug }) => ({ slug })));
    }
    for (const count of [15, 16, 17]) {
      for (const direction of ["asc", "desc"]) {
        const rows = direction === "asc" ? [first, second, near] : [near, second, first];
        rows.push(featured);
        const terms = [...Array<string>(count - 1).fill("featured asc"), "slug " + direction];
        const changed = import.meta.env.MODE === "changed-nql-order";
        const reverse = direction === "asc" ? "desc" : "asc";
        const order = (changed ? [...terms.slice(0, -1), "slug " + reverse] : terms).join(",");
        for (const page of [1, 2]) {
          const label = count + " clauses, slug " + direction + ", page " + page;
          const result = await successful(
            posts.browse({ filter: list, order, page, limit: 2, fields: "id,slug,featured" }),
            label,
          );
          expect.soft([...result], label).toEqual(
            rows.slice((page - 1) * 2, page * 2).map(({ id, slug }) => ({
              id,
              slug,
              featured: id === featured.id,
            })),
          );
          expect(result.meta, label).toEqual({
            pagination: {
              page,
              limit: 2,
              pages: 2,
              total: 4,
              next: page === 1 ? 2 : null,
              prev: page === 2 ? 1 : null,
            },
          });
        }
      }
    }
  }
  const invalidFilters = [predicate(""), quotedTag];
  for (const size of [99, 100, 101, 243]) {
    const slugs = [
      second.slug,
      outside.slug,
      draft.slug,
      pageRecord.slug,
      ...Array.from({ length: size - 7 }, (_, i) => "missing-" + i),
      near.slug,
      second.slug,
      first.slug,
    ];
    expect(slugs).toHaveLength(size);
    const changed = import.meta.env.MODE === "changed-nql-list" && size === 101;
    const list = listFilter(changed ? [...slugs].reverse() : slugs);
    for (const order of [undefined, "slug asc"]) {
      const rows = order ? [first, second, near] : [second, near, first];
      for (const page of [1, 2]) {
        const label = size + " slugs, " + (order ?? "first occurrence") + ", page " + page;
        const results = await successful(
          posts.browse({
            filter: list,
            ...(order ? { order } : {}),
            page,
            limit: 2,
            fields: "id,title,slug",
          }),
          label,
        );
        expect([...results], label).toEqual(rows.slice((page - 1) * 2, page * 2).map(project));
        expect(results.meta, label).toEqual({
          pagination: {
            page,
            limit: 2,
            pages: 2,
            total: 3,
            next: page === 1 ? 2 : null,
            prev: page === 2 ? 1 : null,
          },
        });
      }
    }
    invalidFilters.push(listFilter([...slugs.slice(0, -1), ""]));
  }
  for (const invalid of invalidFilters) {
    await rejected(
      posts.browse({ filter: invalid }),
      400,
      errorBody(
        "BadRequestError",
        "Request not understood error, cannot list posts.",
        "Error parsing filter",
        "FILTER_SYNTAX",
      ),
    );
  }
}

test("An unchanged Ghost client can query published posts without exposing protected bodies", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication({}, true)
    : disposableGhost(2398);
  const { origin } = target;
  const staff = await request.newContext({
    baseURL: origin + "/ghost/api/admin/",
    extraHTTPHeaders: { Origin: origin },
  });
  try {
    if ("start" in target) target.start?.();
    const other = "reader" in target ? target.reader : undefined;
    if (worker) assert(other, "A separate reader Worker must be running");
    const raw = (path: string) =>
      other
        ? other.fetch(origin + path, { redirect: "manual" })
        : fetch(origin + path, { redirect: "manual" });
    const password = randomUUID();
    const { name, email, site } = fixture;
    await checked(
      await staff.post("authentication/setup/", {
        data: { setup: [{ blogTitle: site, name, email, password }] },
      }),
      201,
    );
    expect((await staff.post("session/", { data: { username: email, password } })).status()).toBe(
      201,
    );
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    const create = async (resource: "posts" | "pages", fields: object): Promise<AdminRecord> =>
      (await checked(await staff.post(resource + "/", { data: { [resource]: [fields] } }), 201))[
        resource
      ][0];
    const common = { status: "published", published_at: june, tags: ["Query Fleet", "Weather"] };
    const first = await create("posts", {
      ...common,
      title: "Harbor opening",
      slug: "query-opening",
      lexical: content(lead).lexical,
      email_subject: subject,
      featured: true,
      meta_title: "Harbor opening notes",
    });
    const second = await create("posts", {
      ...common,
      title: "Channel markers",
      slug: "query-markers",
      lexical: content("Look for red buoys.").lexical,
      tags: ["Weather", "Query Fleet"],
    });
    const members = await create("posts", {
      ...common,
      published_at: may,
      title: "Member timetable",
      slug: "query-members",
      lexical: content(membersBody).lexical,
      visibility: "members",
    });
    const paid = await create("posts", {
      ...common,
      published_at: may,
      title: "Paid crossing",
      slug: "query-paid",
      lexical: leadingPaywall(paidBody),
      visibility: "paid",
    });
    const draft = await create("posts", {
      ...common,
      status: "draft",
      title: "Draft chart",
      slug: "query-draft",
      lexical: content("Chart under review.").lexical,
    });
    const page = await create("pages", {
      ...common,
      title: "Travel information",
      slug: "query-page",
      lexical: content("The office is open daily.").lexical,
    });
    const client: { posts: Endpoint } = new GhostContentAPI({ url: origin, key, version: "v6.0" });
    if (["nql", "changed-nql-joins"].includes(import.meta.env.MODE)) {
      await checkTagJoins(client.posts, create);
    }
    if (["nql", "changed-nql-meta"].includes(import.meta.env.MODE)) {
      await checkMetadataFilters(
        client.posts,
        create,
        "fixtureSql" in target ? target.fixtureSql : undefined,
      );
    }
    if (["nql", "changed-nql-relations"].includes(import.meta.env.MODE)) {
      await checkNestedRelations(client.posts, first, second, members, paid);
    }
    if (
      ["nql", "changed-nql", "changed-nql-list", "changed-nql-order"].includes(import.meta.env.MODE)
    ) {
      await checkBuiltFilters(client.posts, create);
    }
    const read = (options?: Fields) =>
      successful(client.posts.read({ slug: first.slug }, options), "Post read");
    const browse = (options?: Fields) =>
      successful(client.posts.browse({ filter: group, fields: "slug", ...options }), "Post browse");
    const permalink = "/" + first.slug + "/";
    const url = origin + permalink;
    const full = await read();
    const expected = {
      id: first.id,
      uuid: first.uuid,
      title: first.title,
      slug: first.slug,
      html: content(lead).html,
      comment_id: first.id,
      feature_image: null,
      feature_image_alt: null,
      feature_image_caption: null,
      featured: true,
      visibility: "public",
      created_at: contentDate(first.created_at),
      updated_at: contentDate(first.updated_at),
      published_at: contentDate(june),
      custom_excerpt: null,
      codeinjection_head: null,
      codeinjection_foot: null,
      custom_template: null,
      canonical_url: null,
      url,
      excerpt: lead,
      reading_time: 0,
      access: true,
      comments: true,
      og_image: null,
      og_title: null,
      og_description: null,
      twitter_image: null,
      twitter_title: null,
      twitter_description: null,
      meta_title: "Harbor opening notes",
      meta_description: null,
      email_subject: subject,
      frontmatter: null,
    };
    const observed = import.meta.env.MODE === "changed" ? { ...full, uuid: undefined } : full;
    expect(observed.uuid === first.uuid, "Default published shape includes the saved UUID").toBe(
      true,
    );
    expect(observed).toEqual(expected);

    const { tags, primary_tag, authors, primary_author, tiers, ...withIncludes } = await read({
      include: "tags,authors,tiers,sentiment",
    });
    expect(withIncludes).toEqual({ ...expected, sentiment: 0 });
    expect(tags).toMatchObject([
      { name: "Query Fleet", slug: tag, visibility: "public", url: origin + "/tag/" + tag + "/" },
      { name: "Weather", slug: "weather", visibility: "public", url: origin + "/tag/weather/" },
    ]);
    expect(primary_tag).toEqual((tags as Fields[])[0]);
    expect(authors).toMatchObject([{ name, slug: "test", url: origin + "/author/test/" }]);
    expect(primary_author).toEqual((authors as Fields[])[0]);
    expect(primary_author).not.toHaveProperty("email");
    expect(tiers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: "free", type: "free" }),
        expect.objectContaining({ slug: "default-product", type: "paid" }),
      ]),
    );

    const fields = "title,url";
    expect(await read({ fields })).toEqual({ slug: first.slug, title: first.title, url });
    expect(
      await successful(client.posts.read({ id: first.id }, { fields }), "Projected ID read"),
    ).toEqual({ id: first.id, title: first.title, url });
    const narrow = await browse({ fields, page: 2, limit: 3 });
    expect([...narrow]).toEqual([{ title: members.title, url: origin + "/" + members.slug + "/" }]);
    expect(narrow.meta).toEqual({
      pagination: { page: 2, limit: 3, pages: 2, total: 4, next: null, prev: 1 },
    });
    expect(
      await read({ fields: "title,primary_tag,primary_author", include: "tags,authors" }),
    ).toEqual({ slug: first.slug, title: first.title });
    expect(
      await successful(
        client.posts.read(
          { id: first.id },
          {
            fields: "title,primary_tag,primary_author",
            include: "tags,authors,tiers",
          },
        ),
        "Projected ID relations",
      ),
    ).toEqual({
      id: first.id,
      title: first.title,
      tags: [],
      authors: [],
      tiers,
      primary_tag: null,
      primary_author: null,
    });
    expect(await read({ fields: "title,url", include: "sentiment" })).toEqual({
      slug: first.slug,
      title: first.title,
      url,
      comment_id: first.id,
      feature_image: null,
      featured: true,
      created_at: expected.created_at,
      updated_at: expected.updated_at,
      published_at: expected.published_at,
      custom_excerpt: null,
      codeinjection_head: null,
      codeinjection_foot: null,
      custom_template: null,
      canonical_url: null,
      sentiment: 0,
    });
    const relationProjection = await browse({
      filter: group + "+slug:" + first.slug,
      fields: "title",
      include: "tags,authors",
    });
    const omitUrl = ({ url: _url, ...record }: Fields) => record;
    expect([...relationProjection]).toEqual([
      {
        title: first.title,
        tags: (tags as Fields[]).map(omitUrl),
        authors: (authors as Fields[]).map(omitUrl),
      },
    ]);
    expect(await read({ fields: "title,lexical,mobiledoc,newsletter_id,updated_at" })).toEqual({
      slug: first.slug,
      title: first.title,
      updated_at: expected.updated_at,
    });
    const { html: _html, ...withoutHtml } = expected;
    expect(await read({ formats: "lexical,mobiledoc" })).toEqual(withoutHtml);
    expect(await read({ formats: "plaintext" })).toEqual({ ...withoutHtml, plaintext: lead });
    expect(await read({ fields: "email_subject,uuid" })).toEqual({
      slug: first.slug,
      email_subject: null,
      uuid: first.uuid,
    });
    // With the custom excerpt column omitted, Ghost regenerates the excerpt
    // from the visible paragraphs at the members-only divider.
    const previewText = "The first sailing.\n\nThe first sailing.";
    const previewDocument = JSON.parse(content("The first sailing.", 2).lexical);
    previewDocument.root.children.push(...JSON.parse(leadingPaywall(membersBody)).root.children);
    const teaser = await create("posts", {
      title: "Sailing times",
      visibility: "members",
      status: "published",
      custom_excerpt: "Ferry service",
      lexical: JSON.stringify(previewDocument),
    });
    for (const custom of [true, false]) {
      const projected = await successful(
        client.posts.read(
          { slug: teaser.slug },
          { fields: custom ? "excerpt,plaintext,custom_excerpt" : "excerpt,plaintext" },
        ),
        "Projected preview",
      );
      expect(projected).toEqual({
        slug: teaser.slug,
        plaintext: previewText,
        excerpt: custom ? "Ferry service" : previewText,
        ...(custom ? { custom_excerpt: "Ferry service" } : {}),
      });
    }
    const withScore = await successful(
      client.posts.read(
        { slug: teaser.slug },
        { fields: "excerpt,plaintext", include: "sentiment" },
      ),
      "Projected preview with feedback",
    );
    expect(withScore).toMatchObject({ excerpt: previewText, plaintext: previewText, sentiment: 0 });
    expect(withScore).not.toHaveProperty("custom_excerpt");
    expect(JSON.stringify(withScore)).not.toContain(membersBody);

    const safeFields = "title,html,plaintext,excerpt";
    const safeBody = { html: "", plaintext: "", excerpt: "" };
    for (const [row, visibility, body] of [
      [members, "members", membersBody],
      [paid, "paid", paidBody],
    ] as const) {
      const full = await successful(
        client.posts.read({ slug: row.slug }, { formats: "html,plaintext" }),
        "Protected post read",
      );
      expect(full).toMatchObject({
        id: row.id,
        uuid: row.uuid,
        visibility,
        access: false,
        comments: false,
        ...safeBody,
      });
      expect(JSON.stringify(full)).not.toContain(body);
      const expected = { slug: row.slug, title: row.title, ...safeBody };
      expect(
        await successful(
          client.posts.read({ slug: row.slug }, { fields: safeFields }),
          "Protected post projection",
        ),
      ).toEqual(expected);
      const projected = await browse({ filter: group + "+slug:" + row.slug, fields: safeFields });
      const { slug: _slug, ...browseFields } = expected;
      expect([...projected]).toEqual([browseFields]);
    }

    const defaultOrder = [second.slug, first.slug, paid.slug, members.slug];
    for (const [filter, slugs] of [
      [group, defaultOrder],
      [group + "+(featured:true,visibility:members)", [first.slug, members.slug]],
      [group + "+primary_tag:" + tag, [first.slug, paid.slug, members.slug]],
      [group + "+primary_author:test+tags.slug:weather", defaultOrder],
      ["tags:[query-fleet,missing-tag]", defaultOrder],
      [group + "+visibility:-public", [paid.slug, members.slug]],
      [group + "+-(primary_tag:weather,visibility:paid)", [first.slug, members.slug]],
      [group + "+published_at:>2022-06-01", [second.slug, first.slug]],
      [group + "+title:~'opening'", [first.slug]],
      [group + "+slug:missing", []],
      [group + "+authors.email:~'example'", defaultOrder],
      [group + "+comment_id:-null+custom_template:null+tags.feature_image:null", defaultOrder],
      [group + "+reading_time:null+frontmatter:null", defaultOrder],
      [group + "+email_subject:-missing", defaultOrder],
      [
        group + "+posts_meta.meta_title:-'Harbor opening notes'",
        [second.slug, paid.slug, members.slug],
      ],
      [group + "+slug:[query-paid,query-opening]", [paid.slug, first.slug]],
    ] as const) {
      const results = await browse({ filter, limit: "all" });
      expect([...results], filter).toEqual(slugs.map((slug) => ({ slug })));
      expect(results.meta).toEqual({
        pagination: { page: 1, limit: 100, pages: 1, total: slugs.length, next: null, prev: null },
      });
    }
    expectPage(await browse({ limit: 1 }), [second.slug], {
      page: 1,
      limit: 1,
      pages: 4,
      total: 4,
      next: 2,
      prev: null,
    });
    expectPage(await browse({ limit: 1, page: 2 }), [first.slug], {
      page: 2,
      limit: 1,
      pages: 4,
      total: 4,
      next: 3,
      prev: 1,
    });
    expectPage(
      await browse({ order: "featured desc,title asc", limit: 2 }),
      [first.slug, second.slug],
      {
        page: 1,
        limit: 2,
        pages: 2,
        total: 4,
        next: 2,
        prev: null,
      },
    );
    expectPage(
      await browse({ order: "featured desc,title asc", limit: 2, page: 2 }),
      [members.slug, paid.slug],
      {
        page: 2,
        limit: 2,
        pages: 2,
        total: 4,
        next: null,
        prev: 1,
      },
    );
    expectPage(await browse({ order: "email_only asc", page: 0, limit: 0 }), defaultOrder, {
      page: 1,
      limit: 15,
      pages: 1,
      total: 4,
      next: null,
      prev: null,
    });
    expectPage(await browse({ limit: 101 }), defaultOrder, {
      page: 1,
      limit: 100,
      pages: 1,
      total: 4,
      next: null,
      prev: null,
    });
    expectPage(await browse({ page: 4, limit: 2 }), [], {
      page: 4,
      limit: 2,
      pages: 2,
      total: 4,
      next: 5,
      prev: 3,
    });
    const paginated = await browse({ page: 2, limit: 1 });
    const withoutCount = await browse({ page: 2, limit: 1, skipPagination: true });
    expect([...withoutCount]).toEqual([...paginated]);
    expect(withoutCount.meta).toEqual({});

    const relativeDate =
      api +
      "posts/?" +
      new URLSearchParams({
        key,
        filter: group + "+published_at:<now-1d",
        fields: "slug",
      });
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await raw(relativeDate);
      expect(response.status, "Relative date browse").toBe(200);
      if (worker) expect(response.headers.get("x-ghostflare-cache")).toBe("BYPASS");
      expect((await response.json()).posts).toEqual(defaultOrder.map((slug) => ({ slug })));
    }

    await checkPostQueryProtocol(client.posts, origin, key, first.slug);

    const notFound = errorBody(
      "NotFoundError",
      "Resource not found error, cannot read post.",
      "Post not found.",
      null,
    );
    for (const row of [draft, page]) {
      await rejected(client.posts.read({ id: row.id }), 404, notFound);
      await rejected(client.posts.read({ slug: row.slug }), 404, notFound);
    }
    await rejected(
      client.posts.browse({ filter: group + "+(" }),
      400,
      errorBody(
        "BadRequestError",
        "Request not understood error, cannot list posts.",
        "Error parsing filter",
        "FILTER_SYNTAX",
      ),
    );
    const withoutKey = await raw(api + "posts/");
    expect(withoutKey.status).toBe(403);
    expect(await withoutKey.json()).toEqual(
      errorBody(
        "NoPermissionError",
        "Authorization failed",
        "Unable to determine the authenticated member or integration. Check the supplied Content API Key and ensure cookies are being passed through if member auth is failing.",
        null,
      ),
    );
    const badKey: { posts: Endpoint } = new GhostContentAPI({
      url: origin,
      key: "00000000000000000000000000",
      version: "v6.0",
    });
    await rejected(
      badKey.posts.browse(),
      401,
      errorBody("UnauthorizedError", "Unknown Content API Key", null, "UNKNOWN_CONTENT_API_KEY"),
    );

    const preview = "/p/" + full.uuid + "/";
    const redirect = await raw(preview);
    expect(redirect.status).toBe(301);
    expect(new URL(redirect.headers.get("location") ?? "/", origin).pathname).toBe(permalink);
    const projectedRead =
      api + "posts/slug/" + first.slug + "/?" + new URLSearchParams({ key, fields: safeFields });
    const firstOnly = group + "+slug:" + first.slug;
    const projectedBrowse =
      api + "posts/?" + new URLSearchParams({ key, filter: firstOnly, fields: safeFields });
    let current = first;
    for (const state of ["public", "members", "draft"] as const) {
      if (state !== "public") {
        const patch = state === "members" ? { visibility: "members" } : { status: "draft" };
        const write = await staff.put("posts/" + first.id + "/", {
          data: { posts: [{ ...patch, updated_at: current.updated_at }] },
        });
        expect(write.headers()["x-cache-invalidate"]).toBe("/*");
        [current] = (await checked(write, 200)).posts;
        expect(current.uuid).toBe(full.uuid);
      }
      const showBody = state === "public";
      for (const repeated of [false, true]) {
        for (const [path, status] of [
          [permalink, state === "draft" ? 404 : 200],
          [projectedRead, state === "draft" ? 404 : 200],
          [projectedBrowse, 200],
        ] as const) {
          const response = await raw(path);
          expect(response.status, state + " " + new URL(path, origin).pathname).toBe(status);
          if (worker && status === 200 && repeated) {
            expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
          }
          expect((await response.text()).includes(lead), state + " public response").toBe(showBody);
        }
      }
      if (state === "draft") {
        await rejected(
          client.posts.read({ slug: first.slug }, { fields: safeFields }),
          404,
          notFound,
        );
        expect([...(await browse({ filter: firstOnly, fields: safeFields }))]).toEqual([]);
      } else {
        const body = showBody ? { html: expected.html, plaintext: lead, excerpt: lead } : safeBody;
        expect(await read({ fields: safeFields })).toEqual({
          slug: first.slug,
          title: first.title,
          ...body,
        });
        expect([...(await browse({ filter: firstOnly, fields: safeFields }))]).toEqual([
          { title: first.title, ...body },
        ]);
      }
    }
    for (const audience of ["anonymous", "free"]) {
      const response = await raw(preview + "?member_status=" + audience);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect((await response.text()).includes(lead), audience + " draft preview").toBe(
        audience === "free",
      );
    }
  } finally {
    try {
      await staff.dispose();
    } finally {
      await target.stop?.();
    }
  }
});
