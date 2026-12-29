import { expect, it } from "vitest";
import { postBuilder } from "../post-fixture";

// Ghost packages/testing/test-data/test/builders.test.ts:40-57.
const instant = "2026-01-02T03:04:05.000Z";

function controlledPost(sentence = () => "Home & Garden.") {
  let tail = 0;
  let featured = false;
  return postBuilder({
    now: () => new Date(instant),
    sentence,
    paragraphs: (count) => `Line ${count}`,
    paragraph: () => "Excerpt.",
    hex: () => String(++tail).padStart(16, "0"),
    uuid: () => "00000000-0000-4000-8000-000000000001",
    suffix: (length) => "AbC123Extra".slice(0, length),
    featured: () => {
      featured = !featured;
      return featured;
    },
  });
}

it("builds posts in the API response shape", () => {
  const post = controlledPost();
  const original = post({ status: "published", published_at: instant });
  const built = { ...original };
  if (import.meta.env.MODE === "changed-post") {
    built.email_segment = "none";
  }
  expect(original.email_segment).toBe("all");
  expect(built.status).toBe("published");
  expect(built.published_at).toBe(instant);
  expect(built.id).toMatch(/^[0-9a-f]{24}$/);
  expect(built.slug).toContain(built.title.split(" ")[0].toLowerCase());
  expect(built.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(built.mobiledoc).toBeNull();
  expect(built.email_segment).toBe("all");
  expect(JSON.parse(built.lexical!).root.children[0].type).toBe("paragraph");
  expect(built.html).toMatch(/^<p>/);
  expect(built.plaintext).toBeTruthy();
});

it("returns all 38 draft fields and drops only the undefined URL in JSON", () => {
  const built = controlledPost()();
  const serialized = {
    id: "695735a50000000000000001",
    uuid: "00000000-0000-4000-8000-000000000001",
    title: "Home & Garden.",
    slug: "home-garden-abc123",
    mobiledoc: null,
    lexical: JSON.stringify({
      root: {
        children: [
          {
            children: [
              {
                detail: 0,
                format: 0,
                mode: "normal",
                style: "",
                text: "Line 3",
                type: "text",
                version: 1,
              },
            ],
            direction: "ltr",
            format: "",
            indent: 0,
            type: "paragraph",
            version: 1,
          },
        ],
        direction: "ltr",
        format: "",
        indent: 0,
        type: "root",
        version: 1,
      },
    }),
    html: "<p>Line 3</p>",
    plaintext: "Line 3",
    comment_id: "695735a50000000000000002",
    feature_image: null,
    feature_image_alt: null,
    feature_image_caption: null,
    featured: true,
    status: "draft",
    visibility: "public",
    email_segment: "all",
    email_subject: null,
    email_only: false,
    frontmatter: null,
    custom_excerpt: "Excerpt.",
    excerpt: "Excerpt.",
    codeinjection_head: null,
    codeinjection_foot: null,
    custom_template: null,
    canonical_url: null,
    og_image: null,
    og_title: null,
    og_description: null,
    twitter_image: null,
    twitter_title: null,
    twitter_description: null,
    meta_title: null,
    meta_description: null,
    reading_time: 0,
    created_at: instant,
    updated_at: instant,
    published_at: null,
  };
  expect(built).toStrictEqual({ ...serialized, url: undefined });
  expect(JSON.parse(JSON.stringify(built))).toStrictEqual(serialized);
});

it("applies shallow overrides without regenerating related fields", () => {
  const draft = controlledPost()();
  for (const overrides of [
    { title: "New" },
    { excerpt: null },
    { custom_excerpt: null },
    { lexical: null },
    { plaintext: "Text" },
    { html: "Hello" },
    { status: "published" as const },
  ]) {
    expect(controlledPost()(overrides)).toStrictEqual({ ...draft, ...overrides });
  }
});

it("builds fresh defaults in explicit and indexed order even with overridden IDs", () => {
  let generated = 0;
  const post = controlledPost(() => {
    generated++;
    return "Home & Garden.";
  });
  expect(post.many([])).toEqual([]);
  const rows = post.many([{ title: "A", id: "fixed" }, { title: "B" }]);
  expect(rows.map(({ title, id }) => [title, id])).toEqual([
    ["A", "fixed"],
    ["B", "695735a50000000000000003"],
  ]);
  expect(rows.map((row) => row.featured)).toEqual([true, false]);
  const calls: number[] = [];
  function titleAt(index: number) {
    calls.push(index);
    return { title: String(index) };
  }
  expect(post.many(0, titleAt)).toEqual([]);
  const indexed = post.many(2, titleAt);
  expect(calls).toEqual([0, 1]);
  expect(indexed.map(({ title, id }) => [title, id])).toEqual([
    ["0", "695735a50000000000000005"],
    ["1", "695735a50000000000000007"],
  ]);
  const repeated = post.many(2);
  repeated[0].title = "Changed";
  expect(repeated[1].title).toBe("Home & Garden.");
  expect(post().title).toBe("Home & Garden.");
  expect(generated).toBe(7);
});
