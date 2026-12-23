import { randomUUID } from "node:crypto";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

// Add 100 active lists to the default one. Interleave an archive and give
// the last three rows the same position to exercise both ordering tie breaks.
const seed = `WITH RECURSIVE series(n) AS (
  SELECT 1 UNION ALL SELECT n + 1 FROM series WHERE n < 101
)
INSERT INTO newsletters (id, uuid, name, slug, sort_order, status, created_at, updated_at)
SELECT printf('%024x', n), printf('00000000-0000-4000-8000-%012x', n),
  'Bulletin ' || n, 'bulletin-' || n, min(n, 99),
  CASE WHEN n = 10 THEN 'archived' ELSE 'active' END,
  datetime('2024-01-01', CASE WHEN n = 101 THEN '+0 days' ELSE '+1 day' END),
  datetime('2024-01-03')
FROM series`;

test("The Content newsletter cap counts only active lists and preserves the last page", async () => {
  const site =
    process.env.PARITY_WORKER === "1"
      ? await (await import("../worker-target")).workerPublication()
      : disposableGhost(2648);
  try {
    if ("start" in site) site.start();
    const { origin } = site;
    const { site: blogTitle, name, email } = fixture;
    const setup = await fetch(origin + "/ghost/api/admin/authentication/setup/", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ setup: [{ blogTitle, name, email, password: randomUUID() }] }),
    });
    expect(setup.status).toBe(201);
    await setup.body?.cancel();
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    if ("db" in site) await site.db.prepare(seed).run();
    else site.fixtureSql(seed);

    const slugs = [
      "default-newsletter",
      ...Array.from({ length: 98 }, (_, i) => "bulletin-" + (i + 1)).filter(
        (slug) => slug !== "bulletin-10",
      ),
      "bulletin-101",
      "bulletin-99",
      "bulletin-100",
    ];
    for (const limit of ["100", "101", "all"]) {
      for (const page of [1, 2]) {
        const query = new URLSearchParams({ key, fields: "slug", page: String(page), limit });
        const response = await fetch(origin + "/ghost/api/content/newsletters/?" + query);
        expect(response.status).toBe(200);
        const body = await response.json();
        if (import.meta.env.MODE === "changed" && page === 2) {
          body.newsletters[0] = { slug: slugs[99] };
        }
        expect(body, "Newsletter page " + page + " at limit " + limit).toEqual({
          newsletters: slugs.slice((page - 1) * 100, page * 100).map((slug) => ({ slug })),
          meta: {
            pagination: {
              page,
              limit: 100,
              total: 101,
              pages: 2,
              prev: page === 1 ? null : 1,
              next: page === 1 ? 2 : null,
            },
          },
        });
      }
    }

    // A rejected private order restores the default. A public order with
    // an invalid direction instead leaves the rows in insertion order.
    for (const [order, last] of [
      ["status desc", "bulletin-100"],
      ["name bad", "bulletin-101"],
      ["slug asc extra", "bulletin-101"],
      ["ame asc", "bulletin-101"],
    ]) {
      const query = new URLSearchParams({ key, fields: "slug", page: "2", limit: "100", order });
      const response = await fetch(origin + "/ghost/api/content/newsletters/?" + query);
      expect(response.status).toBe(200);
      expect((await response.json()).newsletters, order).toEqual([{ slug: last }]);
    }
  } finally {
    await site.stop();
  }
});
