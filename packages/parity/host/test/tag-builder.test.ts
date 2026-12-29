import { expect, it } from "vitest";
import { tagBuilder } from "../tag-fixture";

// Ghost packages/testing/test-data/test/builders.test.ts, tag cases only.
function values(index: number) {
  return {
    now: new Date("2026-01-02T03:04:05.000Z"),
    department: "Home & Garden",
    hex: String(index).padStart(16, "0"),
    suffix: String(index).padStart(6, "A"),
    imageSeed: String(index).padStart(8, "A"),
    sentence: () => "Sample.",
  };
}

const tag = tagBuilder(() => values(1));

it("keeps all 23 own fields including an undefined URL before serialization", () => {
  const built = tag();
  expect(built.id).toMatch(/^[0-9a-f]{24}$/);
  expect(built).toStrictEqual({
    id: "695735a50000000000000001",
    name: "Home & Garden",
    slug: "home-garden-aaaaa1",
    description: "Sample.",
    feature_image: "https://picsum.photos/seed/tag-AAAAAAA1/1200/630",
    parent_id: null,
    visibility: "public",
    url: undefined,
    og_image: null,
    og_title: null,
    og_description: "Sample.",
    twitter_image: null,
    twitter_title: null,
    twitter_description: "Sample.",
    meta_title: null,
    meta_description: "Sample.",
    codeinjection_head: null,
    codeinjection_foot: null,
    canonical_url: null,
    accent_color: null,
    count: { posts: 0 },
    created_at: "2026-01-02T03:04:05.000Z",
    updated_at: "2026-01-02T03:04:05.000Z",
  });
});

it("overrides name and visibility after generating the slug", () => {
  const built = tag({ name: "News", visibility: "internal" });
  expect(built.name).toBe("News");
  expect(built.visibility).toBe("internal");
  expect(built.id).toMatch(/^[0-9a-f]{24}$/);
  expect(built.slug).toBe("home-garden-aaaaa1");
});

it("builds fresh defaults per item even when generated values repeat", () => {
  let index = 0;
  const distinct = tagBuilder(() => values(++index)).many(3);
  expect(distinct).toHaveLength(3);
  expect(new Set(distinct.map((item) => item.id)).size).toBe(3);
  expect(new Set(distinct.map((item) => item.slug)).size).toBe(3);

  const repeated = tag.many(3);
  expect(repeated).toStrictEqual([tag(), tag(), tag()]);
  repeated[0].count.posts = 2;
  expect(repeated[1].count.posts).toBe(0);
  expect(repeated[2].count.posts).toBe(0);
  expect(tag().count.posts).toBe(0);
});

it("keeps list order, duplicate overrides and caller count identity", () => {
  const shared = { id: "same", slug: "fixed", count: { posts: 8 } };
  const cleared = {
    description: null,
    feature_image: null,
    og_description: null,
    twitter_description: null,
    meta_description: null,
  };
  const rows = tag.many([
    { name: "A", ...shared, ...cleared },
    { name: "B", ...shared },
  ]);
  expect(rows[0]).toMatchObject(cleared);
  expect(rows[1]).toStrictEqual(tag({ name: "B", ...shared }));
  expect(rows.map((item) => item.name)).toEqual(["A", "B"]);
  for (const row of rows) {
    expect(row.id).toBe("same");
    expect(row.slug).toBe("fixed");
    expect(row.count).toBe(shared.count);
  }
  expect(tag.many([])).toEqual([]);
});

it("calls the override once per zero-based index and preserves the returned names", () => {
  const calls: number[] = [];
  function nameAt(index: number) {
    calls.push(index);
    return { name: `Tag ${index + 1}` };
  }
  expect(tag.many(0, nameAt)).toEqual([]);
  expect(calls).toEqual([]);
  const original = tag.many(3, nameAt);
  expect(calls).toEqual([0, 1, 2]);
  const named = structuredClone(original);
  if (import.meta.env.MODE === "changed-tag") {
    named[1].name = "Changed";
  }
  expect(original[1].name).toBe("Tag 2");
  expect(named.map((item) => item.name)).toEqual(["Tag 1", "Tag 2", "Tag 3"]);
});
