import font from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import { Liquid } from "liquidjs";
import layout from "./default.liquid?raw";
import listing from "./index.liquid?raw";
import article from "./post.liquid?raw";
import signup from "./signup.liquid?raw";
import css from "./screen.css?raw";
import script from "./source.js?raw";

export interface SourcePost {
  title: string;
  slug: string;
  /** Only access-checked HTML produced by the post renderer. */
  html: string;
  visibility: "public" | "members" | "paid";
  author: string;
  authorSlug?: string;
  featureImage?: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

interface SourceOptions {
  view: "post" | "index";
  origin: string;
  title: string;
  key: string;
  post?: SourcePost;
  posts: SourcePost[];
  page?: number;
  pages?: number;
  member?: boolean;
}

// Only build-time Source templates can access these partials and raw output.
// Uploaded templates use their own, restricted Liquid instance.
const engine = new Liquid({
  templates: { listing, article, signup },
  outputEscape: "escape",
  ownPropertyOnly: true,
  strictFilters: true,
});
const shell = engine.parse(layout);
const date = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function paragraphText(html: string) {
  return html
    .replace(/<\/?(?:p|br|figure|h[1-6])\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .trim()
    .replace(/\s+/g, " ");
}

function present(post: SourcePost) {
  const published = new Date(post.publishedAt ?? post.updatedAt);
  const text = paragraphText(post.html);
  const slug = post.authorSlug ?? post.author.split(/\s+/)[0].toLowerCase();
  return {
    title: post.title,
    html: post.html,
    restricted: post.visibility !== "public",
    url: "/" + encodeURIComponent(post.slug) + "/",
    author: post.author,
    authorUrl: "/author/" + encodeURIComponent(slug) + "/",
    featureImage: post.featureImage,
    date: date.format(published).replace("Sept", "Sep"),
    day: published.toISOString().slice(0, 10),
    excerpt: text.split(" ", 50).join(" "),
  };
}

export function renderSource(options: SourceOptions): string {
  const { origin, title, key, member = false, page = 1, pages = 1 } = options;
  const post = options.view === "post" && options.post ? present(options.post) : null;
  const pagePath = (n: number) => (n === 1 ? "/" : "/page/" + n + "/");
  return engine.renderSync(shell, {
    font,
    css,
    script,
    title,
    key,
    post,
    member,
    description: "Thoughts, stories and ideas.",
    documentTitle: post?.title ?? title + (page === 1 ? "" : " (Page " + page + ")"),
    canonical: origin + (post?.url ?? pagePath(page)),
    next: !post && page < pages ? pagePath(page + 1) : null,
    previous: !post && page > 1 ? pagePath(page - 1) : null,
    posts: options.posts.map(present),
  });
}
