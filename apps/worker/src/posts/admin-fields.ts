import { sharingFields, type Post, type Tier } from "@ghostflare/database";
import { postTiers } from "../auth/tiers";
import type { adminWriters } from "./authors";
import { postTags } from "./tags";

export const publishedTime = (date: string | null) => date?.replace(/\.\d{3}Z$/, ".000Z") ?? null;

export function adminPostFields(
  post: Omit<Post, "lexical" | "html" | "publishedBy"> & Partial<Post>,
  origin: string,
  writers: Awaited<ReturnType<typeof adminWriters>>,
  directory: Tier[],
) {
  const authors = post.authors.map((author) => writers.get(author.id) ?? author);
  return {
    id: post.id,
    authors,
    primary_author: authors[0] ?? null,
    ...postTags(post, origin, true),
    uuid: post.uuid,
    title: post.title,
    slug: post.slug,
    status: post.status,
    visibility: post.visibility,
    tiers: postTiers(post, directory),
    featured: post.featured,
    ...sharingFields(post),
    custom_excerpt: post.custom_excerpt,
    feature_image: post.featureImage,
    feature_image_alt: post.featureImageAlt,
    created_at: post.createdAt,
    updated_at: post.updatedAt,
    published_at: publishedTime(post.publishedAt),
    url: origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/"),
  };
}
