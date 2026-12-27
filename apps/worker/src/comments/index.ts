import { z } from "zod";
import {
  CommentError,
  createCommentRepository,
  type Comment,
  type CommentList,
} from "@ghostflare/database/comments";
import { privateSiteSettings } from "@ghostflare/database/staff";
import { hasSiteAccess } from "../private-site";
import { getMemberByUuid } from "@ghostflare/database/members";
import { failure, forbidden, originError, readBody, respond, staffPage } from "../auth/http";
import type { AdminIdentity } from "../auth/roles";
import type { StaffContext } from "../auth/staff";
import { readMemberSession, type Members } from "../members/session";
import { commentHtml } from "./content";
import { commentMapper } from "./output";

const idField = z.string().min(1).max(64);
const payload = z.object({
  comments: z
    .array(
      z.object({
        html: z.string().optional(),
        post_id: idField.nullish(),
        parent_id: idField.nullish(),
        in_reply_to_id: idField.nullish(),
        member_id: idField.nullish(),
        created_at: z.unknown().optional(),
        status: z.enum(["published", "hidden", "deleted"]).optional(),
        pinned: z.unknown().optional(),
      }),
    )
    .min(1),
});

function invalid(context: string) {
  return failure(400, "BadRequestError", "Request not understood error, cannot save comment.", {
    context,
  });
}

function suspended(reason?: string | null) {
  return failure(403, "NoPermissionError", "Your commenting ability has been disabled.", {
    context: reason ?? undefined,
  });
}

function commentFailure(error: CommentError, action: string, deleting: boolean) {
  switch (error.code) {
    case "suspended":
      return suspended(error.reason);
    case "disabled":
      return failure(405, "MethodNotAllowedError", "Comments are not enabled for this site.");
    case "notFound":
      return failure(404, "NotFoundError", "Comment could not be found");
    case "forbidden":
      return action === "add"
        ? failure(403, "NoPermissionError", "Permission error, cannot save comment.", {
            context: "You do not have permission to comment on this post.",
          })
        : failure(403, "NoPermissionError", "You do not have permission to perform this action.");
    case "notOwner":
      return failure(403, "NoPermissionError", "Permission error, cannot edit comment.", {
        context: deleting ? "Unable to find member" : "You do not have permission to edit comments",
      });
    case "replyToReply":
      return invalid("Can not reply to a reply");
    case "pinReply":
      return failure(400, "BadRequestError", "Replies cannot be pinned");
    case "pinDeleted":
      return failure(400, "BadRequestError", "Deleted comments cannot be pinned");
    case "alreadyVoted":
      return failure(400, "BadRequestError", "This comment was " + action + "d already");
    case "missingVote":
      return failure(404, "NotFoundError", "Unable to find " + action);
  }
}

function listOptions(url: URL, options: CommentList) {
  const order = url.searchParams.get("order")?.toLowerCase();
  if (order?.startsWith("created_at asc") || order === "id asc") options.order = "oldest";
  if (order?.startsWith("created_at desc")) options.order = "newest";
  if (/^count(?:__|\.)net_score desc/.test(order ?? "")) options.order = "best";
  if (/^count(?:__|\.)likes desc/.test(order ?? "")) options.order = "likes";
  if (options.staffId && options.parentId) options.order = "oldest";
  const filter = url.searchParams.get("filter");
  if (!filter) return options;
  // These are complete Admin browse expressions, never public or partial filters.
  if (options.browseAll && url.searchParams.getAll("filter").length === 1) {
    const selected = /^id:'([a-f0-9]{24})'$/.exec(filter);
    if (selected) return { ...options, commentId: selected[1] };
    const range = /^created_at:>='([^']+)'\+created_at:<'([^']+)'$/.exec(filter);
    if (range) {
      const iso = z.iso.datetime({ precision: 3 });
      if (iso.safeParse(range[1]).success && iso.safeParse(range[2]).success)
        return { ...options, createdRange: { from: range[1], until: range[2] } };
    }
    const thread = /^\(parent_id:([a-f0-9]{24})\+in_reply_to_id:null\),in_reply_to_id:\1$/.exec(
      filter,
    );
    if (thread) return { ...options, directReplyTo: thread[1] };
  }
  for (const condition of filter.split("+")) {
    const match = /^(post_id|member_id|status):'?([\w-]+)'?$/.exec(condition);
    if (match?.[1] === "post_id" && (!options.postId || options.postId === match[2]))
      options.postId = match[2];
    else if (match?.[1] === "member_id") options.authorId = match[2];
    else if (
      match?.[1] === "status" &&
      (match[2] === "published" || match[2] === "hidden" || match[2] === "deleted")
    )
      options.status = match[2];
    else if (options.browseAll && condition === "count.reports:>0") options.reported = true;
    else if (
      condition.startsWith("created_at:<=") &&
      Number.isFinite(Date.parse(condition.slice(13)))
    )
      options.createdBefore = new Date(condition.slice(13)).toISOString();
    else return failure(400, "BadRequestError", "Invalid comment filter.");
  }
  return options;
}

function invalidate(response: Response, row: Comment) {
  const base = "/api/members/comments/";
  const paths = [base + "post/" + row.post_id + "/"];
  if (row.parent_id) paths.push(base + row.parent_id + "/replies/");
  paths.push(base + row.id + "/");
  response.headers.set("X-Cache-Invalidate", paths.join(", "));
  return response;
}

// Staff sessions reach only the Admin route. The public controller derives
// membership from the signed reader session, never a supplied member_id.
export async function adminComments(ctx: StaffContext, actor: AdminIdentity) {
  const { request } = ctx;
  if (!["Owner", "Administrator", "Super Editor", "Admin Integration"].includes(actor.role)) {
    if (request.method === "GET")
      return failure(403, "NoPermissionError", "You do not have permission to browse comments");
    return forbidden(request.method === "POST" ? "add" : "edit", "comments");
  }
  const uuid = new URL(request.url).searchParams.get("impersonate_member_uuid");
  const member = uuid && request.method === "GET" ? await getMemberByUuid(ctx.env.DB, uuid) : null;
  if (uuid && request.method === "GET" && !member)
    return failure(404, "NotFoundError", "Unable to find member");
  return comments(ctx, member?.id, actor.id);
}

export async function memberComments(ctx: Members): Promise<Response> {
  const { request, origin } = ctx;
  // Express serves HEAD through the GET handlers, including cache policy
  // and site access checks. Never dispatch a header-only read as a write.
  if (request.method === "HEAD") {
    const response = await memberComments({
      ...ctx,
      request: new Request(request, { method: "GET" }),
    });
    return new Response(null, response);
  }
  if (request.method === "GET") {
    const site = await privateSiteSettings(ctx.env.DB);
    if (site.is_private && !hasSiteAccess(request, ctx.env, site.password))
      return failure(403, "NoPermissionError", "Comment browsing is not available");
    if (/^\/members\/api\/comments\/counts\/?$/.test(new URL(request.url).pathname)) {
      const response = await comments(ctx);
      if (!site.is_private && response.ok)
        response.headers.set("Cache-Control", "public, max-age=0");
      return response;
    }
  } else {
    const error = originError(request, origin);
    if (error) return error;
  }
  const uuid = (await readMemberSession(ctx))?.user.id;
  const expected = request.headers.get("X-Ghostflare-Member");
  if (expected !== null && expected !== uuid)
    return failure(409, "ConflictError", "The signed-in member has changed.");
  const member = uuid ? await getMemberByUuid(ctx.env.DB, uuid) : null;
  // Reporting another comment remains available during a suspension.
  if (
    member &&
    !member.can_comment &&
    request.method !== "GET" &&
    !(request.method === "POST" && /\/report\/?$/.test(new URL(request.url).pathname))
  )
    return suspended(member.commenting.disabled_reason);
  return comments(ctx, member?.id);
}

async function comments(
  { request, env, origin }: Members | StaffContext,
  memberId?: string,
  staffId?: AdminIdentity["id"],
): Promise<Response> {
  const url = new URL(request.url);
  const admin = staffId !== undefined;
  const prefix = admin ? "/ghost/api/admin/comments" : "/members/api/comments";
  const path = url.pathname.slice(prefix.length).replace(/\/$/, "");
  const { method } = request;
  const repo = createCommentRepository(env.DB);
  if (path === "/counts" && !admin && method === "GET") {
    const ids = url.searchParams.get("ids");
    return respond(200, await repo.counts(ids ? ids.split(",") : undefined));
  }
  const route =
    /^(?:\/post\/([\w-]+)|\/([\w-]+)(?:\/(replies|like|dislike|report|reports))?)?$/.exec(path);
  if (!route) return new Response(null, { status: 404 });
  const [, postId, id, subresource] = route;
  const flat = admin && method === "GET" && !path;
  const { format, includeParent } = commentMapper(url, admin, {
    flat,
    list: method === "GET" && (!id || subresource === "replies"),
    replyList: subresource === "replies",
    method,
  });
  const action = subresource ?? (method === "POST" ? "add" : "edit");
  let deleting = false;
  try {
    // The plural read is exclusive to the Admin API, unlike member submission.
    if (subresource === "reports") {
      if (staffId === undefined || method !== "GET") return new Response(null, { status: 404 });
      const page = staffPage(url);
      if (!Number.isSafeInteger(page.offset)) return invalid("Invalid page.");
      const { rows, total } = await repo.reports(staffId, id, page);
      return respond(200, { comment_reports: rows, meta: page.meta(total) });
    }
    if (method === "GET" && (!subresource || subresource === "replies")) {
      if (id && !subresource)
        return respond(200, {
          comments: [format(await repo.get(id, memberId, staffId, includeParent))],
        });
      const page = staffPage(url);
      if (!Number.isSafeInteger(page.offset)) return invalid("Invalid page.");
      const options = listOptions(url, {
        page: page.page,
        limit: page.limit,
        postId,
        parentId: id,
        memberId,
        staffId,
        browseAll: flat,
        includeParent,
        includeNested: url.searchParams.get("include_nested") !== "false",
      });
      if (options instanceof Response) return options;
      const { rows, total } = await repo.list(options);
      return respond(200, { comments: rows.map(format), meta: page.meta(total) });
    }
    if (method === "DELETE" && !admin && id && !subresource)
      return failure(405, "MethodNotAllowedError", "You cannot destroy comments.");
    if (!admin && !memberId)
      return action === "add" || action === "edit"
        ? failure(
            401,
            "UnauthorizedError",
            "Authorisation error, cannot " + (action === "add" ? "save" : "edit") + " comment.",
            { context: "Unable to find member" },
          )
        : failure(401, "UnauthorizedError", "Unable to find member");
    if (!admin && memberId && id && subresource) {
      if (method === "POST" && subresource === "report") {
        await repo.report(memberId, id);
        return respond(204, null);
      }
      if (
        (method === "POST" || method === "DELETE") &&
        (subresource === "like" || subresource === "dislike")
      ) {
        await repo.vote(memberId, id, subresource === "like" ? 1 : -1, method === "DELETE");
        return respond(204, null);
      }
    }
    if (subresource || postId || (id ? method !== "PUT" : method !== "POST"))
      return new Response(null, { status: 405 });
    const body = await readBody(request, 1024 * 1024);
    if (body instanceof Response) return body;
    const parsed = payload.safeParse(body);
    if (!parsed.success) return invalid("Invalid comments payload.");
    const [data] = parsed.data.comments;
    let row: Comment;
    if (id && staffId) {
      const { status, pinned } = data;
      if (pinned !== undefined && typeof pinned !== "boolean")
        return failure(400, "BadRequestError", "Pinned must be a boolean value");
      row = await repo.moderate(staffId, id, { status, pinned });
    } else if (id && memberId && data.status === "deleted") {
      deleting = true;
      row = await repo.remove(memberId, id);
    } else {
      const author = admin ? data.member_id : memberId;
      if (!author) return failure(422, "ValidationError", "A member is required.");
      const html = commentHtml(data.html ?? "");
      if (!html && (!id || data.html))
        return failure(422, "ValidationError", "The body of a comment cannot be empty");
      if (new TextEncoder().encode(html).byteLength > 1_999_000)
        return failure(413, "RequestEntityTooLargeError", "The comment is too large.");
      if (id) row = await repo.edit(author, id, html);
      else {
        if (!data.post_id && !data.parent_id)
          return failure(
            422,
            "ValidationError",
            "Either post_id (for top-level comments) or parent_id (for replies) must be provided",
          );
        const timestamp =
          admin && typeof data.created_at === "string" ? Date.parse(data.created_at) : NaN;
        row = await repo.add(author, {
          postId: data.post_id ?? undefined,
          parentId: data.parent_id ?? undefined,
          inReplyToId: data.in_reply_to_id ?? undefined,
          html,
          staffId,
          createdAt: timestamp <= Date.now() ? new Date(timestamp).toISOString() : undefined,
        });
      }
    }
    const response = respond(id ? 200 : 201, { comments: [format(row)] });
    if (!id) response.headers.set("Location", origin + prefix + "/" + row.id + "/");
    return invalidate(response, row);
  } catch (error) {
    if (error instanceof CommentError) return commentFailure(error, action, deleting);
    throw error;
  }
}
