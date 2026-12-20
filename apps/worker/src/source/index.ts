import font from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import { Liquid } from "liquidjs";
import type { NavigationItem, PublicationSettings } from "@ghostflare/database/staff";
import layout from "./default.liquid?raw";
import listing from "./index.liquid?raw";
import article from "./post.liquid?raw";
import standalone from "./page.liquid?raw";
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
  showTitleAndFeatureImage?: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

interface SourceOptions {
  view: "post" | "page" | "index";
  origin: string;
  site: PublicationSettings;
  key: string;
  post?: SourcePost;
  posts: SourcePost[];
  page?: number;
  pages?: number;
  member?: boolean;
  theme?: string;
  preview?: boolean;
}

// Only the reviewed Source files may use raw HTML and partials. Check every
// template again on retrieval, independent of the ZIP name or its manifest.
const sourceFiles = { default: layout, index: listing, post: article, page: standalone, signup };
export type SourceFiles = typeof sourceFiles;
export function matchesSource(files: SourceFiles) {
  return (Object.keys(sourceFiles) as (keyof SourceFiles)[]).every(
    (name) => files[name] === sourceFiles[name],
  );
}

// Upgrade the two reviewed four-file versions in memory. A supplied
// page template must always match the current five-file package.
export async function installedSource(files: SourceFiles) {
  if (matchesSource(files)) return files;
  if (
    Object.hasOwn(files, "page") ||
    typeof files.default !== "string" ||
    !matchesSource({ ...files, default: layout, page: standalone })
  )
    return null;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(files.default));
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
  return hex === "1ac3502191df3fd49ab662bbb8ddad39f6210743db25b6f2437336c2c3efb829" ||
    hex === "8025693e07f1d7731b8be90f5c249fe90a8f5026fe6a6d8bdc25349235439ca7"
    ? sourceFiles
    : null;
}

function compile(files: SourceFiles) {
  const engine = new Liquid({
    templates: {
      listing: files.index,
      article: files.post,
      page: files.page,
      signup: files.signup,
    },
    outputEscape: "escape",
    ownPropertyOnly: true,
    strictFilters: true,
  });
  const shell = engine.parse(files.default);
  return { engine, shell };
}
const bundled = compile(sourceFiles);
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
    slug: post.slug,
    showTitle: post.showTitleAndFeatureImage !== false,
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

// navigation.js and buildLinkClasses with navigationIcons disabled. Preserve
// fragment links (including Portal), protocol-relative URLs and list order.
function menu(items: NavigationItem[], origin: string, path: string) {
  const clean = (url: string) => url.split("#")[0].replace(/^\/|\/$/g, "");
  const location = clean(path);
  return items.flatMap(({ label, url }) => {
    if (!label?.trim()) return [];
    // HTML escaping alone cannot make an executable URL safe to follow.
    if (/^(?:javascript|data|vbscript):/i.test(url)) return [];
    let href = /^\/(?!\/)/.test(url) ? origin + url : url;
    try {
      // The Ghost url helper escapes Unicode once and keeps IPv6 literals.
      href = encodeURI(decodeURI(href)).replaceAll("%5B", "[").replaceAll("%5D", "]");
    } catch {
      href = "";
    }
    const target = clean(
      href.startsWith(origin + "/") || href === origin ? href.slice(origin.length) : href,
    );
    const active =
      target === location
        ? " nav-current"
        : target && location.startsWith(target + "/")
          ? " nav-current-parent"
          : "";
    const slug = label
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "");
    return [{ href, label, classes: "nav-" + slug + active }];
  });
}

export function renderSource(options: SourceOptions, files?: SourceFiles): string {
  if (files && !matchesSource(files)) throw new Error("Unrecognized Source templates");
  const { engine, shell } = files ? compile(files) : bundled;
  const { origin, site, key, member = false, page = 1, pages = 1 } = options;
  const { title, description } = site;
  const post = options.view !== "index" && options.post ? present(options.post) : null;
  const pagePath = (n: number) => (n === 1 ? "/" : "/page/" + n + "/");
  const path = post?.url ?? pagePath(page);
  return engine.renderSync(shell, {
    theme: options.theme,
    preview: options.preview,
    isPage: options.view === "page",
    font,
    css,
    script,
    title,
    key,
    post,
    member,
    description,
    metaDescription: description.trim(),
    navigation: menu(site.navigation, origin, path),
    secondaryNavigation: menu(site.secondary_navigation, origin, path),
    documentTitle: post?.title ?? title + (page === 1 ? "" : " (Page " + page + ")"),
    canonical: origin + path,
    next: !post && page < pages ? pagePath(page + 1) : null,
    previous: !post && page > 1 ? pagePath(page - 1) : null,
    posts: options.posts.map(present),
  });
}
