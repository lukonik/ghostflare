import { randomUUID } from "node:crypto";
import { assert, expect, test } from "vitest";
import { checkDirectoryFilters } from "../directory-filters";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

const path = "/ghost/api/content/recommendations/";
const editedTitle = "North Harbor weekly";
const hiddenMemberField = "member_id";
const titles = [
  "Beacon Review",
  "Quay Gazette",
  "River Dispatch",
  "Aster Notes",
  "Dune Herald",
  "North Harbor",
  "West Current",
];

function id(number: number) {
  return number.toString(16).padStart(24, "0");
}

const rows = titles.map((title, index) => ({
  id: id(index + 1),
  title,
  description: index === 5 ? "Field notes from the harbor" : null,
  excerpt: index === 5 ? "The working waterfront" : null,
  featured_image: index === 5 ? "https://publication-6.example.test/cover.jpg" : null,
  favicon: index === 5 ? "https://publication-6.example.test/icon.png" : null,
  url: "https://publication-" + (index + 1) + ".example.test/",
  one_click_subscribe: index === 1 || index === 5,
  created_at: "2025-01-0" + (index + 1) + "T00:00:00.000Z",
  updated_at: index === 5 ? "2025-01-09T00:00:00.000Z" : null,
}));
type Row = (typeof rows)[number] & { count?: { clicks?: number; subscribers?: number } };
type Page = {
  page: number;
  limit: number;
  total: number;
  pages: number | null;
  prev: number | null;
  next: number | null;
};
type Browse = { recommendations: Row[]; meta: { pagination: Page } };

function page(overrides: Partial<Page> = {}): { pagination: Page } {
  return {
    pagination: { page: 1, limit: 5, total: 7, pages: 2, prev: null, next: 2, ...overrides },
  };
}

function sqlText(text: string | null) {
  return text === null ? "NULL" : "'" + text.replaceAll("'", "''") + "'";
}

function insert(row: Row) {
  // Use the same SQLite fixtures on both targets. URLs are data only.
  return `INSERT INTO recommendations (id, title, description, excerpt,
    featured_image, favicon, url, one_click_subscribe, created_at, updated_at)
    VALUES (${sqlText(row.id)}, ${sqlText(row.title)}, ${sqlText(row.description ?? "")},
    ${sqlText(row.excerpt ?? "")}, ${sqlText(row.featured_image)}, ${sqlText(row.favicon)},
    ${sqlText(row.url.slice(0, -1))}, ${Number(row.one_click_subscribe)},
    ${sqlText(row.created_at)}, ${sqlText(row.updated_at?.replace(".000Z", ".987Z") ?? null)})`;
}

function event(kind: "click" | "subscribe", sequence: number, recommendation: number) {
  return `INSERT INTO recommendation_${kind}_events (id, recommendation_id, created_at)
    VALUES ('${id(sequence)}', '${id(recommendation)}', '2025-01-09 00:00:00')`;
}

test("Content API recommendations serve Portal's directory and preserve Ghost browse options", async () => {
  const site =
    process.env.PARITY_WORKER === "1"
      ? await (await import("../worker-target")).workerPublication()
      : disposableGhost(2652);
  try {
    if ("start" in site) site.start();
    const { origin } = site;
    const { site: blogTitle, name, email } = fixture;
    const setup = await fetch(origin + "/ghost/api/admin/authentication/setup/", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ setup: [{ blogTitle, name, email, password: randomUUID() }] }),
    });
    expect(setup.status, "Owner setup").toBe(201);
    await setup.body?.cancel();
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");

    const read = (options: Record<string, string> = {}, etag?: string) =>
      fetch(origin + path + "?" + new URLSearchParams({ key, ...options }), {
        headers: {
          "Content-Type": "application/json",
          ...(etag ? { "If-None-Match": etag, "Cache-Control": "max-age=0" } : {}),
        },
      });
    const browse = async (options: Record<string, string> = {}, etag?: string) => {
      const response = await read(options, etag);
      expect(response.status, "Keyed recommendation browse " + JSON.stringify(options)).toBe(200);
      const validator = response.headers.get("etag");
      assert(validator, "Recommendation directory has a validator");
      const raw = await response.text();
      return { body: JSON.parse(raw) as Browse, raw, validator };
    };
    const seed = async (...commands: string[]) => {
      if ("db" in site) await site.db.batch(commands.map((sql) => site.db.prepare(sql)));
      else site.fixtureSql(commands.join("; "));
    };

    const empty = await browse();
    expect(empty.body).toEqual({
      recommendations: [],
      meta: page({ total: 0, pages: 0, next: null }),
    });
    await seed(
      ...rows.map(insert),
      event("click", 1, 2),
      event("click", 2, 2),
      event("click", 3, 6),
      event("subscribe", 1, 6),
    );

    const newest = [rows[6], rows[5], rows[4], rows[3], rows[2], rows[1], rows[0]];
    expect((await browse({}, empty.validator)).body).toEqual({
      recommendations: newest.slice(0, 5),
      meta: page(),
    });
    expect((await browse({ page: "2" })).body).toEqual({
      recommendations: [rows[1], rows[0]],
      meta: page({ page: 2, prev: 1, next: null }),
    });
    expect((await browse({ page: "9" })).body).toEqual({
      recommendations: [],
      meta: page({ page: 9, prev: 8, next: null }),
    });

    const portalQuery = { limit: "100" };
    const portal = await browse(portalQuery);
    const raw =
      import.meta.env.MODE === "changed"
        ? JSON.stringify({
            ...portal.body,
            recommendations: [
              { ...portal.body.recommendations[0], member_id: id(9) },
              ...newest.slice(1),
            ],
          })
        : portal.raw;
    expect
      .soft(raw.includes(hiddenMemberField), "Recommendation JSON excludes event member IDs")
      .toBe(false);
    expect(portal.body).toEqual({
      recommendations: newest,
      meta: page({ limit: 100, pages: 1, next: null }),
    });
    for (const options of [
      { limit: "all" },
      { limit: "101" },
      { limit: "nonnumeric" },
      { ...portalQuery, fields: "title", include: "count.clicks,count.subscribers" },
    ]) {
      expect((await browse(options)).body, JSON.stringify(options)).toEqual(portal.body);
    }
    expect((await browse({ page: "0" })).body).toEqual({
      recommendations: newest.slice(0, 5),
      meta: page({ page: 0, next: 1 }),
    });
    expect((await browse({ limit: "0" })).body).toEqual({
      recommendations: newest,
      meta: page({ limit: 0, pages: null }),
    });
    await checkDirectoryFilters(origin + path + "?key=" + key, "recommendations", id(6));
    const current = await read(portalQuery, portal.validator);
    expect(current.status, "Current directory validator").toBe(304);
    expect(await current.text()).toBe("");
    await seed(`UPDATE recommendations SET title = '${editedTitle}' WHERE id = '${id(6)}'`);
    const updated = await browse(portalQuery, portal.validator);
    expect(updated.validator).not.toBe(portal.validator);
    expect(updated.body.recommendations[1]).toEqual({ ...rows[5], title: editedTitle });

    const alphabet = await browse({ order: "title asc", limit: "2", page: "2" });
    expect(alphabet.body).toEqual({
      recommendations: [rows[4], { ...rows[5], title: editedTitle }],
      meta: page({ page: 2, limit: 2, pages: 4, prev: 1, next: 3 }),
    });
    const matching = {
      recommendations: [rows[1], { ...rows[5], title: editedTitle }],
      meta: page(),
    };
    const filters: Record<string, string>[] = [
      { filter: "one_click_subscribe:true" },
      { filter: "oneClickSubscribe:true" },
      { "filter[0]": "title:'Quay Gazette'", "filter[1]": "title:'" + editedTitle + "'" },
    ];
    for (const options of filters) {
      expect((await browse({ ...options, order: "created_at asc" })).body).toEqual(matching);
    }
    const noMatch = await browse({ filter: "title:'Absent review'" });
    expect(noMatch.body).toEqual({ recommendations: [], meta: page() });

    const byCount = await browse({ order: "count.clicks desc,count.subscribers asc", limit: "2" });
    expect(byCount.body).toEqual({
      recommendations: [
        { ...rows[1], count: { clicks: 2, subscribers: 0 } },
        { ...rows[5], title: editedTitle, count: { clicks: 1, subscribers: 1 } },
      ],
      meta: page({ limit: 2, pages: 4 }),
    });

    const clicksOnly = await browse({ limit: "1", order: "count.clicks" });
    expect(clicksOnly.body.recommendations).toEqual([{ ...rows[1], count: { clicks: 2 } }]);

    for (const [options, context] of [
      [{ page: "-1" }, "Validation (matches) failed for page undefined.page"],
      [{ limit: "1.2" }, "Validation (matches) failed for limit undefined.limit"],
      [{ order: "title!" }, "Validation (matches) failed for order undefined.order"],
      [{ order: "title upwards" }, "order.0.direction must be one of asc, desc"],
      [
        { order: "title desc,id" },
        "order.1.field must be one of title, description, excerpt, one_click_subscribe, created_at, updated_at, count.clicks, count.subscribers",
      ],
      [{ "order[]": "title" }, "order must be a string"],
      [{ "limit[]": "1" }, "limit must be a number, got object"],
      [{ "page[]": "1" }, "page must be a number, got object"],
      [{ page: "01" }, "page must be an integer"],
      [{ limit: "01" }, "limit must be an integer"],
    ] as const) {
      const response = await read(options);
      expect(response.status, JSON.stringify(options)).toBe(422);
      expect((await response.json()).errors[0], JSON.stringify(options)).toMatchObject({
        type: "ValidationError",
        message: "Validation error, cannot list recommendations.",
        context,
      });
    }
    const badFilter = await read({ filter: "title:" });
    expect(badFilter.status).toBe(400);
    expect((await badFilter.json()).errors[0]).toMatchObject({
      type: "BadRequestError",
      code: "FILTER_SYNTAX",
      context: "Error parsing filter",
    });
    const unknownFilter = await read({ filter: "unknown:1" });
    expect(unknownFilter.status).toBe(500);
    expect((await unknownFilter.json()).errors[0]).toMatchObject({
      type: "InternalServerError",
      code: "UNEXPECTED_ERROR",
      context: "An unexpected error occurred, please try again.",
    });

    // A stored row that fails the entity's title validation consumes a
    // slot in SQLite's page but never reaches the reader.
    await seed(
      insert({ ...rows[0], id: id(8), title: "", created_at: "2025-01-08T00:00:00.000Z" }),
    );
    expect((await browse()).body).toEqual({
      recommendations: [rows[6], { ...rows[5], title: editedTitle }, rows[4], rows[3]],
      meta: page({ total: 8 }),
    });

    // Replace the malformed row and fill a second Portal page. The added
    // rows share a timestamp, so the page boundary also exercises ties.
    await seed(
      `DELETE FROM recommendations WHERE id = '${id(8)}'`,
      `WITH RECURSIVE series(n) AS (
        SELECT 8 UNION ALL SELECT n + 1 FROM series WHERE n < 101
      )
      INSERT INTO recommendations (id, title, url, created_at)
      SELECT printf('%024x', n), 'Bulletin ' || n, 'https://bulletin-' || n || '.example.test',
        '2024-12-01 00:00:00' FROM series`,
    );
    const firstPage = [
      ...newest.map((row) => row.id),
      ...Array.from({ length: 93 }, (_, i) => id(i + 8)),
    ];
    for (const limit of ["100", "101", "all"]) {
      const first = await browse({ limit });
      expect(
        first.body.recommendations.map((row) => row.id),
        limit,
      ).toEqual(firstPage);
      expect(first.body.meta).toEqual(page({ total: 101, limit: 100 }));
      const last = await browse({ limit, page: "2" });
      const ids = last.body.recommendations.map((row) => row.id);
      if (import.meta.env.MODE === "changed") ids[0] = id(100);
      expect(ids, "Final recommendation at limit " + limit).toEqual([id(101)]);
      expect(last.body.meta).toEqual(
        page({ total: 101, limit: 100, page: 2, prev: 1, next: null }),
      );
    }
  } finally {
    await site.stop();
  }
});
