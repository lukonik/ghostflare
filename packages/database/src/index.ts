import type { D1Database } from "@cloudflare/workers-types";
import { and, asc, count, desc, eq, exists, inArray, ne, sql, type SQL } from "drizzle-orm";
import type { BatchResponse } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text, type SQLiteSelect } from "drizzle-orm/sqlite-core";
import { lexicalColumn, storeLexical } from "./lexical-storage";
import {
  queueNewsletter,
  scheduledSend,
  scheduleNewsletter,
  type NewsletterSend,
} from "./newsletters";
import { nextPostVersion, revisionAuthor } from "./post-revisions";
export { confirmDraftSave, listPostRevisions } from "./post-revisions";
import { contentQuery, listingQuery, type ContentBrowse, type ListingQuery } from "./content-query";
import { readingTime } from "./reading-time";
import { filterWebCards, type CardAudience } from "./web-cards";
export { filterWebCards, gatedWebCard } from "./web-cards";
export { readingTime } from "./reading-time";
export {
  ContentQueryError,
  isRestrictedAdminOrderField,
  parseContentFilter,
} from "./content-query";
export {
  browseContentRecommendations,
  recordRecommendationClick,
  RecommendationOrderError,
} from "./recommendations";
export { readContentOffer } from "./offers";
import { sharingColumns, sharingFields, type SharingFields } from "./sharing";
export { sharingFields, type SharingFields } from "./sharing";
import { insertTiers, replaceTiers, tierRows, withTiers, tierWriteError, type Tier } from "./tiers";
export {
  addTier,
  editTier,
  getTier,
  listTiers,
  TierInputError,
  type Tier,
  type TierInput,
} from "./tiers";
export { setMemberTiers } from "./members";
export { analyticsPosts, topReportedCommenters, type AnalyticsPost } from "./analytics";
export {
  addIntegration,
  deleteIntegration,
  editIntegration,
  getIntegration,
  integrationPermission,
  listIntegrations,
  lookupApiKey,
  refreshIntegrationKey,
  staffToken,
  lookupContentKeyType,
  recordStaffActivity,
  type AdminActor,
  type IntegrationInput,
} from "./api-keys";
export {
  addWebhook,
  deleteWebhook,
  editWebhook,
  findWebhooksByEvent,
  isWebhookCurrent,
  listWebhooks,
  recordWebhookResult,
  WebhookInputError,
  type Webhook,
  type WebhookInput,
  type WebhookTarget,
} from "./webhooks";

import {
  authorFilter,
  authorRows,
  insertAuthors,
  replaceAuthors,
  withAuthors,
  type Author,
  type AuthorFilter,
} from "./authors";
export {
  createAuthorRepository,
  AuthorInputError,
  type Author,
  type AuthorFilter,
  type AuthorReference,
} from "./authors";
import {
  replaceTags,
  retrySlug,
  tagFilter,
  tagRows,
  withTags,
  type Tag,
  type TagReference,
  type TagFilter,
} from "./tags";
export {
  createTagRepository,
  TagInputError,
  type Tag,
  type TagInput,
  type TagReference,
  type TagFilter,
} from "./tags";

const posts = sqliteTable("posts", {
  id: text().primaryKey(),
  uuid: text().notNull(),
  type: text({ enum: ["post", "page"] })
    .notNull()
    .default("post"),
  title: text().notNull(),
  featured: integer({ mode: "boolean" }).notNull().default(false),
  ...sharingColumns(),
  custom_excerpt: text(),
  email_subject: text(),
  featureImage: text("feature_image"),
  featureImageAlt: text("feature_image_alt"),
  showTitleAndFeatureImage: integer("show_title_and_feature_image", { mode: "boolean" })
    .notNull()
    .default(true),
  slug: text().notNull(),
  authorId: text("author_id").notNull(),
  lexical: lexicalColumn().notNull(),
  html: text().notNull(),
  visibility: text({ enum: ["public", "members", "paid", "tiers"] }).notNull(),
  status: text({ enum: ["draft", "scheduled", "published"] }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  publishedAt: text("published_at"),
  publishedBy: text("published_by"),
});

export async function contentKey(binding: D1Database) {
  const key = await binding
    .prepare("SELECT value FROM content_key WHERE id=1")
    .first<string>("value");
  if (!key) throw new Error("Missing publication key");
  return key;
}

export async function publicRevision(binding: D1Database) {
  const value = await binding
    .prepare("SELECT value FROM public_revision WHERE id=1")
    .first<string>("value");
  if (!value) throw new Error("Missing publication revision");
  return value;
}

export type ScheduledPublication = { id: string; updatedAt: string; previousUpdatedAt: string };

// One indexed write publishes all due web-only posts and pages. Capture
// webhook versions in the same batch so another editor
// cannot cancel or reschedule them between the read and the update.
// A delayed tick must still advance the version past any last-minute edit.
// Ghost's internal publisher is the current Owner. Missing that role makes
// the published_requires_publisher constraint abort the whole tick.
export async function publishDue(
  binding: D1Database,
  scheduledTime: number,
  onPublished?: (posts: ScheduledPublication[]) => Promise<void>,
) {
  const tick = new Date(scheduledTime).toISOString();
  const version = "max(?, strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'))";
  const due = `status = 'scheduled' AND published_at <= ?
    AND NOT EXISTS (SELECT 1 FROM scheduled_newsletters WHERE post_id = posts.id)`;
  const capture = onPublished
    ? [
        binding
          .prepare(`SELECT id, updated_at AS previousUpdatedAt, ${version} AS updatedAt
        FROM posts WHERE ${due} AND type = 'post'`)
          .bind(tick, tick),
      ]
    : [];
  const results = await binding.batch<ScheduledPublication & { published: number }>([
    ...capture,
    binding
      .prepare(`UPDATE posts SET status = 'published',
        published_by = (SELECT id FROM staff_user WHERE role = 'Owner'),
        updated_at = ${version} WHERE ${due}`)
      .bind(tick, tick),
    // Count only posts and pages, excluding the revision trigger's writes.
    binding.prepare("SELECT changes() AS published"),
  ]);
  if (onPublished && results[0].results.length) await onPublished(results[0].results);
  const emailed = await publishScheduledNewsletters(binding, tick, onPublished);
  return results.at(-1)!.results[0].published + emailed;
}

// Each edition and its article commit together. Other schedules can still
// run if one audience fails. A concurrent edit or tick invalidates the read.
async function publishScheduledNewsletters(
  binding: D1Database,
  tick: string,
  onPublished?: (posts: ScheduledPublication[]) => Promise<void>,
) {
  const db = drizzle(binding);
  const { results } = await binding
    .prepare(`SELECT p.id, p.updated_at AS previousUpdatedAt,
      s.newsletter_id, n.slug FROM posts p JOIN scheduled_newsletters s ON s.post_id = p.id
      JOIN newsletters n ON n.id = s.newsletter_id
      WHERE p.type = 'post' AND p.status = 'scheduled' AND p.published_at <= ?
      ORDER BY p.published_at, p.id`)
    .bind(tick)
    .all<{ id: string; previousUpdatedAt: string; newsletter_id: string; slug: string }>();
  const published: ScheduledPublication[] = [];
  let failed = false;
  for (const { id, previousUpdatedAt, newsletter_id, slug } of results) {
    const send = scheduledSend(newsletter_id, slug);
    const update = db
      .update(posts)
      .set({
        status: "published",
        publishedBy: sql`(select id from staff_user where role = 'Owner')`,
        updatedAt: sql`max(${tick}, strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'))`,
      })
      .where(
        and(
          eq(posts.id, id),
          eq(posts.updatedAt, previousUpdatedAt),
          eq(posts.status, "scheduled"),
          sql`published_at <= ${tick}`,
          scheduledList(id, send.id),
        ),
      )
      .returning({ updatedAt: posts.updatedAt });
    try {
      const [[saved]] = await db.batch([update, ...queueNewsletter(db, id, send)]);
      if (saved) published.push({ id, previousUpdatedAt, updatedAt: saved.updatedAt });
    } catch {
      // Keep the failed schedule for the next tick. Never expose query parameters.
      failed = true;
    }
  }
  if (onPublished && published.length) await onPublished(published);
  if (failed) throw new Error("Could not publish a scheduled newsletter");
  return published.length;
}

function scheduledList(postId: string, newsletterId: string) {
  return sql`exists (select 1 from scheduled_newsletters
    where post_id = ${postId} and newsletter_id = ${newsletterId})`;
}

export type Post = typeof posts.$inferSelect & {
  tiers: Tier[];
  tags: Tag[];
  primaryTag: Tag | null;
  authors: Author[];
  primaryAuthor: Author | null;
};
export type PostType = Post["type"];
type PostOptions = Partial<
  Pick<
    Post,
    | "visibility"
    | "status"
    | "featured"
    | "custom_excerpt"
    | "email_subject"
    | "showTitleAndFeatureImage"
    | "featureImage"
    | "featureImageAlt"
    | "publishedAt"
  > &
    SharingFields
> & {
  revisionAuthorId?: string;
  tags?: TagReference[];
  tiers?: string[];
  authorIds?: string[];
};
export type Draft = Pick<Post, "id" | "title" | "slug" | "authorId" | "lexical" | "html"> &
  PostOptions;
export type PostEdit = Partial<Pick<Post, "title" | "slug" | "authorId">> &
  PostOptions &
  ({ lexical: string; html: string } | { lexical?: never; html?: never }) & {
    publisherId?: string;
    newsletter?: NewsletterSend;
  };

export type Reader = "anonymous" | "member" | { uuid: string; omitTiers?: boolean };
// Unscoped repository calls only return fully public rows. Explicit readers
// can discover restricted titles, including those with no matching tier.
function published(reader?: Reader) {
  return and(eq(posts.status, "published"), reader ? undefined : eq(posts.visibility, "public"));
}

// Resolve the current grant in the same snapshot as the post. An archived
// tier still grants access, and an empty selection cannot match any reader.
function readerFields(reader?: Reader) {
  const member =
    typeof reader === "object"
      ? sql`exists (select 1 from member_profile where uuid = ${reader.uuid})`
      : sql`${reader === "member" ? 1 : 0}`;
  // Ghost's getPostAccessFilter fails closed when a query omits the tiers
  // relation (for example, Source's related posts include only authors).
  const granted =
    typeof reader === "object"
      ? sql`exists (select 1 from member_access g
    where g.member_uuid = ${reader.uuid} and (${posts.visibility} = 'paid' or
      (${reader.omitTiers ? 0 : 1} and ${posts.visibility} = 'tiers' and exists (select 1 from posts_tiers pt
        where pt.post_id = ${posts.id} and pt.tier_id = g.tier_id))))`
      : sql`0`;
  const access = sql`${posts.visibility} = 'public' or
    (${posts.visibility} = 'members' and ${member}) or ${granted}`;
  const html = sql<string>`case when ${access} then ${posts.html}
    else substr(${posts.html}, 1, max(0, instr(${posts.html}, '<!--members-only-->') - 1)) end`;
  // A grant for any tier takes a reader out of the free segment, even
  // when the current post is public or the query omitted tier relations.
  const cardAudience =
    typeof reader === "object"
      ? sql<CardAudience>`case when not ${member} then 'anonymous'
          when exists (select 1 from member_access where member_uuid = ${reader.uuid}) then 'paid'
          else 'free' end`
      : sql<CardAudience>`${reader === "member" ? "free" : "anonymous"}`;
  return {
    ...publicFields,
    access: access.mapWith(Boolean),
    html,
    cardAudience,
  };
}

function readerBody<T extends { html: string; cardAudience: CardAudience }>({
  cardAudience,
  ...post
}: T) {
  const html = filterWebCards(post.html, cardAudience);
  return { ...post, html, cardGated: html !== post.html };
}
const publicFields = {
  id: posts.id,
  type: posts.type,
  title: posts.title,
  featured: posts.featured,
  custom_excerpt: posts.custom_excerpt,
  meta_title: posts.meta_title,
  meta_description: posts.meta_description,
  og_title: posts.og_title,
  og_description: posts.og_description,
  twitter_title: posts.twitter_title,
  twitter_description: posts.twitter_description,
  canonical_url: posts.canonical_url,
  og_image: posts.og_image,
  twitter_image: posts.twitter_image,
  featureImage: posts.featureImage,
  featureImageAlt: posts.featureImageAlt,
  showTitleAndFeatureImage: posts.showTitleAndFeatureImage,
  slug: posts.slug,
  authorId: posts.authorId,
  visibility: posts.visibility,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
  publishedAt: posts.publishedAt,
};

// Post.onSaving changes the publisher only on transition to published.
function publicationFields(patch: PostEdit, updatedAt: string | SQL) {
  const date = patch.publishedAt;
  if (patch.status === "published") {
    return {
      publishedAt: sql`coalesce(${date === undefined ? posts.publishedAt : date}, ${updatedAt})`,
      publishedBy: sql`case when ${posts.status} = 'published' then ${posts.publishedBy}
        else ${patch.publisherId ?? posts.authorId} end`,
    };
  }
  // Clearing the publication date of a live post selects now.
  if (patch.status === undefined && date === null) {
    return { publishedAt: sql`case when ${posts.status} = 'published' then ${updatedAt} end` };
  }
  return { publishedAt: date };
}

function pageOffset(page: number, limit: number) {
  const offset = (page - 1) * limit;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    !Number.isSafeInteger(offset)
  ) {
    throw new RangeError("Invalid page or limit");
  }
  return offset;
}

export function createPostRepository(binding: D1Database, type: PostType = "post") {
  const db = drizzle(binding);
  const scope = eq(posts.type, type);

  function relatedIds(filter: SQL | undefined, order: SQL[] = [], limit = 1, offset = 0) {
    return db
      .select({ id: posts.id })
      .from(posts)
      .where(filter)
      .orderBy(...order)
      .limit(limit)
      .offset(offset);
  }

  async function findPrivate(identifier: SQL) {
    const filter = and(scope, identifier);
    const ids = relatedIds(filter);
    const [post, rows, authors, tiers] = await db.batch([
      db.select().from(posts).where(filter),
      tagRows(db, ids),
      authorRows(db, ids),
      tierRows(db, ids),
    ]);
    return withTiers(withAuthors(withTags(post, rows), authors), tiers).at(0) ?? null;
  }

  async function findPublic(identifier: SQL, reader?: Reader) {
    const filter = and(scope, published(reader), identifier);
    const ids = relatedIds(filter);
    const [post, rows, authors, tiers] = await db.batch([
      db.select(readerFields(reader)).from(posts).where(filter),
      tagRows(db, ids),
      authorRows(db, ids),
      tierRows(db, ids),
    ]);
    return (
      withTiers(withAuthors(withTags(post.map(readerBody), rows), authors), tiers).at(0) ?? null
    );
  }

  // Both keyed APIs always use the anonymous view, even with a member cookie.
  function readContent<T extends SQLiteSelect>(
    query: T,
    condition: SQL | undefined,
    order: SQL[],
    limit: number,
    offset: number,
  ) {
    const filter = and(scope, published("anonymous"), condition);
    const ids = relatedIds(filter, order, limit, offset);
    return db.batch([
      query
        .where(filter)
        .orderBy(...order)
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(posts).where(filter),
      tagRows(db, ids),
      authorRows(db, ids),
      tierRows(db, ids),
    ]);
  }

  // Only keyed Content page queries return a UUID, which also identifies
  // a shareable preview. Keep the ordinary reader projection unchanged.
  async function contentPageRows(
    condition: SQL | undefined,
    order: SQL[] = [],
    limit = 1,
    offset = 0,
    body = true,
  ) {
    if (type !== "page") throw new TypeError("Content pages require a page repository");
    const fields = {
      ...readerFields("anonymous"),
      uuid: posts.uuid,
      ...(body ? {} : { html: sql<string>`''` }),
    };
    const [items, [summary], relations, authors, tiers] = await readContent(
      db.select(fields).from(posts).$dynamic(),
      condition,
      order,
      limit,
      offset,
    );
    return {
      posts: withTiers(withAuthors(withTags(items.map(readerBody), relations), authors), tiers),
      total: summary.total,
    };
  }

  // The keyed posts API also exposes the subject and computes reading time.
  async function contentRows(
    condition: SQL | undefined,
    order: SQL[],
    limit: number,
    offset: number,
    body = true,
  ) {
    if (type !== "post") throw new TypeError("Content queries require a post repository");
    const fields = {
      ...publicFields,
      // Avoid fetching large HTML values for narrow field selections.
      html: body ? posts.html : sql<string>`''`,
      uuid: posts.uuid,
      email_subject: posts.email_subject,
    };
    const [items, [summary], relations, authors, tiers] = await readContent(
      db.select(fields).from(posts).$dynamic(),
      condition,
      order,
      limit,
      offset,
    );
    // Ghost computes reading time before applying the paywall. Return only the
    // aggregate and the anonymous preview, never the hidden suffix.
    const visible = items.map(({ html, ...post }) => {
      const access = post.visibility === "public";
      return {
        ...post,
        access,
        readingTime: body ? readingTime(html, !!post.featureImage) : undefined,
        ...readerBody({
          html: access ? html : html.slice(0, Math.max(0, html.indexOf("<!--members-only-->"))),
          cardAudience: "anonymous",
        }),
      };
    });
    return {
      posts: withTiers(withAuthors(withTags(visible, relations), authors), tiers),
      total: summary.total,
    };
  }

  return {
    async create(input: Draft, publishBy?: string) {
      const now = new Date().toISOString();
      const status = input.status ?? (publishBy ? "published" : "draft");
      const authorIds = input.authorIds ?? [input.authorId];
      const insert = db
        .insert(posts)
        .values({
          id: input.id,
          uuid: crypto.randomUUID(),
          type,
          title: input.title,
          featured: input.featured,
          ...sharingFields(input),
          custom_excerpt: input.custom_excerpt,
          email_subject: input.email_subject,
          featureImage: input.featureImage,
          featureImageAlt: input.featureImageAlt,
          showTitleAndFeatureImage: input.showTitleAndFeatureImage,
          slug: input.slug,
          authorId: authorIds[0],
          lexical: storeLexical(input.lexical, input.html),
          html: input.html,
          visibility: input.visibility ?? "public",
          status,
          publishedAt: input.publishedAt ?? (status === "published" ? now : null),
          publishedBy: status === "published" ? publishBy : null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      const inputs = input.tags;
      const assign = insertAuthors(db, input.id, authorIds, sql`1`);
      return retrySlug(async () => {
        const tags = inputs?.length ? await replaceTags(db, input.id, inputs, sql`1`) : [];
        const selection = input.tiers?.length
          ? [insertTiers(db, input.id, input.tiers, sql`1`)]
          : [];
        const finish = [
          authorRows(db, input.id),
          tagRows(db, input.id),
          tierRows(db, input.id),
        ] as const;
        const attribution =
          type === "post" ? revisionAuthor(db, input.id, input.revisionAuthorId, now) : [];
        const results = await db
          .batch([insert, ...attribution, assign, ...tags, ...selection, ...finish] as const)
          .catch(tierWriteError);
        const [authors, rows, tiers] = results.slice(-finish.length) as BatchResponse<
          [...typeof finish]
        >;
        return withTiers(withAuthors(withTags(results[0], rows), authors), tiers)[0];
      });
    },

    findById(id: string) {
      return findPrivate(eq(posts.id, id));
    },

    findByUuid(uuid: string) {
      return findPrivate(eq(posts.uuid, uuid));
    },

    findBySlug(slug: string) {
      return findPrivate(eq(posts.slug, slug));
    },

    // All post and page statuses share the unique slug index. Walk only the
    // occupied prefix (base, base-2, base-3, ...) in a single D1 statement.
    // The unique constraint still guards against a concurrent writer.
    async availableSlug(base: string, reusableId: string | null = null) {
      const taken = await binding
        .prepare(`WITH RECURSIVE reusable AS (SELECT slug FROM posts WHERE id = ?2),
        occupied(n) AS (
          SELECT 1 FROM posts WHERE slug = ?1 AND slug IS NOT (SELECT slug FROM reusable)
          UNION ALL
          SELECT n + 1 FROM occupied JOIN posts ON posts.slug = ?1 || '-' || (n + 1)
          WHERE posts.slug IS NOT (SELECT slug FROM reusable)
        ) SELECT count(*) AS taken FROM occupied`)
        .bind(base, reusableId)
        .first<number>("taken");
      if (taken === null) throw new Error("Missing slug count");
      return taken === 0 ? base : base + "-" + (taken + 1);
    },

    async listAdmin(
      page: number,
      limit: number,
      {
        status,
        authorId,
        formats = ["lexical"],
        slug,
        query,
        ...filters
      }: TagFilter &
        AuthorFilter & {
          status?: Post["status"];
          authorId?: string;
          formats?: string[];
          slug?: string;
          query?: ListingQuery;
        } = {},
    ) {
      const listing = query && (await listingQuery(db, query, "admin"));
      const filter = and(
        scope,
        listing?.condition,
        tagFilter(filters),
        status ? eq(posts.status, status) : undefined,
        await authorFilter(db, filters, authorId),
        slug === undefined ? undefined : eq(posts.slug, slug),
      );
      // Post.orderDefaultRaw ignores any date retained by a withdrawn draft.
      const order = listing?.order ?? [
        asc(sql`case ${posts.status} when 'scheduled' then 1 when 'draft' then 2 else 3 end`),
        desc(sql`case when ${posts.status} != 'draft' then ${posts.publishedAt} end`),
        desc(posts.updatedAt),
        desc(posts.id),
      ];
      const offset = (page - 1) * limit;
      const ids = relatedIds(filter, order, limit, offset);
      const [rows, [summary], relations, authors, tiers] = await db.batch([
        db
          .select({
            ...publicFields,
            email_subject: posts.email_subject,
            uuid: posts.uuid,
            status: posts.status,
            ...(formats.includes("lexical") ? { lexical: posts.lexical } : {}),
            ...(formats.includes("html") || formats.includes("plaintext")
              ? { html: posts.html }
              : {}),
          })
          .from(posts)
          .where(filter)
          .orderBy(...order)
          .limit(limit)
          .offset(offset),
        db.select({ total: count() }).from(posts).where(filter),
        tagRows(db, ids),
        authorRows(db, ids),
        tierRows(db, ids),
      ]);
      return {
        rows: withTiers(withAuthors(withTags(rows, relations), authors), tiers),
        total: summary.total,
      };
    },

    // Never delete a newly published or reassigned post after checking an
    // older draft. The same version guard protects edits below.
    async remove(id: string, expectedUpdatedAt: string) {
      return db
        .delete(posts)
        .where(and(scope, eq(posts.id, id), eq(posts.updatedAt, expectedUpdatedAt)))
        .returning({ id: posts.id })
        .get();
    },

    async edit(id: string, expectedUpdatedAt: string, patch: PostEdit) {
      const publishing = patch.status === "published";
      const sending = patch.newsletter !== undefined;
      if (sending && type === "page") {
        throw new Error("Pages cannot be sent by newsletter");
      }
      if (sending && !publishing && patch.status !== "scheduled") {
        throw new Error("Newsletter publication requires scheduled or published status");
      }
      // Even saves within one clock tick must invalidate the previous timestamp.
      const proposed = new Date(
        Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1),
      ).toISOString();
      const updatedAt = type === "post" ? nextPostVersion(id, proposed) : proposed;
      const match = and(
        scope,
        eq(posts.id, id),
        eq(posts.updatedAt, expectedUpdatedAt),
        patch.newsletter?.fromSchedule
          ? and(eq(posts.status, "scheduled"), scheduledList(id, patch.newsletter.id))
          : sending
            ? eq(posts.status, "draft")
            : undefined,
        // An old unverified pending intent has no recoverable audience.
        // An explicit send must fail before a publication or relation change.
        sending
          ? sql`not exists (select 1 from post_emails where post_id = ${id} and id is null)`
          : undefined,
        patch.status === "scheduled" ? inArray(posts.status, ["draft", "scheduled"]) : undefined,
      );
      const authorIds =
        patch.authorIds ?? (patch.authorId !== undefined ? [patch.authorId] : undefined);
      const update = db
        .update(posts)
        .set({
          title: patch.title,
          featured: patch.featured,
          ...sharingFields(patch),
          custom_excerpt: patch.custom_excerpt,
          email_subject: patch.email_subject,
          featureImage: patch.featureImage,
          featureImageAlt: patch.featureImageAlt,
          showTitleAndFeatureImage: patch.showTitleAndFeatureImage,
          authorId: authorIds?.[0],
          slug: patch.slug,
          visibility: patch.visibility,
          status: patch.status,
          lexical:
            patch.lexical === undefined ? undefined : storeLexical(patch.lexical, patch.html),
          html: patch.html,
          updatedAt,
          ...publicationFields(patch, updatedAt),
        })
        .where(match)
        .returning();

      // Read the replacement relations before the post timestamp advances.
      // Only revision attribution may intervene between the guarded UPDATE
      // and the newsletter's changes() check.
      const attribution = type === "post" ? revisionAuthor(db, id, patch.revisionAuthorId) : [];
      const queue = patch.newsletter && publishing ? queueNewsletter(db, id, patch.newsletter) : [];
      const guard = exists(db.select({ id: posts.id }).from(posts).where(match));
      const schedule =
        patch.newsletter && !publishing
          ? ([scheduleNewsletter(db, id, patch.newsletter, guard)] as const)
          : ([] as const);
      const writers = authorIds ? replaceAuthors(db, id, authorIds, guard) : ([] as const);
      const selection = patch.visibility && patch.visibility !== "tiers" ? [] : patch.tiers;
      const targets = selection ? replaceTiers(db, id, selection, guard) : ([] as const);
      return retrySlug(async () => {
        const tags = patch.tags ? await replaceTags(db, id, patch.tags, guard) : ([] as const);
        const finish = [
          authorRows(db, id),
          tagRows(db, id),
          tierRows(db, id),
          update,
          ...attribution,
          ...queue,
        ] as const;
        const results = await db
          .batch([...tags, ...writers, ...targets, ...schedule, ...finish] as const)
          .catch(tierWriteError);
        // Skip the optional assignment results. Array.slice loses tuple types.
        const [authors, rows, tiers, saved] = results.slice(-finish.length) as BatchResponse<
          [...typeof finish]
        >;
        return withTiers(withAuthors(withTags(saved, rows), authors), tiers).at(0) ?? null;
      });
    },

    findPublicBySlug(slug: string, reader?: Reader) {
      return findPublic(eq(posts.slug, slug), reader);
    },

    findPublicById(id: string, reader?: Reader) {
      return findPublic(eq(posts.id, id), reader);
    },

    async findContentPage(identifier: { id: string } | { slug: string }) {
      const condition =
        "id" in identifier ? eq(posts.id, identifier.id) : eq(posts.slug, identifier.slug);
      return (await contentPageRows(condition)).posts.at(0) ?? null;
    },

    async listContentPages({
      page,
      limit,
      query,
    }: {
      page: number;
      limit: number;
      query: ListingQuery & { body?: boolean };
    }) {
      const offset = pageOffset(page, limit);
      const { condition, order } = await listingQuery(db, query, "pages");
      return contentPageRows(condition, order, limit, offset, query.body);
    },

    async findContentById(id: string, body = true) {
      return (await contentRows(eq(posts.id, id), [], 1, 0, body)).posts.at(0) ?? null;
    },

    async findContentBySlug(slug: string, body = true) {
      return (await contentRows(eq(posts.slug, slug), [], 1, 0, body)).posts.at(0) ?? null;
    },

    async listContent(options: ContentBrowse) {
      const { condition, order, limit, offset } = await contentQuery(db, options);
      return contentRows(condition, order, limit, offset, options.body);
    },

    async searchIndex(plaintext: (html: string) => string) {
      if (type !== "post") throw new TypeError("Search requires a post repository");
      // Ghost's index requests excerpt without HTML. Gating therefore clears
      // even custom excerpts and paywall previews on restricted posts.
      const prefix = 1024;
      const rows = await db
        .select({
          id: posts.id,
          slug: posts.slug,
          title: posts.title,
          updatedAt: posts.updatedAt,
          visibility: posts.visibility,
          custom: sql<string | null>`case when ${posts.visibility} = 'public'
            then ${posts.custom_excerpt} end`,
          html: sql<string | null>`case when ${posts.visibility} = 'public'
            and coalesce(${posts.custom_excerpt}, '') = '' then substr(${posts.html}, 1, ${prefix}) end`,
          bytes: sql<number>`octet_length(${posts.html})`,
        })
        .from(posts)
        .where(and(scope, published("anonymous")))
        .orderBy(desc(posts.updatedAt), sql`rowid`)
        .limit(10_000);

      // Avoid loading up to 10,000 full documents. A partial closing tag
      // or entity at the cutoff can look like text to an HTML parser.
      const pending: number[] = [];
      const index = rows.map(({ custom, html, bytes: _bytes, ...post }, i) => {
        let excerpt = post.visibility === "public" ? custom : "";
        if (html) {
          const text = plaintext(filterWebCards(html));
          if (html.length >= prefix && (text.length < 500 || /(?:<\/?|&[#a-z0-9]*)$/i.test(html)))
            pending.push(i);
          else excerpt = text.slice(0, 500) || null;
        }
        return { ...post, excerpt };
      });
      // Group fallback reads by body size so thousands of image-led posts
      // can share a query without fetching many multi-megabyte bodies at once.
      // A changed or restricted row must never supply another revision's text.
      for (let start = 0; start < pending.length;) {
        let bytes = 0;
        const batch = new Map<string, (typeof index)[number]>();
        while (start < pending.length) {
          const i = pending[start];
          if (batch.size && bytes + rows[i].bytes > 2_000_000) break;
          bytes += rows[i].bytes;
          batch.set(index[i].id, index[i]);
          start++;
        }
        const revisions = Array.from(batch.values(), ({ id, updatedAt }) => [id, updatedAt]);
        const bodies = await db
          .select({ id: posts.id, html: posts.html })
          .from(posts)
          .where(
            and(
              scope,
              published(),
              sql`(${posts.id}, ${posts.updatedAt}) in
            (select value ->> 0, value ->> 1 from json_each(${JSON.stringify(revisions)}))`,
            ),
          );
        for (const { id, html } of bodies) {
          const post = batch.get(id);
          if (post) post.excerpt = plaintext(filterWebCards(html)).slice(0, 500) || null;
        }
      }
      return index;
    },

    async listPublic({
      page,
      limit,
      authorId,
      excludeId,
      featured,
      reader,
      slug,
      query,
      ...filters
    }: TagFilter &
      AuthorFilter & {
        page: number;
        limit: number;
        authorId?: string;
        excludeId?: string;
        featured?: boolean;
        reader?: Reader;
        slug?: string;
        query?: ListingQuery & { body?: boolean };
      }) {
      const offset = pageOffset(page, limit);
      const listing = query && (await listingQuery(db, query, type === "page" ? "pages" : "posts"));
      const filter = and(
        scope,
        published(reader),
        listing?.condition,
        featured === undefined ? undefined : eq(posts.featured, featured),
        excludeId === undefined ? undefined : ne(posts.id, excludeId),
        tagFilter(filters),
        await authorFilter(db, filters, authorId),
        slug === undefined ? undefined : eq(posts.slug, slug),
      );
      // Ghost stores whole seconds and the Content API breaks ties by ID.
      // Keep the full UTC timestamp for scheduling and version checks.
      const order =
        listing?.order ??
        (type === "page"
          ? [asc(posts.title), desc(posts.id)]
          : [desc(sql`substr(${posts.publishedAt}, 1, 19)`), desc(posts.id)]);
      const ids = relatedIds(filter, order, limit, offset);
      const [items, [summary], relations, authors, tiers] = await db.batch([
        db
          .select({
            ...readerFields(reader),
            ...(query?.body === false ? { html: sql<string>`''` } : {}),
          })
          .from(posts)
          .where(filter)
          .orderBy(...order)
          .limit(limit)
          .offset(offset),
        db.select({ total: count() }).from(posts).where(filter),
        tagRows(db, ids),
        authorRows(db, ids),
        tierRows(db, ids),
      ]);
      return {
        posts: withTiers(withAuthors(withTags(items.map(readerBody), relations), authors), tiers),
        total: summary.total,
      };
    },
  };
}
