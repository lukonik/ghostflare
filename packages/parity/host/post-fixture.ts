import { buildLexicalParagraph } from "./lexical";

// Ghost packages/testing/test-data/src/builders/post.ts, API response only.
type PostValues = {
  now: () => Date;
  sentence: () => string;
  paragraphs: (count: number) => string;
  paragraph: () => string;
  hex: () => string;
  uuid: () => string;
  suffix: (length: number) => string;
  featured: () => boolean;
};

type Post = Omit<ReturnType<typeof defaults>, "plaintext" | "url"> & {
  plaintext?: string;
  url?: string;
};

function defaults(values: PostValues) {
  const timestamp = values.now().toISOString();
  const title = values.sentence();
  const content = values.paragraphs(3);
  const excerpt = values.paragraph();
  const slug = title
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "");

  function id() {
    return Math.floor(values.now().getTime() / 1000).toString(16) + values.hex();
  }

  return {
    id: id(),
    uuid: values.uuid(),
    title,
    slug: `${slug}-${values.suffix(6).toLowerCase()}`,
    mobiledoc: null as string | null,
    lexical: buildLexicalParagraph(content) as string | null,
    html: `<p>${content}</p>`,
    plaintext: content,
    comment_id: id(),
    feature_image: null as string | null,
    feature_image_alt: null as string | null,
    feature_image_caption: null as string | null,
    featured: values.featured(),
    status: "draft" as "draft" | "published" | "scheduled" | "sent",
    visibility: "public" as "public" | "members" | "paid" | "tiers",
    email_segment: "all",
    email_subject: null as string | null,
    email_only: false,
    frontmatter: null as string | null,
    custom_excerpt: excerpt as string | null,
    excerpt: excerpt as string | null,
    codeinjection_head: null as string | null,
    codeinjection_foot: null as string | null,
    custom_template: null as string | null,
    canonical_url: null as string | null,
    og_image: null as string | null,
    og_title: null as string | null,
    og_description: null as string | null,
    twitter_image: null as string | null,
    twitter_title: null as string | null,
    twitter_description: null as string | null,
    meta_title: null as string | null,
    meta_description: null as string | null,
    reading_time: 0,
    url: undefined,
    created_at: timestamp,
    updated_at: timestamp,
    published_at: null as string | null,
  };
}

export function postBuilder(values: PostValues) {
  function post(overrides: Partial<Post> = {}): Post {
    return { ...defaults(values), ...overrides };
  }

  function many(input: Partial<Post>[]): Post[];
  function many(count: number, overrides?: (index: number) => Partial<Post>): Post[];
  function many(input: number | Partial<Post>[], overrides?: (index: number) => Partial<Post>) {
    return typeof input === "number"
      ? Array.from({ length: input }, (_, index) => post(overrides?.(index)))
      : input.map((item) => post(item));
  }

  post.many = many;
  return post;
}
