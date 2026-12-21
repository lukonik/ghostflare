import { listPostRevisions, listTiers, readingTime, type Post } from "@ghostflare/database";
import { staffByIds } from "@ghostflare/database/staff";
import { profile } from "../auth/owner";
import type { StaffEnv } from "../auth/staff";
import { adminPostFields } from "../posts/admin-fields";
import { adminWriters } from "../posts/authors";
import { postNewsletters } from "../posts/newsletter";
import { contentText } from "../posts/plaintext";

async function revisions(env: StaffEnv, post: Post, origin: string) {
  const history = await listPostRevisions(env.DB, post.id, post.updatedAt);
  const ids = history.flatMap(({ author_id }) => (author_id ? [author_id] : []));
  const authors = await staffByIds(env.DB, [...new Set(ids)]);
  return history.map(({ author_id, ...row }) => {
    // Already persisted revisions have their author loaded. The one
    // appended by this save has no nested relation in the event model.
    if (row.created_at_ts === Date.parse(post.updatedAt)) return row;
    const person = author_id && authors.get(author_id);
    if (!person) return { ...row, author: null };
    const { url: _url, ...author } = profile(person, origin);
    return { ...row, author };
  });
}

// Ghost's webhook serializer runs the Admin read mapper with HTML and
// plaintext. A webhook always sees the editorial body, including on withdrawal.
export async function postPayload(
  env: StaffEnv,
  origin: string,
  before: Post | null,
  after: Post | null,
  tiersSupplied: boolean,
) {
  const post = (after ?? before)!;
  const rows = before && after ? [before, after] : [post];
  const [writers, tiers, newsletters, post_revisions] = await Promise.all([
    adminWriters(env, origin, rows, !!before),
    listTiers(env.DB, true),
    postNewsletters(env, [post.id]),
    after ? revisions(env, after, origin) : [],
  ]);
  const fields = (row: Post) => ({
    ...adminPostFields(row, origin, writers, tiers),
    comment_id: row.id,
    codeinjection_head: null,
    codeinjection_foot: null,
    custom_template: null,
    feature_image_caption: null,
    frontmatter: null,
    html: row.html || null,
    plaintext: contentText(row.html) || undefined,
  });

  if (!after) {
    // Destruction has no current model for computed URLs or plain text.
    const old = fields(post);
    return {
      current: {},
      previous: {
        id: old.id,
        uuid: old.uuid,
        comment_id: old.comment_id,
        title: old.title,
        slug: old.slug,
        status: old.status,
        visibility: old.visibility,
        created_at: old.created_at,
        updated_at: old.updated_at,
        published_at: old.published_at,
        canonical_url: old.canonical_url,
        featured: old.featured,
        feature_image: old.feature_image,
        custom_excerpt: old.custom_excerpt,
        custom_template: old.custom_template,
        codeinjection_head: old.codeinjection_head,
        codeinjection_foot: old.codeinjection_foot,
        html: old.html,
        reading_time: readingTime(post.html, !!post.featureImage),
        authors: old.authors,
        tags: old.tags.length ? old.tags : undefined,
        tiers: post.status === "published" || post.tiers.length ? old.tiers : undefined,
      },
    };
  }
  const { count, email_segment } = newsletters(post.id);
  const saved = fields(after);
  const current = {
    ...saved,
    post_revisions,
    count: before ? { ...count, positive_feedback: 0, negative_feedback: 0 } : undefined,
    email_segment,
    email_only: false,
    email_subject: after.email_subject,
    excerpt: after.custom_excerpt ?? saved.plaintext?.slice(0, 500) ?? null,
    reading_time: readingTime(after.html, !!after.featureImage),
  };
  const previous: Record<string, unknown> = {};
  if (before) {
    const old = fields(before);
    // Pick changed model columns, excluding computed attributes like URL.
    for (const key of [
      "title",
      "slug",
      "status",
      "visibility",
      "featured",
      "published_at",
      "updated_at",
      "custom_excerpt",
      "feature_image",
      "canonical_url",
      "html",
    ] as const) {
      if (old[key] !== saved[key]) previous[key] = old[key];
    }
    // extra-attrs.forPost reads the current model even in previous mode.
    // On a body change the HTML is old, but plaintext is the new value.
    if (old.plaintext !== saved.plaintext) previous.plaintext = saved.plaintext;
    for (const key of ["tags", "authors", "tiers"] as const) {
      if (
        (key === "tiers" && tiersSupplied) ||
        old[key].length !== saved[key].length ||
        old[key].some((item, i) => saved[key][i]?.id !== item.id)
      )
        previous[key] = old[key];
    }
  }
  return { current, previous };
}
