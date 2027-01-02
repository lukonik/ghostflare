import {
  contentKey,
  createAuthorRepository,
  createPostRepository,
  createTagRepository,
  filterWebCards,
  listTiers,
  readContentOffer,
  type Reader,
  type Tier,
} from "@ghostflare/database";
import { publicationSettings, sourceLanguage } from "@ghostflare/database/staff";
import { getMemberByUuid } from "@ghostflare/database/members";
import { readAuthors } from "./authors";
import { currentMember } from "../members";
import { memberFirstName } from "../members/preferences";
import { signupSettings } from "../members/signup-access";
import { supportAddress } from "../members/support-address";
import { activeTheme, renderTheme, sourceSettings, type ThemeEnv } from "../themes";
import { sourceDefaults, type SourceSettings } from "../themes/settings";
import type { PostQuery } from "../themes/liquid";
import { cachedPublic, type PublicFill } from "./cache";
import type { MediaEnv } from "../media";
import { featureSize } from "../media/feature-size";
import {
  entryFields,
  entryRelations,
  readContentNewsletters,
  readContentPosts,
  readContentRecommendations,
} from "./content";
import { contentText } from "./plaintext";
import {
  renderMissingPage,
  renderSource,
  paragraphText,
  sourceHeaderCount,
  type SourceOptions,
  type SourceFiles,
} from "../source";
import type { AdminIdentity, StaffEnv } from "../auth";
import { analyticsConfig } from "../analytics/provider";
import { analyticsUuid } from "../analytics/identity";
import { browseTiers } from "../auth/tiers";
import { denied, failure, respond } from "../auth/http";
import { previewSettings } from "../themes/settings-api";
import { missingRecord } from "./admin";
import {
  listingOptions,
  listingPagination,
  pagination,
  projectListing,
  pageProjection,
  listingError,
  type ListingOptions,
} from "./listing";
import { readTags, segment } from "./tags";
import { renderFeed } from "./rss";
import { readerHtml } from "./outbound-links";

// Ghost's previews controller treats the UUID as a shareable capability.
// Resolve by UUID only. Previously published posts and pages retain that identifier.
export async function preview(request: Request, env: ThemeEnv) {
  const url = new URL(request.url);
  const match = /^\/p\/([a-f0-9-]{36})\/(?:(edit)\/)?$/i.exec(url.pathname);
  const id = match?.[1];
  const post =
    id &&
    ((await createPostRepository(env.DB).findByUuid(id)) ??
      (await createPostRepository(env.DB, "page").findByUuid(id)));
  const headers = new Headers({
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
  });
  if (!post) return missingPage({ headers });
  const statuses = url.searchParams.getAll("member_status");
  const tiers = url.searchParams.getAll("member_tier");
  const status = statuses[0] ?? "";
  if (
    statuses.length > 1 ||
    (status !== "" && status !== "anonymous" && status !== "free" && status !== "paid") ||
    (status && (tiers.length > 1 || tiers[0] === ""))
  )
    return missingPage({ headers });
  if (match?.[2]) {
    headers.set("location", "/ghost/#/editor/" + post.type + "/" + post.id + "/");
    return new Response(null, { status: 302, headers });
  }
  if (post.status === "published") {
    headers.set("location", "/" + encodeURIComponent(post.slug) + "/");
    // Ghost caches only this live permalink redirect. siteRoute overrides
    // the policy on private publications, including after a grant.
    headers.set("cache-control", "public, max-age=31536000");
    return new Response(null, { status: 301, headers });
  }
  if (!status) {
    url.searchParams.set("member_status", "free");
    headers.set("location", url.pathname + url.search);
    return new Response(null, { status: 302, headers });
  }
  // Simulate the requested audience independently of any staff or member
  // cookie. Gate the draft before either theme sees it, outside shared caches.
  const active = await activeTheme(env);
  if (active === null) return new Response("Theme unavailable", { status: 503, headers });
  // createPaidMemberShim includes all active paid tiers by default, or
  // just the specified slug, even if that tier has since been archived.
  const access =
    post.visibility === "public" ||
    (status !== "anonymous" && post.visibility === "members") ||
    (status === "paid" &&
      (post.visibility === "paid" ||
        (post.visibility === "tiers" &&
          post.tiers.some((tier) => (tiers[0] ? tier.slug === tiers[0] : tier.active)))));
  const boundary = post.html.indexOf("<!--members-only-->");
  const body = access ? post.html : post.html.slice(0, Math.max(0, boundary));
  const html = filterWebCards(body, status);
  const detail = {
    ...post,
    access,
    html,
    cardGated: html !== body,
  };
  // An arbitrary uploaded document can replace the referrer policy. Keep
  // private URLs on reviewed Source templates until G05 covers other themes.
  const custom = active ? sourceDefaults : (await sourceSettings(env.THEMES)).values;
  const response = await renderPage(
    request,
    env,
    active?.source ? active : undefined,
    custom,
    detail,
  );
  headers.forEach((value, key) => response.headers.set(key, value));
  response.headers.set(
    "content-security-policy",
    "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; font-src 'self'; frame-ancestors 'self'",
  );
  return response;
}

type PublicPost = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createPostRepository>["findPublicBySlug"]>>
>;
function pageFields(
  post: PublicPost & { uuid: string },
  url: URL,
  options:
    | ListingOptions
    | (Pick<ListingOptions, "fields" | "include"> & { identifier: "slug" | "id" }),
  directory?: Tier[],
) {
  const listing = "page" in options ? options : undefined;
  const identifier = "identifier" in options ? options.identifier : undefined;
  const text = contentText(post.html);
  const { access } = post;
  const { fields } = options;
  const custom =
    post.cardGated && fields && !fields.includes("custom_excerpt") ? null : post.custom_excerpt;
  const formats = listing?.formats ?? url.searchParams.get("formats")?.split(",") ?? ["html"];
  const { relations } = entryRelations(post, url.origin, options, identifier, directory);
  const data = {
    ...entryFields(post, url.origin),
    uuid: post.uuid,
    ...(formats.includes("html")
      ? { html: access && !post.html ? null : readerHtml(post.html, url.origin) }
      : {}),
    ...(formats.includes("plaintext") || (!listing && fields?.includes("plaintext"))
      ? { plaintext: access && !text ? undefined : text }
      : {}),
    excerpt: !access && !post.html ? "" : custom || text.slice(0, 500) || (access ? null : ""),
    ...relations,
    show_title_and_feature_image: post.showTitleAndFeatureImage,
  };
  if (listing) return projectListing({ ...data, comment_id: post.id }, listing);
  if (!fields) return data;
  // Page reads retain the identifier used to resolve the URL.
  return Object.fromEntries(
    Object.entries(data).filter(
      ([name]) =>
        fields.includes(name) ||
        name === identifier ||
        name === "authors" ||
        name === "tags" ||
        name === "tiers" ||
        (formats.includes(name) && url.searchParams.has("formats")),
    ),
  );
}

// Construct a narrow Liquid scope from the same reader-filtered D1 rows as
// Source. In particular, never pass a staff record, session or preview UUID.
function themePost(post: PublicPost) {
  const { access } = post;
  return {
    title: post.title,
    slug: post.slug,
    url: "/" + encodeURIComponent(post.slug) + "/",
    author: post.authors.map(({ name }) => name).join(", "),
    access,
    html: post.html,
    excerpt:
      access || post.html
        ? post.custom_excerpt || paragraphText(post.html).split(" ", 50).join(" ")
        : "",
  };
}

export async function contentResponse(url: URL, env: StaffEnv) {
  const { pathname, searchParams } = url;
  if (/^\/ghost\/api\/content\/posts(?:\/|$)/.test(pathname)) return readContentPosts(url, env);
  if (pathname === "/ghost/api/content/newsletters/")
    return readContentNewsletters(searchParams, env);
  if (pathname === "/ghost/api/content/recommendations/")
    return readContentRecommendations(searchParams, env);
  const offerPath = /^\/ghost\/api\/content\/offers\/([^/]+)\/$/.exec(pathname);
  if (offerPath) {
    const offer = await readContentOffer(env.DB, offerPath[1]);
    if (!offer)
      return failure(404, "NotFoundError", "Resource not found error, cannot read offer.", {
        context: "Offer not found.",
      });
    return respond(200, { offers: [offer] });
  }
  if (pathname === "/ghost/api/content/tiers/") return browseTiers(url, env, false);
  if (pathname.startsWith("/ghost/api/content/authors/")) return readAuthors(url, env);
  if (pathname.startsWith("/ghost/api/content/tags/")) return readTags(url, env, false);
  // Sodo fetches each index in one request. Browse filters, pagination and
  // requested fields do not change these anonymous projections.
  if (pathname === "/ghost/api/content/search-index/posts/") {
    const rows = await createPostRepository(env.DB).searchIndex(contentText);
    return respond(200, {
      posts: rows.map(({ id, slug, title, excerpt, updatedAt, visibility }) => ({
        id,
        slug,
        title,
        excerpt,
        url: url.origin + "/" + slug + "/",
        updated_at: updatedAt.replace(/Z$/, "+00:00"),
        visibility,
      })),
    });
  }
  if (pathname === "/ghost/api/content/search-index/authors/") {
    const rows = await createAuthorRepository(env.DB).searchIndex();
    return respond(200, {
      authors: rows.map(({ id, slug, name, profile_image }) => ({
        id,
        slug,
        name,
        url: url.origin + "/author/" + encodeURIComponent(slug) + "/",
        profile_image,
      })),
    });
  }
  if (pathname === "/ghost/api/content/search-index/tags/") {
    const rows = await createTagRepository(env.DB).searchIndex();
    return respond(200, {
      tags: rows.map(({ id, slug, name }) => ({
        id,
        slug,
        name,
        url: url.origin + "/tag/" + encodeURIComponent(slug) + "/",
      })),
    });
  }
  if (pathname === "/ghost/api/content/settings/") {
    const {
      title,
      description,
      navigation,
      secondary_navigation,
      comments_enabled,
      members_signup_access,
      members_support_address,
      portal_name,
      editor_default_email_recipients,
    } = await publicationSettings(env.DB);
    return respond(200, {
      settings: {
        title: title || null,
        description: description || null,
        url: url.origin + "/",
        navigation,
        secondary_navigation,
        comments_enabled,
        members_support_address,
        support_email_address: supportAddress(members_support_address, url.origin),
        portal_name,
        editor_default_email_recipients,
        ...signupSettings(members_signup_access),
      },
      meta: {},
    });
  }
  const match = /^\/ghost\/api\/content\/pages\/(?:(?:slug\/([^/]+)|([a-z0-9_-]+))\/)?$/.exec(
    pathname,
  );
  if (!match) return failure(404, "NotFoundError", "Resource not found");
  const [, slug, id] = match;
  const repo = createPostRepository(env.DB, "page");
  if (!slug && !id) {
    const options = listingOptions(searchParams, "pages", "content");
    if (options instanceof Response) return options;
    const { page, limit, fields, formats, query, include } = options;
    const body =
      !fields ||
      fields.includes("excerpt") ||
      formats.includes("html") ||
      formats.includes("plaintext");
    try {
      const { posts, total } = await repo.listContentPages({
        page,
        limit,
        query: { ...query, body },
      });
      const directory = include.includes("tiers") ? await listTiers(env.DB, true) : undefined;
      return respond(200, {
        pages: posts.map((post) => pageFields(post, url, options, directory)),
        meta: { pagination: listingPagination(page, limit, total) },
      });
    } catch (error) {
      return listingError("pages", error);
    }
  }
  const projection = pageProjection(searchParams, "read page");
  if (projection instanceof Response) return projection;
  const directory = projection.include.includes("tiers")
    ? await listTiers(env.DB, true)
    : undefined;
  const post = await repo.findContentPage(slug ? { slug: segment(slug) } : { id });
  if (!post) return missingRecord("page");
  const page = pageFields(
    post,
    url,
    { ...projection, identifier: slug ? "slug" : "id" },
    directory,
  );
  return respond(200, { pages: [page] });
}

function missingPage({ headers = new Headers(), invalidPage = false } = {}) {
  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(renderMissingPage(invalidPage), { status: 404, headers });
}

export async function publicPage(
  request: Request,
  env: ThemeEnv & Pick<MediaEnv, "MEDIA">,
  privateSite: boolean,
) {
  const { pathname, search } = new URL(request.url);
  // Ghost's pretty-urls runs before the collection, taxonomy and entry routers.
  // A Location assembled from the request path must stay site-relative.
  const redirect = (path: string) =>
    new Response(null, { status: 301, headers: { Location: path + search } });
  if (pathname.startsWith("//")) return missingPage();
  if (!pathname.endsWith("/") && !/\.[a-z0-9]+$/i.test(pathname))
    return redirect(pathname.replace(/\/{2,}/g, "/") + "/");
  if (/\/amp\/$/i.test(pathname)) return redirect(pathname.slice(0, -4));
  if (/[A-Z]/.test(pathname.replace(/%[a-f0-9]{2}/gi, ""))) return redirect(pathname.toLowerCase());
  // RSS and Admin aliases precede the taxonomy lookup, including unknown slugs.
  if (/^\/(?:(?:tag|author)\/[^/]+\/)?feed\/$/.test(pathname))
    return new Response(null, {
      status: 301,
      headers: { Location: pathname.slice(0, -5) + "rss/" },
    });
  const edit = /^\/(tag|author)\/([^/]+)\/edit\/$/.exec(pathname);
  if (edit) {
    const section = edit[1] === "tag" ? "tags" : "settings/staff";
    return Response.redirect(
      new URL("/ghost/#/" + section + "/" + edit[2] + "/", request.url),
      302,
    );
  }
  if (pathname === "/rss/")
    return privateSite
      ? renderFeed(request, env)
      : cachedPublic(request, env, () => renderFeed(request, env));
  const active = await activeTheme(env);
  if (active === null) return new Response("Theme unavailable", { status: 503 });
  // Read the exact settings used for this render before the cache lookup.
  // Uploaded packages never inherit the built-in theme's customizations.
  const settings = active ? undefined : await sourceSettings(env.THEMES);
  const analytics = analyticsConfig(env);
  const variant =
    privateSite || active?.templates
      ? null
      : [
          // Discard built-in English-only pages cached before locale support.
          active ? "source" : "source-v2",
          // A binding change can disable collection or change its destination
          // without a D1 write. Never serve the previous site's tracker.
          analytics
            ? analytics.stats.id + "/" + encodeURIComponent(analytics.tracker)
            : "no-tracking",
          env.USE_STRUCTURED_DATA === "true" ? "social-v2" : "private",
          active?.name ?? "source",
          active?.version ?? settings?.version,
        ].join("/");
  return cachedPublic(
    request,
    env,
    (fill) =>
      renderPage(
        request,
        env,
        active,
        settings?.values ?? sourceDefaults,
        undefined,
        analytics,
        fill && !active ? { fill, media: env.MEDIA } : undefined,
      ),
    variant,
  );
}

// The staff session is scoped to /ghost. Render the design preview here as
// an anonymous homepage without forwarding staff cookies or filling caches.
export async function previewSource(request: Request, env: ThemeEnv, staff: AdminIdentity) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (staff?.role !== "Owner" && staff?.role !== "Administrator") return denied();
  const custom = await previewSettings(request);
  if (custom instanceof Response) return custom;
  const page = await renderPage(new Request(new URL("/", request.url)), env, undefined, custom);
  page.headers.set(
    "Content-Security-Policy",
    "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://static.ghost.org; font-src 'self'",
  );
  page.headers.set("X-Robots-Tag", "noindex, nofollow");
  return page;
}

interface SourceFill {
  fill: PublicFill;
  media: MediaEnv["MEDIA"];
}

async function sourcePage(options: SourceOptions, files?: SourceFiles, shared?: SourceFill) {
  const { post, origin } = options;
  if (
    shared &&
    options.useStructuredData &&
    post?.access &&
    post.visibility === "public" &&
    post.featureImage &&
    !post.og_image &&
    !post.twitter_image
  ) {
    const size = await featureSize(shared.media, origin, post.featureImage);
    if (size === null) shared.fill.body = null;
    if (size) {
      // Render both views from the same authorized snapshot. A cache hit
      // must not replay the first reader's original social URLs.
      if (size.socialUrl !== size.cover.url)
        shared.fill.body = renderSource({
          ...options,
          featureSize: { cover: size.cover, socialUrl: size.cover.url },
        });
      return renderSource({ ...options, featureSize: size });
    }
  }
  return renderSource(options, files);
}

async function renderPage(
  request: Request,
  env: ThemeEnv,
  active: Awaited<ReturnType<typeof activeTheme>>,
  custom: SourceSettings,
  preview?: PublicPost,
  analytics?: ReturnType<typeof analyticsConfig>,
  shared?: SourceFill,
) {
  const { origin, pathname, search, searchParams } = new URL(request.url);
  const archive = /^\/(tag|author)\/([^/]+)(?:\/page\/(\d+)|\/(rss))?\/?$/i.exec(pathname);
  const pageParam = archive?.[3] ?? /^\/page\/(\d+)\/$/.exec(pathname)?.[1];
  if (Number(pageParam) === 1) {
    const root = archive ? "/" + archive[1] + "/" + archive[2] + "/" : "/";
    return new Response(null, { status: 301, headers: { Location: root + search } });
  }
  if (Number(pageParam) === 0) return missingPage({ invalidPage: true });
  const tag =
    archive?.[1] === "tag"
      ? await createTagRepository(env.DB).findBySlug(segment(archive[2]), {
          public: true,
          visibility: "public",
        })
      : undefined;
  const author =
    archive?.[1] === "author"
      ? await createAuthorRepository(env.DB).findBySlug(segment(archive[2]))
      : undefined;
  if (archive && !tag && !author) return missingPage();
  if (archive?.[4]) return renderFeed(request, env, tag ?? undefined, author ?? undefined);
  // The preview already has its simulated access and body. Source uses the
  // actual reader for subscription prompts, navigation and related posts.
  const account = request.headers.has("cookie") && (await currentMember(request, env));
  const member = !!account;
  const reader: Reader = account ? { uuid: account.id } : "anonymous";
  const repo = createPostRepository(env.DB);
  const entry = /^\/([^/]+)\/(?:(edit)\/)?$/.exec(pathname);
  const slug = entry?.[1];
  const detail =
    preview ??
    (slug &&
      ((await repo.findPublicBySlug(segment(slug), reader)) ??
        (await createPostRepository(env.DB, "page").findPublicBySlug(segment(slug), reader))));
  if (entry?.[2] && detail)
    return Response.redirect(
      origin + "/ghost/#/editor/" + detail.type + "/" + detail.id + "/",
      302,
    );
  const page = Number(pageParam ?? (archive || pathname === "/" ? 1 : NaN));
  const limit = active?.templates?.archiveLimit ?? 12;
  if (!detail && !Number.isSafeInteger(page * limit)) return missingPage();
  const view = detail ? detail.type : "index";
  if (detail) detail.html = readerHtml(detail.html, origin);
  const site = await publicationSettings(env.DB);
  async function queryPosts(query: PostQuery, omitTiers = false) {
    const current = detail || undefined;
    const byPrimaryTag = query.tag === "post.primary_tag.slug";
    const tag = byPrimaryTag ? current?.primaryTag?.slug : query.tag;
    if (byPrimaryTag && !tag) return [];
    const { posts } = await repo.listPublic({
      page: query.page ?? 1,
      limit: query.limit,
      reader: omitTiers && typeof reader === "object" ? { ...reader, omitTiers: true } : reader,
      tag,
      excludeId: query.excludeCurrent ? current?.id : undefined,
    });
    return posts;
  }

  if (active?.templates) {
    const template = active.templates[view] ?? active.templates.post;
    let posts: PublicPost[] = [];
    let pages;
    if (!detail) {
      // Check the route boundary even for a static index or a separate tag
      // query. In those cases only the total is needed from the listing.
      const collection = template.hasLoop && !template.query?.tag;
      const listing = await repo.listPublic({
        page,
        limit: collection ? limit : 1,
        reader,
        tagId: tag?.id,
        authorId: author?.id,
      });
      pages = pagination(page, limit, listing.total);
      if (page > pages.pages) return missingPage({ invalidPage: true });
      if (collection) posts = listing.posts;
    }
    if (template.query && (detail || template.query.tag)) posts = await queryPosts(template.query);
    return renderTheme(request, template, {
      site: { title: site.title },
      post: detail ? themePost(detail) : undefined,
      pagination: pages,
      posts: posts.map((post) => themePost({ ...post, html: readerHtml(post.html, origin) })),
    });
  }
  const key = await contentKey(env.DB);
  // Source's home header consumes the newest cards before Latest. Its
  // "See all" destination starts with those first twelve articles again.
  const headerCount = !archive && page === 1 ? sourceHeaderCount(custom) : 0;
  const allPosts = !archive && page === 2;
  const listing = detail
    ? null
    : await repo.listPublic({
        page: allPosts ? 1 : page,
        limit: allPosts ? limit * 2 : limit + headerCount,
        reader,
        tagId: tag?.id,
        authorId: author?.id,
      });
  const pages = Math.max(1, Math.ceil((listing?.total ?? 0) / limit));
  if (!detail && page > pages) return missingPage({ invalidPage: true });
  const comments =
    detail && view === "post" && detail.access && !preview && site.comments_enabled !== "off";
  const tracking = site.web_analytics && !preview && analytics;
  const profile =
    (comments || tracking) && account ? await getMemberByUuid(env.DB, account.id) : null;
  const html = await sourcePage(
    {
      view,
      site,
      language: active || preview || member ? "en" : await sourceLanguage(env.DB),
      origin,
      key,
      custom,
      tracker: tracking
        ? {
            host: tracking.tracker,
            site: tracking.stats.id,
            post: detail ? analyticsUuid(detail.id) : "undefined",
            type: detail ? detail.type : "null",
            member: profile?.uuid ?? "undefined",
            status: profile?.status ?? "undefined",
          }
        : undefined,
      useStructuredData: env.USE_STRUCTURED_DATA === "true",
      featured:
        headerCount && custom.show_featured_posts
          ? (
              await repo.listPublic({
                page: 1,
                limit: custom.header_style === "Magazine" ? 4 : 6,
                reader,
                featured: true,
              })
            ).posts
          : [],
      posts: listing?.posts ?? [],
      related:
        view === "post" && custom.show_related_articles
          ? // Source's #get includes authors only. Without the tier relation,
            // Ghost keeps specific-tier cards locked even for a matching reader.
            await queryPosts({ excludeCurrent: true, limit: 4 }, true)
          : [],
      author: author ?? undefined,
      tag: tag ?? undefined,
      page: detail ? 1 : page,
      pages,
      archivePath: !detail ? pathname : undefined,
      post: detail || undefined,
      discussion: comments
        ? {
            postId: detail.id,
            member: profile?.uuid,
            name: profile?.name,
            expertise: profile?.expertise,
            paid: !!profile && profile.status !== "free",
            disabled: profile?.can_comment === false,
          }
        : undefined,
      member,
      welcomeName:
        account &&
        pathname === "/" &&
        searchParams.get("action") === "signin" &&
        searchParams.get("success") === "true"
          ? memberFirstName(account.name)
          : undefined,
      preview: !!preview,
      theme: active?.name,
    },
    active?.source,
    shared,
  );
  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      // Only reviewed Source cards can be appended to an existing document.
      // A sandboxed theme may have been activated between page requests.
      ...(archive || page > 1 ? { "X-Ghostflare-Source": "archive" } : {}),
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    },
  });
}
