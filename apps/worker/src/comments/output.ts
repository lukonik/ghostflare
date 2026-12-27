import type { Comment } from "@ghostflare/database/comments";
import { queryOption, selectedFields } from "../posts/listing";
import { paragraphText } from "../source";
import { commentSnippet } from "./content";

// On lists Ghost fetches all columns if none of the requested ones exist.
// A single read always selects ID and status. Only a row with post_id can
// load the post relation. The computed pinned column also narrows the query.
const commentColumns = new Set([
  "id",
  "post_id",
  "member_id",
  "parent_id",
  "in_reply_to_id",
  "status",
  "html",
  "created_at",
  "updated_at",
  "edited_at",
  "pinned_at",
  "pinned",
]);

// The Admin comment-replies read endpoint silently drops unsupported includes.
// If none survive, Ghost loads its default relations (including report totals).
const staffReadIncludes = new Set([
  "member",
  "replies",
  "replies.member",
  "replies.count.likes",
  "replies.count.dislikes",
  "replies.liked",
  "replies.disliked",
  "count.replies",
  "count.direct_replies",
  "count.likes",
  "count.dislikes",
  "liked",
  "disliked",
  "post",
  "parent",
  "in_reply_to",
]);

function includes(params: URLSearchParams, adminList: boolean, staffRead: boolean) {
  const value = queryOption(params, "include");
  if (!value) return;
  const names = Array.isArray(value) ? value.map(String) : value.trim().toLowerCase().split(",");
  if (staffRead) {
    const allowed = names.filter((name) => staffReadIncludes.has(name));
    return allowed.length ? allowed : undefined;
  }
  // Admin browse normalizes each value. Other routes validate names first.
  return adminList ? names.map((name) => name.trim().toLowerCase()) : names;
}

type CommentRequest = { flat: boolean; list: boolean; replyList: boolean; method: string };

function projection(
  params: URLSearchParams,
  admin: boolean,
  { flat, list, method }: CommentRequest,
) {
  const include =
    flat || (admin && method === "PUT")
      ? undefined
      : includes(params, admin && list, admin && !list && method === "GET");
  const columns = !flat && method === "GET" ? selectedFields(params) : undefined;
  // Ghost's count relations select comments.* before loading foreign keys.
  // Lists narrow the returned columns again. Single reads keep the full row.
  const withCounts =
    !include ||
    include.some(
      (name) =>
        ["count.replies", "count.direct_replies", "count.likes", "liked", "disliked"].includes(
          name,
        ) ||
        (admin && ["count.dislikes", "count.reports"].includes(name)),
    );
  const selected =
    columns && (list ? columns.some((name) => commentColumns.has(name)) : !withCounts)
      ? new Set(columns)
      : undefined;
  if (selected && !list) {
    selected.add("id");
    selected.add("status");
  }
  const loaded = (name: string) => !selected || selected.has(name);

  // Ghost's mapper applies a second mask for scalar fields. Repeated fields
  // keep the columns fetched above and the mapper's derived values.
  const raw = queryOption(params, "fields");
  let fields: Set<string> | undefined;
  if (typeof raw === "string" && raw) {
    fields = new Set(raw.split(",").map((field) => field.trim()));
  } else if (selected) {
    fields = new Set([...selected, "in_reply_to_id", "in_reply_to_snippet", "pinned"]);
    if (!admin && !loaded("status")) fields.add("html");
  }
  const canLoad = (key: string) => withCounts || loaded(key);
  return {
    fields,
    include,
    loaded,
    canLoad,
    showPost: flat || (include?.includes("post") && canLoad("post_id")),
    showUrl: !columns || columns.includes("url"),
    showPin: (list && loaded("pinned")) || (loaded("pinned_at") && (admin || loaded("status"))),
    showCounts: !list || !columns,
  };
}

export function commentMapper(url: URL, admin: boolean, options: CommentRequest) {
  const { flat } = options;
  const { loaded, canLoad, fields, include, showPost, showUrl, showPin, showCounts } = projection(
    url.searchParams,
    admin,
    options,
  );
  // Both reply lists omit the thread total unless explicitly requested.
  // Direct reads still include it by default.
  const defaultReplyList = options.replyList && !include;
  const explicitRead = admin && !options.list && options.method === "GET" && !!include;
  // Ghost's moderation edit loads the member as staff but uses the public
  // count relations. The follow-up Admin read includes both staff totals.
  const staffCounts = admin && options.method !== "PUT";
  function project(values: object) {
    return fields
      ? Object.fromEntries(Object.entries(values).filter(([key]) => fields.has(key)))
      : values;
  }
  function format(row: Comment, nested = false): object {
    const requested = (key: string) =>
      !include || include.includes(nested ? "replies." + key : key);
    const { member, post, count, parent_id, in_reply_to_id, in_reply_to_html } = row;
    const removed = row.status === "deleted" || (!admin && row.status === "hidden");
    const snippet =
      (in_reply_to_id && (!include || (explicitRead && requested("in_reply_to")))) ||
      (!in_reply_to_id && parent_id && (flat || (explicitRead && row.parent)))
        ? in_reply_to_html
          ? commentSnippet(in_reply_to_html)
          : "[removed]"
        : null;
    const values = {
      id: row.id,
      parent_id,
      in_reply_to_id: loaded("in_reply_to_id") ? in_reply_to_id : null,
      in_reply_to_snippet: snippet,
      status: row.status,
      html: removed || (!admin && !nested && !loaded("status")) ? null : row.html,
      created_at: row.created_at,
      edited_at: row.edited_at,
      pinned: !removed && row.pinned && showPin,
    };
    const counts = {
      ...(!nested && !defaultReplyList && requested("count.replies") && { replies: count.replies }),
      ...(requested("count.direct_replies") && { direct_replies: count.direct_replies }),
      ...(requested("count.likes") && { likes: count.likes }),
      ...(staffCounts && requested("count.dislikes") && { dislikes: count.dislikes }),
      ...(staffCounts && requested("count.reports") && { reports: count.reports }),
    };
    const reactions = !flat && (nested || showCounts);
    return {
      ...project(values),
      member:
        member && requested("member") && (nested || canLoad("member_id"))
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
            uuid: post.uuid,
            title: post.title,
            feature_image: post.feature_image,
            ...(showUrl && {
              url:
                url.origin +
                (admin && post.status !== "published"
                  ? "/p/" + post.uuid + "/"
                  : "/" + encodeURIComponent(post.slug) + "/"),
            }),
            ...(admin && {
              excerpt:
                post.excerpt || paragraphText(post.excerpt_html ?? "").slice(0, 500) || undefined,
            }),
          },
        }),
      ...(reactions && requested("liked") && { liked: row.liked }),
      ...(reactions && requested("disliked") && { disliked: row.disliked }),
      ...(row.parent &&
        !nested && {
          parent: { ...project({ ...row.parent, in_reply_to_snippet: null }), member: null },
        }),
      ...((nested || showCounts) &&
        (Object.keys(counts).length || requested("liked") || requested("disliked")) && {
          count: counts,
        }),
      ...(row.replies &&
        (requested("replies") || include?.some((key) => key.startsWith("replies."))) && {
          replies: row.replies.map((reply) => format(reply, true)),
        }),
    };
  }
  return {
    format: (row: Comment) => format(row),
    includeParent: flat || (include?.includes("parent") && canLoad("parent_id")),
  };
}
