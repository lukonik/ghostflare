import font from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import italic from "@fontsource-variable/inter/files/inter-latin-wght-italic.woff2?url";
import serif from "@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?url";
import serifItalic from "@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-italic.woff2?url";
import mono from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";
import { Liquid } from "liquidjs";
import type { Author, Tag, SharingFields } from "@ghostflare/database";
import type { SourceSettings } from "../themes/settings";
import { defaultCover, socialLinks, sourceMetadata } from "./metadata";
import metadata from "./metadata.liquid?raw";
import header from "./header.liquid?raw";
import type { NavigationItem, PublicationSettings } from "@ghostflare/database/staff";
import { isUploadedImage, resizedUrl } from "../media/path";
import type { FeatureSize } from "../media/feature-size";
import { signupSettings } from "../members/signup-access";
import { supportAddress } from "../members/support-address";
import layout from "./default.liquid?raw";
import error from "./error.liquid?raw";
import listing from "./index.liquid?raw";
import article from "./post.liquid?raw";
import standalone from "./page.liquid?raw";
import signup from "./signup.liquid?raw";
import upgrade from "./upgrade.liquid?raw";
import featureImage from "./feature-image.liquid?raw";
import postCard from "./post-card.liquid?raw";
import screen from "./screen.css?raw";
import script from "./source.js?raw";
import emailNotice from "../members/email-notice.css?raw";
import mediaStyles from "./media.css?raw";
import mediaScript from "./media.js?raw";
import commentStyles from "./comments.css?raw";
import commentScript from "./comments.js?raw";

const css = `@font-face{font-family:Inter;src:url("${italic}") format("woff2");font-style:italic;font-weight:100 900;font-display:optional}
${screen}`;

export interface SourcePost extends Partial<SharingFields> {
  custom_excerpt?: string | null;
  title: string;
  slug: string;
  /** Only access-checked HTML produced by the post renderer. */
  html: string;
  visibility: "public" | "members" | "paid" | "tiers";
  access?: boolean;
  tiers?: { name: string }[];
  authors: Author[];
  featureImage?: string | null;
  featureImageAlt?: string | null;
  showTitleAndFeatureImage?: boolean;
  publishedAt: string | null;
  tags: Tag[];
  primaryTag: Tag | null;
  updatedAt: string;
}

export interface SourceOptions {
  language?: "en" | "de";
  useStructuredData?: boolean;
  featureSize?: FeatureSize;
  custom: SourceSettings;
  featured: SourcePost[];
  view: "post" | "page" | "index";
  origin: string;
  site: PublicationSettings;
  key: string;
  post?: SourcePost;
  tag?: Tag;
  author?: Author;
  posts: SourcePost[];
  related?: SourcePost[];
  page?: number;
  pages?: number;
  archivePath?: string;
  member?: boolean;
  welcomeName?: string | null;
  tracker?: {
    host: string;
    site: string;
    post: string;
    type: string;
    member: string;
    status: string;
  };
  discussion?: {
    postId: string;
    member?: string;
    name?: string | null;
    expertise?: string | null;
    paid: boolean;
    disabled: boolean;
  };
  theme?: string;
  preview?: boolean;
}

// Only reviewed Source files may use raw HTML and bundled partials. Sandboxed
// uploads resolve their own partials separately. Recheck Source on retrieval.
const sourceFiles = { default: layout, index: listing, post: article, page: standalone, signup };
export type SourceFiles = typeof sourceFiles;
export function matchesSource(files: SourceFiles) {
  return (Object.keys(sourceFiles) as (keyof SourceFiles)[]).every(
    (name) => files[name] === sourceFiles[name],
  );
}

// Upgrade only whole reviewed packages in memory. Hash in a fixed order
// including page when present, so mixed or modified uploads stay rejected.
export async function installedSource(files: SourceFiles) {
  if (matchesSource(files)) return files;
  const parts = [files.default, files.index, files.post];
  if (Object.hasOwn(files, "page")) parts.push(files.page);
  parts.push(files.signup);
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(parts)),
  );
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
  return hex === "fe27fbaf0f8fc3e732d70d50b3e77ec84b37ed94b094dbb504e959f07eca3315" || // e3da19c
    hex === "077fe0d5526ae2d278bf4de02667fa7c817293091e9ee44ed0b222cf5c24fca6" || // 9876b03
    hex === "131d8fa66b0273a3952ab4e76abad085c5dbf4c59dab8a4415e996b0f9351dd9" || // 9dfdc7d
    hex === "0edd4d2efef53f7166bc0647cb75efbb3c3f1e1d17d696f9867b7633db36e055" || // f0cc0b0
    hex === "f359bd217bfdc89fbf04bb76750c74cff590d88cde8a370ee990baf04f62e9ff" || // 72a6dec
    hex === "21581b6de5090e4894b6fd74300ceffa7c368b23c5f9b20fa4c3f9af13062501" || // 970f650
    hex === "ae779886eb1ac3fd0b54c00c4809cb45db4da39d15f0101eb1b119e007d39eb0" || // 615d35d
    hex === "8ed337b608f4210764cec814264a93d394fd24437517cb8bf9d4213ec5ab0b1a" || // 3966065
    hex === "a30d1a42bb5b6a5f933795a475704e2ca257647d6ef3b220bee43096f20de879" || // d73ddaf
    hex === "e7bb5a2f8c14c22ff2a9f4f6669de362ee26d0d4d04bdf9462c2329b829842c9" || // 46fad3f
    hex === "3cbc6664d74fc41b6ab075a0329640a567aa996db7923f4c7918a1c6b02c3ebc" || // 5e2ea80
    hex === "623c8b1dda1ba48b56fae1d12d09ad6e928455747b0e6a69e7befac4b17158c8" || // 87da172
    hex === "51343d72a665606525d34b9a6288f9bf3fcff7411641ad8807e1a993b1a03d23" || // f5581ac
    hex === "cc8d57a39b597f6918123609e19f7a0dea71e5a01b1f96a15e1a493fb4b79870" || // c226313
    hex === "2ab8339c2621562b85320fbd2911bcd0af76cd8d3f46d1c61b5da5fbca7c5cb4" // 73a92cc
    ? sourceFiles
    : null;
}

function compile(files: SourceFiles) {
  const engine = new Liquid({
    templates: {
      listing: files.index,
      header,
      metadata,
      article: files.post,
      page: files.page,
      signup: files.signup,
      upgrade,
      featureImage,
      postCard,
    },
    outputEscape: "escape",
    ownPropertyOnly: true,
    strictFilters: true,
  });
  const shell = engine.parse(files.default);
  return { engine, shell };
}
// Only the built-in layout gets a language slot. Keep the exact reviewed
// file set used to recognize and render uploaded Source packages intact.
const bundled = compile({
  ...sourceFiles,
  default: layout.replace('<html lang="en"', '<html lang="{{ language }}"'),
});
// Ghost serves its built-in error view independently of Source's layout.
const missing = bundled.engine.parse(error);
export function renderMissingPage(invalidPage: boolean) {
  return bundled.engine.renderSync(missing, {
    message: invalidPage ? "Page not found." : "Page not found",
  });
}

const date = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function paragraphText(html: string) {
  return html
    .replace(/<\/?(?:p|br|figure|h[1-6]|li|blockquote)\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .trim()
    .replace(/\s+/g, " ");
}

const tagPath = (tag: Tag) => "/tag/" + encodeURIComponent(tag.slug) + "/";
const authorPath = (author: Author) => "/author/" + encodeURIComponent(author.slug) + "/";

// Source's img_url helper returns site-relative paths for uploaded images.
function portrait(src: string | null, origin: string, width: number) {
  return src && isUploadedImage(src, origin)
    ? resizedUrl(src.slice(origin.length), width, true)
    : src;
}

function cover(post: SourcePost, origin: string, listing: boolean) {
  if (!post.featureImage || !isUploadedImage(post.featureImage, origin)) return null;
  const path = post.featureImage.slice(origin.length);
  const widths = listing ? [160, 320, 600, 960, 1200, 2000] : [320, 600, 960, 1200, 2000];
  return {
    src: resizedUrl(path, listing ? 600 : 1200),
    srcset: widths.map((width) => `${resizedUrl(path, width, true)} ${width}w`).join(", "),
    alt: post.featureImageAlt || post.title,
  };
}

function audience(post: SourcePost) {
  if (post.visibility === "paid") return "paying subscribers";
  if (post.visibility !== "tiers" || !post.tiers?.length) return "subscribers";
  const names = post.tiers.map((tier) => tier.name);
  const tiers =
    names.length === 1
      ? names[0] + " tier"
      : names.slice(0, -1).join(", ") + " and " + names.at(-1) + " tiers";
  return "subscribers on the " + tiers;
}

function present(post: SourcePost, origin: string, member: boolean, listing = false) {
  const published = new Date(post.publishedAt ?? post.updatedAt);
  const text = paragraphText(post.html);
  return {
    title: post.title,
    slug: post.slug,
    tagClasses: post.tags.map((tag) => " tag-" + tag.slug).join(""),
    primaryTag: post.primaryTag
      ? { name: post.primaryTag.name, url: origin + tagPath(post.primaryTag) }
      : null,
    showTitle: post.showTitleAndFeatureImage !== false,
    html: post.html,
    access:
      post.access ?? (post.visibility === "public" || (post.visibility === "members" && member)),
    audience: audience(post),
    url: "/" + encodeURIComponent(post.slug) + "/",
    author: post.authors.map(({ name }) => name).join(", "),
    authors: post.authors.map((author) => ({
      name: author.name,
      url: authorPath(author),
      image: portrait(author.profile_image, origin, 160),
    })),
    featureImage: cover(post, origin, listing),
    date: date.format(published).replace("Sept", "Sep"),
    day: published.toISOString().slice(0, 10),
    customExcerpt: post.custom_excerpt,
    excerpt: post.custom_excerpt || text.split(" ", 50).join(" "),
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

// Source's home.hbs uses a separate query for the cards after each header.
export function sourceHeaderCount(custom: SourceSettings) {
  if (custom.header_style === "Magazine") return 7;
  if (custom.header_style === "Highlight") return custom.show_featured_posts ? 4 : 10;
  return 0;
}

function appearance(custom: SourceSettings) {
  const color = custom.site_background_color;
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const light = rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114 < 128000;
  const fontName = (name: string) =>
    name === "Elegant serif" ? "serif" : name === "Consistent mono" ? "mono" : "sans";
  return {
    custom,
    light,
    serif,
    serifItalic,
    mono,
    titleFont: fontName(custom.title_font),
    bodyFont: fontName(custom.body_font),
    navigationLayout:
      custom.navigation_layout === "Stacked"
        ? "stacked"
        : custom.navigation_layout === "Logo on the left"
          ? "left-logo"
          : "middle-logo",
    accent: custom.header_and_footer_color === "Accent color",
  };
}

export function renderSource(options: SourceOptions, files?: SourceFiles): string {
  if (files && !matchesSource(files)) throw new Error("Unrecognized Source templates");
  const { engine, shell } = files ? compile(files) : bundled;
  const { origin, site, key, member = false, page = 1, pages = 1 } = options;
  const { title, description } = site;
  const { tag, author, custom } = options;
  const post =
    options.view !== "index" && options.post ? present(options.post, origin, member) : null;
  const media = post && /class="kg-card kg-(file|audio|video)-card/.test(post.html);
  // Previews stay script-free. Use native playback inside the sandbox and
  // leave the stored HTML and public players untouched.
  if (post && media && options.preview) {
    post.html = post.html.replace(/<(audio|video) src=/g, "<$1 controls src=");
  }
  const root = tag ? tagPath(tag) : author ? authorPath(author) : "/";
  const pagePath = (n: number) => root + (n === 1 ? "" : "page/" + n + "/");
  const path = post?.url ?? options.archivePath ?? pagePath(page);
  const home = !tag && !author && !post && page === 1;
  const count = home ? sourceHeaderCount(custom) : 0;
  const cards = options.posts.map((item) => present(item, origin, member, true));
  const cardWithoutTags = (item: SourcePost) =>
    present({ ...item, tags: [], primaryTag: null }, origin, member, true);
  const access = signupSettings(site.members_signup_access);
  const { discussion } = options;
  const composer =
    discussion?.member &&
    !discussion.disabled &&
    (site.comments_enabled === "all" || (site.comments_enabled === "paid" && discussion.paid))
      ? { name: discussion.name, expertise: discussion.expertise }
      : null;
  return engine.renderSync(shell, {
    ...appearance(custom),
    ...sourceMetadata(options, origin + path),
    language: options.language === "de" ? "de" : "en",
    defaultCover,
    home,
    membersEnabled: access.members_enabled,
    membersInviteOnly: access.members_invite_only,
    membersSignupAccess: access.members_signup_access,
    showCta: access.members_enabled && !member && cards.length >= 7,
    lead: cards.slice(0, count),
    featured: options.featured.map(cardWithoutTags),
    theme: options.theme,
    preview: !!options.preview,
    tracker: options.preview ? undefined : options.tracker,
    isPage: options.view === "page",
    font,
    css: [
      css,
      (member || (home && access.members_enabled)) && emailNotice,
      media && mediaStyles,
      options.discussion && commentStyles,
    ]
      .filter(Boolean)
      .join("\n"),
    script: [script, media && mediaScript, options.discussion && commentScript]
      .filter(Boolean)
      .join("\n"),
    commentPostId: options.discussion?.postId,
    commentsMode: site.comments_enabled,
    commentsMember: options.discussion?.member ?? "",
    composer,
    commentsPaidMember: options.discussion?.paid ?? false,
    commentsDisabled: options.discussion?.disabled ?? false,
    commentsSupport: supportAddress(site.members_support_address, origin),
    title,
    key,
    post,
    tag,
    author: author
      ? {
          ...author,
          profile_image: portrait(author.profile_image, origin, 320),
          links: socialLinks(author),
        }
      : null,
    member,
    welcomeName: home && !options.preview ? options.welcomeName || null : null,
    description,
    navigation: menu(site.navigation, origin, path),
    secondaryNavigation: menu(site.secondary_navigation, origin, path),
    next: !post && page < pages ? origin + pagePath(page + 1) : null,
    previous: !post && page > 1 ? origin + pagePath(page - 1) : null,
    allPosts: origin + "/page/2/",
    posts: cards.slice(count),
    // Source's post.hbs requests authors only, so these cards have no tags.
    related: options.related?.map(cardWithoutTags),
  });
}
