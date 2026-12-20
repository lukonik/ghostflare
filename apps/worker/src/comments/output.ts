import type { Comment } from "@ghostflare/database/comments";
import { paragraphText } from "../source";
import { commentSnippet } from "./content";

export function commentMapper(url: URL, admin: boolean, flat: boolean) {
  const fields = url.searchParams
    .get("fields")
    ?.split(",")
    .map((field) => field.trim());
  const include = flat ? undefined : url.searchParams.get("include")?.split(",");
  const showPost = flat || include?.includes("post");
  function project(values: object) {
    return fields
      ? Object.fromEntries(Object.entries(values).filter(([key]) => fields.includes(key)))
      : values;
  }
  function format(row: Comment, nested = false): object {
    const requested = (key: string) =>
      !include || include.includes(nested ? "replies." + key : key);
    const { member, post, count, parent_id, in_reply_to_id, in_reply_to_html } = row;
    const removed = row.status === "deleted" || (!admin && row.status === "hidden");
    const snippet =
      !include && (in_reply_to_id || (flat && parent_id))
        ? in_reply_to_html
          ? commentSnippet(in_reply_to_html)
          : "[removed]"
        : null;
    const values = {
      id: row.id,
      parent_id,
      in_reply_to_id,
      in_reply_to_snippet: snippet,
      status: row.status,
      html: removed ? null : row.html,
      created_at: row.created_at,
      edited_at: row.edited_at,
      pinned: !removed && row.pinned,
    };
    const counts = {
      ...(!nested && requested("count.replies") && { replies: count.replies }),
      ...(requested("count.direct_replies") && { direct_replies: count.direct_replies }),
      ...(requested("count.likes") && { likes: count.likes }),
      ...(admin && requested("count.dislikes") && { dislikes: count.dislikes }),
      ...(admin && requested("count.reports") && { reports: count.reports }),
    };
    // The post UUID is a preview capability on this Worker. A discussion
    // stays readable on paid posts, but its metadata cannot unlock the post.
    return {
      ...project(values),
      member:
        member && requested("member")
          ? {
              id: member.id,
              uuid: member.uuid,
              name: member.name,
              avatar_image: member.avatar_image,
              expertise: member.expertise,
              ...(admin && {
                email: member.email,
                can_comment: member.can_comment,
                commenting: member.commenting,
              }),
            }
          : null,
      ...(showPost &&
        !nested && {
          post: {
            id: post.id,
            title: post.title,
            feature_image: post.feature_image,
            url: url.origin + "/" + encodeURIComponent(post.slug) + "/",
            ...(admin && {
              uuid: post.uuid,
              excerpt:
                post.excerpt || paragraphText(post.excerpt_html ?? "").slice(0, 500) || undefined,
            }),
          },
        }),
      ...(!flat && requested("liked") && { liked: row.liked }),
      ...(!flat && requested("disliked") && { disliked: row.disliked }),
      ...(row.parent &&
        !nested && {
          parent: { ...project({ ...row.parent, in_reply_to_snippet: null }), member: null },
        }),
      ...(Object.keys(counts).length && { count: counts }),
      ...(row.replies &&
        (requested("replies") || include?.some((key) => key.startsWith("replies."))) && {
          replies: row.replies.map((reply) => format(reply, true)),
        }),
    };
  }
  return (row: Comment) => format(row);
}
