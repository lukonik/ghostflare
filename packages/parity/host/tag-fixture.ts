// Ghost packages/testing/test-data/src/builders/tag.ts, with a controlled clock and
// synthetic Faker outputs. The image URL is just a field on the returned object.
type TagValues = {
  now: Date;
  department: string;
  hex: string;
  suffix: string;
  imageSeed: string;
  sentence: () => string;
};

type Tag = ReturnType<typeof defaults>;

function defaults({ now, department, hex, suffix, imageSeed, sentence }: TagValues) {
  const timestamp = now.toISOString();
  const slug = department
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "");

  return {
    id: Math.floor(now.getTime() / 1000).toString(16) + hex,
    name: department,
    slug: `${slug}-${suffix.toLowerCase()}`,
    description: sentence() as string | null,
    feature_image: `https://picsum.photos/seed/tag-${imageSeed}/1200/630` as string | null,
    parent_id: null as string | null,
    visibility: "public" as "public" | "internal",
    url: undefined as string | undefined,
    og_image: null as string | null,
    og_title: null as string | null,
    og_description: sentence() as string | null,
    twitter_image: null as string | null,
    twitter_title: null as string | null,
    twitter_description: sentence() as string | null,
    meta_title: null as string | null,
    meta_description: sentence() as string | null,
    codeinjection_head: null as string | null,
    codeinjection_foot: null as string | null,
    canonical_url: null as string | null,
    accent_color: null as string | null,
    count: { posts: 0 },
    created_at: timestamp,
    updated_at: timestamp as string | null,
  };
}

export function tagBuilder(generate: () => TagValues) {
  function tag(overrides: Partial<Tag> = {}) {
    return { ...defaults(generate()), ...overrides };
  }

  tag.many = (input: number | Partial<Tag>[], overrides?: (index: number) => Partial<Tag>) =>
    typeof input === "number"
      ? Array.from({ length: input }, (_, index) => tag(overrides?.(index)))
      : input.map((item) => tag(item));

  return tag;
}
