import type { Author } from "@ghostflare/database";
import { contentText } from "../posts/plaintext";
import { sharingUrl } from "../posts/sharing";
import type { SourceOptions } from "./index";

// Ghost's default publication cover has fixed dimensions.
export const defaultCover = "https://static.ghost.org/v5.0.0/images/publication-cover.jpg";

// Source's author.hbs and Ghost's schema.js use different orders.
const platforms = [
  ["twitter", "X", "x.com/"],
  ["facebook", "Facebook", "www.facebook.com/"],
  ["linkedin", "LinkedIn", "www.linkedin.com/in/"],
  ["bluesky", "Bluesky", "bsky.app/profile/"],
  ["threads", "Threads", "www.threads.net/@"],
  ["mastodon", "Mastodon", ""],
  ["tiktok", "TikTok", "www.tiktok.com/@"],
  ["youtube", "YouTube", "www.youtube.com/"],
  ["instagram", "Instagram", "www.instagram.com/"],
] as const;

export function socialLinks(author: Author) {
  return platforms.flatMap(([key, name, prefix]) => {
    const value = author[key];
    if (!value) return [];
    if (key === "linkedin" && /^(in|company|school|pub)\//.test(value))
      return [{ key, name, url: "https://www.linkedin.com/" + value }];
    const handle = key === "twitter" || prefix.endsWith("@") ? value.replace(/^@/, "") : value;
    return [{ key, name, url: "https://" + prefix + handle }];
  });
}

function sameAs(author: Author) {
  const links = new Map(socialLinks(author).map(({ key, url }) => [key, url]));
  return [
    author.website,
    links.get("facebook"),
    links.get("twitter"),
    links.get("threads"),
    links.get("bluesky"),
    links.get("mastodon"),
    links.get("tiktok"),
    links.get("youtube"),
    links.get("instagram"),
    links.get("linkedin"),
  ].filter(Boolean);
}

function image(url?: string | null) {
  if (!url) return;
  return {
    "@type": "ImageObject",
    url,
    ...(url === defaultCover && { width: 1200, height: 840 }),
  };
}

function byline(author: Author, origin: string, contributor = false) {
  return {
    "@type": "Person",
    name: author.name,
    url: origin + "/author/" + encodeURIComponent(author.slug) + "/",
    sameAs: sameAs(author),
    image: image(author.profile_image && new URL(author.profile_image, origin).href),
    description: (contributor && author.meta_description) || undefined,
  };
}

// JSON-LD is HTML raw text. Escape script delimiters as JSON escapes so a
// parser recovers the original text, including ampersands and literal tags.
function inlineJson(schema: object) {
  return JSON.stringify(schema)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

// downsize-cjs counts runs of letters and digits, keeping the first
// punctuation mark that ends the last word (including apostrophes).
function cardExcerpt(text: string) {
  const last = [...text.matchAll(/[\p{L}0-9]+/gu)][49];
  return last ? text.slice(0, last.index + last[0].length + 1).trim() : text;
}

export function sourceMetadata(options: SourceOptions, localUrl: string) {
  const { origin, site, tag, author, post, page = 1 } = options;
  const archive = tag ?? author;
  const overrides = post ?? tag;
  const documentTitle = (
    overrides?.meta_title ||
    post?.title ||
    (archive ? archive.name + " - " : "") + site.title + (page === 1 ? "" : " (Page " + page + ")")
  ).trim();
  const description = post
    ? post.meta_description || post.custom_excerpt
    : author
      ? author.meta_description || author.bio
      : tag
        ? tag.meta_description || tag.description
        : site.description;
  const base = {
    documentTitle,
    canonicalUrl: sharingUrl(overrides?.canonical_url, origin) || localUrl,
    metaDescription: page === 1 && description?.trim(),
    rssUrl: origin + "/rss/",
  };
  if (!options.useStructuredData || options.preview || page > 1) return base;

  // Ghost derives both descriptions from the Content API excerpt, including
  // paragraph breaks around cards. Only parse the reader's authorized HTML.
  const excerpt = post && options.view !== "index" ? contentText(post.html).slice(0, 500) : "";
  const summary = post
    ? post.custom_excerpt || post.meta_description || cardExcerpt(excerpt) || site.description
    : description;
  const primary = post?.authors[0];
  const writer = author ?? primary;
  const tags = post?.tags.filter((tag) => tag.visibility === "public").map((tag) => tag.name) ?? [];
  const keywords = tags.join(", ") || undefined;
  const published = post?.publishedAt ? new Date(post.publishedAt).toISOString() : undefined;
  const modified = post ? new Date(post.updatedAt).toISOString() : undefined;
  const cover = author
    ? author.cover_image && new URL(author.cover_image, origin).href
    : post
      ? post.featureImage
      : !tag && defaultCover;
  const sized = options.featureSize;
  const socialImage = sized
    ? { "@type": "ImageObject", ...sized.cover, url: sized.socialUrl }
    : image(cover || (author ? undefined : defaultCover));
  const ogImage = image(sharingUrl(overrides?.og_image, origin)) ?? socialImage;
  const twitterImage = sharingUrl(overrides?.twitter_image, origin) ?? socialImage?.url;
  const publisher = {
    "@type": "Organization",
    name: site.title,
    url: origin + "/",
    logo: image(origin + "/favicon.ico"),
  };
  const schema = {
    "@context": "https://schema.org",
    // Ghost's schema points at the hosted article even with an external canonical.
    url: localUrl,
    mainEntityOfPage: localUrl,
    image: sized ? { "@type": "ImageObject", ...sized.cover } : image(cover || undefined),
    ...(post
      ? {
          "@type": "Article",
          publisher,
          author: primary && byline(primary, origin),
          contributor:
            post.authors.length > 1
              ? post.authors.slice(1).map((person) => byline(person, origin, true))
              : undefined,
          headline: documentTitle,
          datePublished: published,
          dateModified: modified,
          keywords,
          description: post.custom_excerpt || excerpt || post.meta_description || undefined,
        }
      : {
          ...(author
            ? { "@type": "Person", sameAs: sameAs(author) }
            : { "@type": tag ? "Series" : "WebSite", publisher }),
          name: archive?.name ?? site.title,
          description: base.metaDescription || undefined,
        }),
  };
  return {
    ...base,
    jsonLd: inlineJson(schema),
    sharing: {
      type: author ? "profile" : options.view === "post" ? "article" : "website",
      ogTitle: (overrides?.og_title || documentTitle).trim(),
      twitterTitle: (overrides?.twitter_title || documentTitle).trim(),
      ogDescription: (overrides?.og_description || summary)?.trim(),
      twitterDescription: (overrides?.twitter_description || summary)?.trim(),
      ogImage,
      twitterImage,
      published,
      modified,
      tags,
      keywords,
      author: primary?.name,
      facebook: writer?.facebook && "https://www.facebook.com/" + writer.facebook,
      twitter: writer?.twitter,
    },
  };
}
