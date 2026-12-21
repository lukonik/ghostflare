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

export function serializeBody(state: SerializedBody, uploadedVideos?: ReadonlySet<string>) {
  // Koenig stages a new video's source and generated thumbnail separately.
  // A newly uploaded video without a thumbnail still shows the retry card.
  const children = state.root.children.filter((node) => {
    if (!uploadCards.has(node.type)) return true;
    if (!node.src) return false;
    return (
      node.type !== "video" ||
      !uploadedVideos?.has(node.src) ||
      Boolean(node.thumbnailSrc || node.customThumbnailSrc)
    );
  });
  // The source upload can finish while a new video still awaits its thumbnail.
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

export async function writePost(
  type: EditorialType,
  canvas: Partial<Canvas>,
  previous?: Post,
  status = previous?.status ?? "draft",
  publishedAt?: string | null,
  send?: NewsletterSend,
): Promise<Post> {
  const { plural } = editorialResources[type];
  // The editor follows draft title changes until the slug is customized.
  // API callers who omit the slug expect the existing permalink to survive.
  const updateSlug =
    type === "post" &&
    previous &&
    !previous.published_at &&
    status === "draft" &&
    previous.slug === slugify(previous.title) &&
    canvas.title !== undefined &&
    canvas.title !== previous.title;
  const body = {
    [plural]: [
      {
        title: canvas.title === undefined ? undefined : canvas.title || "(Untitled)",
        slug: updateSlug ? slugify(canvas.title || "(Untitled)") : undefined,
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
  if (send) {
    query.set("newsletter", send.slug);
    query.set("email_segment", send.segment);
  }
  const data: Record<typeof plural, Post[]> = JSON.parse(
    await adminRequest(endpoint(type, previous?.id) + "?" + query, previous ? "PUT" : "POST", body),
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
