import { randomUUID } from "node:crypto";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

// Keep the seeded tags newer than Ghost's starter content. The newest
// tag is internal and must not consume one of the 10,000 public slots.
const seed = `WITH RECURSIVE series(n) AS (
  SELECT 1 UNION ALL SELECT n + 1 FROM series WHERE n < 10002
)
INSERT INTO tags (id, name, slug, visibility, created_at, updated_at)
SELECT printf('%024x', n), 'Port ' || n, 'port-' || n,
  CASE WHEN n = 10002 THEN 'internal' ELSE 'public' END,
  datetime('now'), datetime('now', '+' || n || ' seconds')
FROM series`;

test("Tag search returns the latest 10,000 public tags regardless of browse pagination", async () => {
  const site =
    process.env.PARITY_WORKER === "1"
      ? await (await import("../worker-target")).workerPublication()
      : disposableGhost(2642);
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

    const query = new URLSearchParams({ key, page: "2", limit: "1" });
    const response = await fetch(origin + "/ghost/api/content/search-index/tags/?" + query);
    expect(response.status).toBe(200);
    const { tags } = (await response.json()) as { tags: { slug: string }[] };
    expect(tags).toHaveLength(10_000);
    const slugs = tags.map((tag) => tag.slug);
    if (import.meta.env.MODE === "changed") slugs[9999] = "port-1";
    expect(
      slugs.findIndex((slug, i) => slug !== "port-" + (10001 - i)),
      "First misplaced tag",
    ).toBe(-1);
  } finally {
    await site.stop();
  }
});
