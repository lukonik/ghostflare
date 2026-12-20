import { createPostRepository, TagInputError, type Post } from "@ghostflare/database";
import { bylines, type Bylines } from "@ghostflare/database/staff";
import { staffSlug } from "../auth/owner";
import { z } from "zod";
import { currentStaff, type StaffEnv, type StaffIdentity } from "../auth";
import {
  authorizationError,
  denied,
  failure,
  forbidden,
  originError,
  readBody,
  respond,
} from "../auth/http";
import { pageFromHtml, renderLexical } from "./lexical";
import { adminTags, assignments, postTagFilter, postTags, segment } from "./tags";

const records = z
  .array(
    z.object({
      title: z.string().max(255).optional(),
      slug: z.string().max(191).optional(),
      tags: assignments,
      authors: z.array(z.union([z.object({ id: z.string().optional() }), z.string()])).optional(),
      status: z.enum(["draft", "published"]).optional(),
      visibility: z.enum(["public", "members"]).optional(),
      show_title_and_feature_image: z.boolean().optional(),
      newsletter: z.null().optional(),
      email_segment: z.null().optional(),
      email_only: z.literal(false).optional(),
      posts_meta: z.object({ email_only: z.literal(false).optional() }).nullish(),
      lexical: z.string().nullish(),
      html: z.string().nullish(),
      mobiledoc: z.string().nullish(),
      updated_at: z.string().optional(),
    }),
  )
  .length(1);
const bodies = { posts: z.object({ posts: records }), pages: z.object({ pages: records }) };

export function pagination(page: number, limit: number, total: number) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    pages,
    prev: page > 1 ? page - 1 : null,
    next: page < pages ? page + 1 : null,
  };
}

function serialize(
  post: Omit<Post, "lexical" | "html" | "publishedBy"> & Partial<Post>,
  origin: string,
  writers: Bylines,
  formats: string[],
) {
  const writer = writers.get(post.authorId);
  const name = writer?.name ?? "Ghost";
  const author = { id: post.authorId, name, slug: writer?.slug ?? staffSlug(name) };
  return {
    id: post.id,
    authors: [author],
    primary_author: author,
    ...postTags(post, origin, true),
    uuid: post.uuid,
    title: post.title,
    slug: post.slug,
    status: post.status,
    visibility: post.visibility,
    created_at: post.createdAt,
    updated_at: post.updatedAt,
    published_at: post.publishedAt?.replace(/\.\d{3}Z$/, ".000Z") ?? null,
    url: origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/"),
    ...(post.type === "page"
      ? {
          show_title_and_feature_image: post.showTitleAndFeatureImage,
          lexical: formats.includes("lexical") ? post.lexical : undefined,
          html: formats.includes("html") ? post.html : undefined,
          mobiledoc: formats.includes("mobiledoc") ? null : undefined,
        }
      : { lexical: post.lexical, html: post.html, email: null, newsletter: null }),
  };
}

type PostInput = z.infer<typeof records>[number];

// Ghost checks the saved authors relation before Post.permissible. An
// attacker cannot become the author by submitting their own ID on an edit.
function postPermission(
  staff: StaffIdentity,
  resource: "pages" | "posts",
  post: Post | null,
  input?: PostInput,
) {
  if (staff.role !== "Contributor" && staff.role !== "Author") return;
  const action = !post ? "add" : input ? "edit" : "destroy";
  // Pages use the posts permission, but Ghost does not see a proposed
  // owner in the pages envelope on add. Assigned drafts remain editable.
  const refuse = () => forbidden(action, resource, "posts");
  if (!post && resource === "pages") return refuse();
  const primary = input?.authors?.[0];
  const proposedId = typeof primary === "object" ? primary.id : undefined;
  if (
    (post && post.authorId !== staff.id) ||
    ((!post || input?.authors) && proposedId !== staff.id)
  )
    return refuse();

  if (staff.role === "Contributor") {
    if ((post && post.status !== "draft") || input?.status === "published") return refuse();
  } else if (input?.visibility !== undefined) {
    // v6.85.0's Author visibility check dereferences the missing model on
    // create. Match its public error without throwing or inserting a post.
    if (!post)
      return failure(500, "InternalServerError", "Internal server error, cannot save post.", {
        context: "The server has encountered an error.",
      });
    if (input.visibility !== post.visibility) return refuse();
  }
}

export function missingRecord(type: Post["type"]) {
  return failure(404, "NotFoundError", `Resource not found error, cannot read ${type}.`, {
    context: type === "page" ? "Page not found." : "Post not found.",
  });
}
const collision = () =>
  failure(409, "UpdateCollisionError", "Saving failed! Someone else is editing this post.", {
    code: "UPDATE_COLLISION",
    context: "Saving failed! Someone else is editing this post.",
  });
function slugify(value: string) {
  const slug =
    value
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 180)
      .replace(/^-|-$/g, "") || "untitled";
  return ["ghost", "amp", "rss"].includes(slug) ? slug + "-post" : slug;
}

export async function adminPosts(request: Request, env: StaffEnv) {
  const { pathname, searchParams, origin } = new URL(request.url);
  const match =
    /^\/ghost\/api\/admin\/(posts|pages)(?:\/(?:slug\/([^/]+)|([a-z0-9_-]+)))?\/?$/.exec(pathname);
  if (!match && !/^\/ghost\/api\/admin\/tags(?:\/|$)/.test(pathname)) return;
  const refused = authorizationError(request) ?? originError(request, env.ADMIN_ORIGIN ?? origin);
  if (refused) return refused;
  const staff = await currentStaff(request, env);
  if (!staff) return denied();
  if (!match) return adminTags(request, env, staff);
  const resource = match[1] === "pages" ? "pages" : "posts";
  const type = resource === "pages" ? "page" : "post";
  const repo = createPostRepository(env.DB, type);
  const [, , bySlug, id] = match;
  if (bySlug && request.method !== "GET") return missingRecord(type);
  const existing = bySlug
    ? await repo.findBySlug(segment(bySlug))
    : id
      ? await repo.findById(id)
      : null;
  if ((id || bySlug) && !existing) return missingRecord(type);
  const formats = searchParams.get("formats")?.split(",") ?? ["mobiledoc", "lexical"];
  if (request.method === "DELETE" && existing) {
    const blocked = postPermission(staff, resource, existing);
    if (blocked) return blocked;
    if (!(await repo.remove(id, existing.updatedAt))) return collision();
    const response = respond(204, null);
    response.headers.set("X-Cache-Invalidate", existing.status === "published" ? "/*" : "");
    return response;
  }
  if (request.method === "GET") {
    const writers = await bylines(env.DB);
    if (existing)
      return respond(200, { [resource]: [serialize(existing, origin, writers, formats)] });
    const page = Number(searchParams.get("page") ?? 1);
    const limit =
      searchParams.get("limit") === "all" ? 100 : Number(searchParams.get("limit") ?? 15);
    const filter = searchParams.get("filter");
    const tags = postTagFilter(filter);
    const author = filter?.match(/^authors\.id:([a-f0-9]{24})$/)?.[1];
    const slug = filter?.match(/^slug:([\p{L}\p{N}_-]+)$/u)?.[1];
    if (
      !Number.isSafeInteger(page * limit) ||
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (filter &&
        !author &&
        !slug &&
        !tags &&
        filter !== "status:draft" &&
        filter !== "status:published")
    )
      return failure(400, "BadRequestError", "Invalid post query.");
    const { rows, total } = await repo.listAdmin(
      page,
      limit,
      filter === "status:draft" ? "draft" : filter === "status:published" ? "published" : undefined,
      author,
      formats,
      slug,
      tags,
    );
    return respond(200, {
      [resource]: rows.map((row) => serialize(row, origin, writers, formats)),
      meta: { pagination: pagination(page, limit, total) },
    });
  }
  if (request.method !== (existing ? "PUT" : "POST")) return missingRecord(type);
  const payload = await readBody(request, 50 * 1024 * 1024);
  if (payload instanceof Response) return payload;
  const parsed = bodies[resource].safeParse(payload);
  if (!parsed.success) return failure(422, "ValidationError", `Invalid ${type}.`);
  const [input] = "pages" in parsed.data ? parsed.data.pages : parsed.data.posts;
  const blocked = postPermission(staff, resource, existing, input);
  if (blocked) return blocked;
  if (searchParams.has("newsletter") || searchParams.has("email_segment")) {
    return failure(422, "ValidationError", "Only web publication is supported.");
  }
  if (existing && input.updated_at !== existing.updatedAt) return collision();
  if (type === "page") {
    if (input.mobiledoc || (input.html && !input.lexical && !searchParams.has("source")))
      return failure(
        422,
        "ValidationError",
        "Use Lexical or supply plain paragraphs with source=html.",
      );
    if (searchParams.has("source")) {
      const converted =
        searchParams.get("source") === "html" && input.html && pageFromHtml(input.html);
      if (!converted)
        return failure(422, "ValidationError", "Only plain HTML paragraphs are supported.");
      input.lexical = converted;
    }
  }
  const writers = await bylines(env.DB);
  let authorId = existing?.authorId ?? staff.id;
  // Ghost drops the authors relation after checking Contributors and
  // Authors. Editors can assign a different primary writer.
  if (input.authors && staff.role !== "Contributor" && staff.role !== "Author") {
    const [primary] = input.authors;
    if (
      input.authors.length !== 1 ||
      typeof primary !== "object" ||
      !primary.id ||
      !writers.has(primary.id)
    )
      return failure(422, "ValidationError", "Choose one existing staff author.");
    authorId = primary.id;
  }
  const title = (input.title ?? existing?.title)?.trim() || "(Untitled)";
  const lexical =
    input.lexical ?? existing?.lexical ?? '{"root":{"type":"root","version":1,"children":[]}}';
  let html: string;
  try {
    html = renderLexical(lexical, origin);
  } catch {
    return failure(422, "ValidationError", "Invalid lexical structure.", {
      help: "https://docs.ghost.org/publishing/",
    });
  }
  const automatic =
    existing &&
    !existing.publishedAt &&
    input.status !== "published" &&
    existing.slug === slugify(existing.title);
  const desired = slugify(input.slug || (automatic ? title : existing?.slug) || title);
  let slug = desired;
  for (let suffix = 2; ; suffix++) {
    const owner = await repo.slugOwner(slug);
    if (!owner || owner === id) break;
    if (suffix > 32) return failure(422, "ValidationError", "Choose another slug.");
    slug = desired + "-" + suffix;
  }
  const fields = {
    title,
    authorId,
    // Post.permissible excludes this relation from Contributor writes.
    tags: staff.role === "Contributor" ? undefined : input.tags,
    slug,
    lexical,
    html,
    visibility: input.visibility ?? existing?.visibility ?? "public",
    showTitleAndFeatureImage: type === "page" ? input.show_title_and_feature_image : undefined,
  };
  try {
    const saved = existing
      ? await repo.edit(id, existing.updatedAt, {
          ...fields,
          status: input.status,
          publisherId: staff.id,
        })
      : await repo.create(
          {
            ...fields,
            id: crypto.randomUUID().replaceAll("-", "").slice(0, 24),
          },
          input.status === "published" ? staff.id : undefined,
        );
    if (!saved) return collision();
    const response = respond(existing ? 200 : 201, {
      [resource]: [serialize(saved, origin, writers, formats)],
    });
    if (!existing)
      response.headers.set(
        "Location",
        origin + "/ghost/api/admin/" + resource + "/" + saved.id + "/",
      );
    if (saved.status === "published" || existing?.status === "published")
      response.headers.set("X-Cache-Invalidate", "/*");
    else if (existing) {
      const path = "/p/" + saved.uuid + "/";
      response.headers.set(
        "X-Cache-Invalidate",
        [
          path,
          ...["anonymous", "free", "paid"].map((status) => path + "?member_status=" + status),
        ].join(", "),
      );
    }
    return response;
  } catch (error) {
    if (error instanceof TagInputError)
      return failure(422, "ValidationError", "Invalid tag assignment.");
    const cause = error instanceof Error ? String(error.cause) : "";
    if (cause.includes("post_size"))
      return failure(422, "ValidationError", "This post exceeds the current storage limit.");
    if (cause.includes("posts.slug"))
      return failure(422, "ValidationError", "Choose another slug.");
    // Drizzle errors include query parameters. Never expose editorial content in logs.
    return failure(500, "InternalServerError", "Could not save the post.");
  }
}
