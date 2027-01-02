import type { SerializedBody } from "@tryghost/koenig-lexical";
import { slugify } from "../../posts/slug";
import { adminRequest, getAdmin } from "../api";
import { staffAccess, type StaffUser } from "../staff-access";
import type { SelectedTag } from "../tags/api";
import type { TierReference } from "../tiers/api";
import type { NewsletterSend } from "./newsletter";

export type EditorialType = "post" | "page";
export type PostVisibility = "public" | "members" | "paid" | "tiers";

export const visibilityOptions = {
  public: "Public",
  members: "Members only",
  paid: "Paid-members only",
  tiers: "Specific tier(s)",
} satisfies Record<PostVisibility, string>;

const uploadCards = new Set(["image", "file", "audio", "video"]);

export function serializeBody(state: SerializedBody) {
  // Koenig saves the video source before uploading the poster. A failed
  // poster leaves a retry picker in the editor and a playable video in HTML.
  const children = state.root.children.filter((node) => !uploadCards.has(node.type) || node.src);
  const sources = new Set(
    state.root.children
      .flatMap(({ src, thumbnailSrc, customThumbnailSrc }) => [
        src,
        thumbnailSrc,
        customThumbnailSrc,
      ])
      .filter((src): src is string => !!src),
  );
  return {
    lexical: JSON.stringify({ ...state, root: { ...state.root, children } }),
    sources,
  };
}

export interface PostAuthor {
  id: string;
  name: string;
  email?: string;
}

export const editorialResources = {
  post: { plural: "posts", title: "Posts", singular: "Post" },
  page: { plural: "pages", title: "Pages", singular: "Page" },
} as const;

export interface Canvas {
  title: string;
  feature_image?: string | null;
  feature_image_alt?: string | null;
  email_subject?: string | null;
  lexical: string | null;
  visibility: PostVisibility;
  tiers?: readonly TierReference[];
  tags?: readonly SelectedTag[];
  authors?: readonly PostAuthor[];
  show_title_and_feature_image?: boolean;
}

export interface Post extends Canvas {
  id: string;
  uuid: string;
  slug?: string;
  html?: string;
  updated_at: string;
  published_at?: string | null;
  status: "draft" | "scheduled" | "published";
  url: string;
  primary_author?: PostAuthor;
  excerpt?: string | null;
  email_segment?: string | null;
  newsletter?: { name: string } | null;
  email?: {
    id: string;
    subject: string;
    status: "pending" | "submitting" | "submitted" | "failed";
    newsletter_id?: string;
    email_count?: number;
    opened_count?: number;
    track_opens?: boolean;
    track_clicks?: boolean;
    submitted_at?: string | null;
  } | null;
  count?: { clicks?: number };
}

const endpoint = (type: EditorialType, id?: string) =>
  editorialResources[type].plural + "/" + (id ? encodeURIComponent(id) + "/" : "");

export const editorUrl = (type: EditorialType, id?: string) =>
  `#/editor/${type}/` + (id ? encodeURIComponent(id) + "/" : "");

function editorQuery(type: EditorialType) {
  return new URLSearchParams({
    formats: type === "post" ? "lexical,html" : "lexical",
    include: type === "post" ? "authors,tags,email" : "authors,tags",
  });
}

export async function loadPost(type: EditorialType, id: string) {
  const resource = editorialResources[type];
  const data = await getAdmin<Record<typeof resource.plural, Post[]>>(
    endpoint(type, id) + "?" + editorQuery(type),
  );
  const post = data[resource.plural]?.[0];
  if (!post) throw new Error(`${resource.singular} not found.`);
  return post;
}

export async function draftSlug(
  initial: Post | undefined,
  previous: Post | undefined,
  title: string | undefined,
  retry: boolean,
) {
  if (
    !previous ||
    previous.published_at ||
    previous.status !== "draft" ||
    title === undefined ||
    (title === previous.title && !retry)
  )
    return;
  // Infer ownership on load. A collision or failed lookup during this
  // editing session does not turn an automatic address into a custom one.
  const custom =
    initial?.slug &&
    initial.title !== "(Untitled)" &&
    !initial.title.endsWith("(Copy)") &&
    initial.slug !== slugify(initial.title);
  const current = previous.slug;
  if (custom || !title || title === "(Untitled)") return { slug: current, retry: false };
  try {
    const name = encodeURIComponent(slugify(title));
    const result = await getAdmin<{ slugs: { slug: string }[] }>(
      `slugs/post/${name}/${encodeURIComponent(previous.id)}/`,
    );
    const suggestion = result.slugs[0]?.slug;
    if (typeof suggestion === "string" && suggestion.trim())
      return { slug: suggestion, retry: false };
  } catch {
    // A failed suggestion must not discard the title edit or change its URL.
  }
  return { slug: current, retry: true };
}

export async function writePost(
  type: EditorialType,
  canvas: Partial<Canvas> & { slug?: string; saveRevision?: boolean; expectedWriter?: string },
  previous?: Post,
  status = previous?.status ?? "draft",
  publishedAt?: string | null,
  send?: NewsletterSend,
): Promise<Post> {
  const { plural } = editorialResources[type];
  // A draft subject save carries the saved title for collision reporting.
  // Add it after slug selection so it cannot trigger a new suggestion.
  const savedTitle =
    previous?.status === "draft" && canvas.email_subject !== undefined ? previous.title : undefined;
  const body = {
    [plural]: [
      {
        title: canvas.title === undefined ? savedTitle : canvas.title || "(Untitled)",
        feature_image: canvas.feature_image,
        feature_image_alt: canvas.feature_image_alt,
        email_subject: type === "post" ? canvas.email_subject : undefined,
        slug: canvas.slug,
        lexical: canvas.lexical,
        visibility: canvas.visibility,
        tiers: canvas.tiers?.map(({ id }) => ({ id })),
        tags: canvas.tags?.map((tag) => (tag.id ? { id: tag.id } : { name: tag.name })),
        show_title_and_feature_image:
          type === "page" ? canvas.show_title_and_feature_image : undefined,
        status,
        published_at: publishedAt,
        updated_at: previous?.updated_at,
        authors: canvas.authors?.map(({ id }) => ({ id })),
      },
    ],
  };
  const query = editorQuery(type);
  if (canvas.saveRevision) query.set("save_revision", "true");
  if (send) {
    query.set("newsletter", send.slug);
    query.set("email_segment", send.segment);
  }
  const data: Record<typeof plural, Post[]> = JSON.parse(
    await adminRequest(
      endpoint(type, previous?.id) + "?" + query,
      previous ? "PUT" : "POST",
      body,
      undefined,
      canvas.expectedWriter,
    ),
  );
  const post = data[plural]?.[0];
  if (!post || post.status !== status) throw new Error(`The ${type} could not be saved.`);
  return post;
}

export function usesManualUpdates(post?: Post) {
  return post?.status === "published" || post?.status === "scheduled";
}

export function canEditPost(staff: StaffUser, post?: Post) {
  if (!post) return true;
  const access = staffAccess(staff);
  if (!access.ownPostsOnly) return true;
  const authored =
    post.authors?.some((author) => author.id === staff.id) ?? post.primary_author?.id === staff.id;
  return authored && (!access.contributor || post.status === "draft");
}
