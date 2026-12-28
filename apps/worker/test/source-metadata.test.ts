import { expect, test } from "vitest";
import type { Author, Tag } from "@ghostflare/database";
import { renderSource, type SourceOptions, type SourcePost } from "../src/source";
import { sourceDefaults } from "../src/themes/settings";
import { resolveSharingUrls } from "../src/posts/sharing";

const origin = "https://example.test";
const updatedAt = "2026-04-18T12:34:56.000Z";
const tag: Tag = {
  id: "1",
  slug: "news",
  name: "News",
  visibility: "public",
  description: "Port news",
  meta_title: null,
  meta_description: null,
  og_title: null,
  og_description: null,
  twitter_title: null,
  twitter_description: null,
  canonical_url: null,
  og_image: null,
  twitter_image: null,
  createdAt: updatedAt,
  updatedAt,
};
const author: Author = {
  id: "1",
  slug: "avery",
  name: "Avery",
  profile_image: null,
  cover_image: null,
  website: "https://avery.example/",
  bio: "Reporter",
  location: null,
  facebook: "avery",
  twitter: "@avery",
  threads: null,
  bluesky: null,
  mastodon: null,
  tiktok: null,
  youtube: null,
  instagram: null,
  linkedin: null,
  meta_title: null,
  meta_description: null,
};
const post: SourcePost = {
  title: "Notes",
  slug: "notes",
  visibility: "public",
  html: "<p>First</p><p>Second</p>",
  tags: [tag, { ...tag, name: "#internal", visibility: "internal" }],
  primaryTag: tag,
  authors: [author],
  publishedAt: "2026-04-18T12:00:00.000Z",
  updatedAt,
};

function head(overrides: Partial<SourceOptions>) {
  const html = renderSource({
    view: "index",
    origin,
    key: "test",
    posts: [],
    featured: [],
    custom: sourceDefaults,
    useStructuredData: true,
    site: {
      title: "Reports",
      description: "Daily dispatches",
      navigation: [],
      secondary_navigation: [],
      members_signup_access: "all",
      members_support_address: "noreply",
      portal_name: true,
      editor_default_email_recipients: "visibility",
      default_content_visibility: "public",
      default_content_visibility_tiers: "[]",
      comments_enabled: "all",
      web_analytics: true,
    },
    ...overrides,
  });
  return html.split("</head>")[0];
}

function schema(head: string) {
  const json = head.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)?.[1];
  expect(json).toBeDefined();
  return JSON.parse(json!);
}

test("Source keeps canonicals and RSS on paged archives, with no card or description", () => {
  for (const archive of [{}, { tag }, { author }]) {
    const path = "tag" in archive ? "/tag/news/" : "author" in archive ? "/author/avery/" : "/";
    const html = head({ ...archive, page: 2, pages: 3 });
    expect(html).toContain('rel="canonical" href="' + origin + path + 'page/2/"');
    expect(html).toContain('type="application/rss+xml" title="Reports" href="' + origin + '/rss/"');
    expect(html).not.toMatch(/name="description"|og:title|twitter:card|application\/ld\+json/);
  }
  expect(schema(head({}))["@type"]).toBe("WebSite");
  expect(schema(head({ tag }))["@type"]).toBe("Series");
  const profile = head({ author });
  expect(profile).toContain('name="twitter:card" content="summary"');
  expect(schema(profile)).toMatchObject({
    "@type": "Person",
    description: author.bio,
    sameAs: ["https://avery.example/", "https://www.facebook.com/avery", "https://x.com/avery"],
  });
});

test("the Article schema round-trips arbitrary text without closing the script", () => {
  const headline = 'Sea & "Sky" </script><script>more</script>\u2028<!--';
  const image = origin + "/content/images/2026/01/sea.png";
  const html = head({ view: "post", post: { ...post, meta_title: headline, featureImage: image } });
  expect(html).not.toContain("</script><script>");
  expect(html).not.toContain("#internal");
  expect(html).toContain('property="article:tag" content="News"');
  expect(html).toContain('property="og:title" content="Sea &amp; &#34;Sky&#34; &lt;/script&gt;');
  expect(html).toContain('name="twitter:image" content="' + image + '"');
  expect(schema(html)).toMatchObject({
    "@type": "Article",
    headline,
    keywords: "News",
    image: { url: image },
    datePublished: post.publishedAt,
    dateModified: updatedAt,
    description: "First\n\nSecond",
  });
});

test("public buttons preserve paragraph breaks in automatic sharing descriptions", () => {
  const button = (label: string) =>
    `<div class="kg-card kg-button-card kg-align-center"><a href="/schedule/">${label}</a></div>`;
  const html = "<p>First</p>" + button("Morning") + button("Evening") + "<p>Last</p>";
  const description = "First\n\nMorningEvening\n\nLast";
  for (const view of ["post", "page"] as const) {
    const output = head({ view, post: { ...post, html } });
    expect(output).toContain(`property="og:description" content="${description}"`);
    expect(output).toContain(`name="twitter:description" content="${description}"`);
    expect(schema(output).description).toBe(description);
  }
});

test("custom canonical and card images leave the local schema URL and article image intact", () => {
  const overrides = {
    canonical_url: "https://other.example/notes/?a=1&b=2",
    og_image: "/content/images/2026/01/harbor.jpg",
    twitter_image: "https://cdn.example/sailing.png",
  };
  expect(resolveSharingUrls(overrides, origin)).toBe(true);
  expect(overrides.og_image).toBe(origin + "/content/images/2026/01/harbor.jpg");
  for (const view of ["post", "page", "index"] as const) {
    const archive = view === "index";
    const featureImage = origin + "/content/images/2026/01/boat.jpg";
    const html = head(
      archive
        ? { tag: { ...tag, ...overrides } }
        : { view, post: { ...post, ...overrides, featureImage } },
    );
    const local = origin + (archive ? "/tag/news/" : "/notes/");
    const canonical = "https://other.example/notes/?a=1&amp;b=2";
    expect(html).toContain('rel="canonical" href="' + canonical + '"');
    expect(html).toContain('property="og:url" content="' + canonical + '"');
    expect(html).toContain('name="twitter:url" content="' + canonical + '"');
    expect(html).toContain('property="og:image" content="' + overrides.og_image + '"');
    expect(html).toContain('name="twitter:image" content="' + overrides.twitter_image + '"');
    expect(schema(html)).toMatchObject({ url: local, mainEntityOfPage: local });
    if (!archive) expect(schema(html).image.url).toBe(featureImage);
  }
});

test("unsafe sharing URLs fail validation and cannot reach the head from stored data", () => {
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,test",
    "//other.example/a",
    "https://user:pass@example.test/",
    "/\\other.example/a",
  ]) {
    for (const key of ["canonical_url", "og_image", "twitter_image"]) {
      expect(resolveSharingUrls({ [key]: value }, origin)).toBe(false);
    }
    const html = head({
      view: "post",
      post: { ...post, canonical_url: value, og_image: value, twitter_image: value },
    });
    expect(html).not.toContain(value);
    expect(html).toContain('rel="canonical" href="' + origin + '/notes/"');
  }
});

test("only the access-checked excerpt feeds cards and the schema", () => {
  const restricted = head({ view: "post", post: { ...post, visibility: "members", html: "" } });
  expect(restricted).toContain('property="og:description" content="Daily dispatches"');
  expect(schema(restricted)).not.toHaveProperty("description");
  const teaser = head({
    view: "post",
    post: { ...post, visibility: "tiers", access: false, html: "<p>Open briefing</p>" },
  });
  expect(teaser).toContain('property="og:description" content="Open briefing"');
  expect(schema(teaser).description).toBe("Open briefing");
  const page = head({
    view: "page",
    post: { ...post, custom_excerpt: "Short", meta_description: "Long" },
  });
  expect(page).toContain('property="og:type" content="website"');
  expect(page).toContain('name="description" content="Long"');
  expect(page).toContain('name="twitter:description" content="Short"');
  expect(schema(page)).toMatchObject({ "@type": "Article", description: "Short" });
  const preview = head({ view: "post", post, preview: true, member: true });
  expect(preview).toContain('content="noindex,nofollow"');
  expect(preview).not.toMatch(/<script|og:title|twitter:card/);
  expect(head({ useStructuredData: false })).not.toMatch(
    /og:title|twitter:card|application\/ld\+json/,
  );
});

test("social summaries stop at Ghost's 50th word while JSON-LD keeps 500 characters", () => {
  const summary = "ferry ".repeat(48) + "we're";
  const body = summary + " sailing".repeat(50);
  const html = head({ view: "post", post: { ...post, html: "<p>" + body + "</p>" } });
  expect(html).toContain(
    'property="og:description" content="' + summary.replace("'", "&#39;") + '"',
  );
  expect(schema(html).description).toBe(body.slice(0, 500));
});
