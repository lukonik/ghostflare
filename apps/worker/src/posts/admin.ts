import { createPostRepository, type Post } from "@ghostflare/database";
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
import { renderLexical } from "./lexical";

const body = z.object({
  posts: z
    .array(
      z.object({
        title: z.string().max(255).optional(),
        slug: z.string().max(191).optional(),
        authors: z.array(z.union([z.object({ id: z.string().optional() }), z.string()])).optional(),
        status: z.enum(["draft", "published"]).optional(),
        visibility: z.enum(["public", "members"]).optional(),
        newsletter: z.null().optional(),
        email_segment: z.null().optional(),
        email_only: z.literal(false).optional(),
        posts_meta: z.object({ email_only: z.literal(false).optional() }).nullish(),
        lexical: z.string().nullish(),
        updated_at: z.string().optional(),
      }),
    )
    .length(1),
});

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
) {
  const writer = writers.get(post.authorId);
  const name = writer?.name ?? "Ghost";
  const author = { id: post.authorId, name, slug: writer?.slug ?? staffSlug(name) };
  return {
    id: post.id,
    authors: [author],
    primary_author: author,
    uuid: post.uuid,
    title: post.title,
    slug: post.slug,
    status: post.status,
    visibility: post.visibility,
    lexical: post.lexical,
    html: post.html,
    created_at: post.createdAt,
    updated_at: post.updatedAt,
    published_at: post.publishedAt?.replace(/\.\d{3}Z$/, ".000Z") ?? null,
    url: origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/"),
    email: null,
    newsletter: null,
  };
}

type PostInput = z.infer<typeof body>["posts"][number];

// Ghost checks the saved authors relation before Post.permissible. An
// attacker cannot become the author by submitting their own ID on an edit.
function postPermission(staff: StaffIdentity, post: Post | null, input?: PostInput) {
  if (staff.role !== "Contributor" && staff.role !== "Author") return;
  const action = !post ? "add" : input ? "edit" : "destroy";
  const primary = input?.authors?.[0];
  const proposedId = typeof primary === "object" ? primary.id : undefined;
  if (
    (post && post.authorId !== staff.id) ||
    ((!post || input?.authors) && proposedId !== staff.id)
  )
    return forbidden(action, "posts");

  if (staff.role === "Contributor") {
    if ((post && post.status !== "draft") || input?.status === "published")
      return forbidden(action, "posts");
  } else if (input?.visibility !== undefined) {
    // v6.85.0's Author visibility check dereferences the missing model on
    // create. Match its public error without throwing or inserting a post.
    if (!post)
      return failure(500, "InternalServerError", "Internal server error, cannot save post.", {
        context: "The server has encountered an error.",
      });
    if (input.visibility !== post.visibility) return forbidden("edit", "posts");
  }
}

const missing = () => failure(404, "NotFoundError", "Post not found.");
const collision = () =>
  failure(409, "UpdateCollisionError", "Saving failed! Someone else is editing this post.", {
    code: "UPDATE_COLLISION",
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
  const match = /^\/ghost\/api\/admin\/posts(?:\/([a-z0-9_-]+))?\/?$/i.exec(pathname);
  if (!match) return;
  const refused = authorizationError(request) ?? originError(request, env.ADMIN_ORIGIN ?? origin);
  if (refused) return refused;
  const staff = await currentStaff(request, env);
  if (!staff) return denied();
  const repo = createPostRepository(env.DB);
  const id = match[1];
  const existing = id ? await repo.findById(id) : null;
  if (id && !existing) return missing();
  if (request.method === "DELETE" && existing) {
    const blocked = postPermission(staff, existing);
    if (blocked) return blocked;
    if (!(await repo.remove(id, existing.updatedAt))) return collision();
    const response = respond(204, null);
    response.headers.set("X-Cache-Invalidate", existing.status === "published" ? "/*" : "");
    return response;
  }
  if (request.method === "GET") {
    const writers = await bylines(env.DB);
    if (existing) return respond(200, { posts: [serialize(existing, origin, writers)] });
    const page = Number(searchParams.get("page") ?? 1);
    const limit = Number(searchParams.get("limit") ?? 15);
    const filter = searchParams.get("filter");
    const author = filter?.match(/^authors\.id:([a-f0-9]{24})$/)?.[1];
    if (
      !Number.isSafeInteger(page * limit) ||
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (filter && !author && filter !== "status:draft" && filter !== "status:published")
    )
      return failure(400, "BadRequestError", "Invalid post query.");
    const { rows, total } = await repo.listAdmin(
      page,
      limit,
      filter === "status:draft" ? "draft" : filter === "status:published" ? "published" : undefined,
      author,
    );
    return respond(200, {
      posts: rows.map((row) => serialize(row, origin, writers)),
      meta: { pagination: pagination(page, limit, total) },
    });
  }
  if (request.method !== (existing ? "PUT" : "POST")) return missing();
  const payload = await readBody(request, 50 * 1024 * 1024);
  if (payload instanceof Response) return payload;
  const parsed = body.safeParse(payload);
  if (!parsed.success) return failure(422, "ValidationError", "Invalid post.");
  const [input] = parsed.data.posts;
  const blocked = postPermission(staff, existing, input);
  if (blocked) return blocked;
  if (searchParams.has("newsletter") || searchParams.has("email_segment")) {
    return failure(422, "ValidationError", "Only web publication is supported.");
  }
  if (existing && input.updated_at !== existing.updatedAt) return collision();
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
    slug,
    lexical,
    html,
    visibility: input.visibility ?? existing?.visibility ?? "public",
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
    const response = respond(existing ? 200 : 201, { posts: [serialize(saved, origin, writers)] });
    if (saved.status === "published" || existing?.status === "published")
      response.headers.set("X-Cache-Invalidate", "/*");
    return response;
  } catch (error) {
    const cause = error instanceof Error ? String(error.cause) : "";
    if (cause.includes("post_size"))
      return failure(422, "ValidationError", "This post exceeds the current storage limit.");
    if (cause.includes("posts.slug"))
      return failure(422, "ValidationError", "Choose another slug.");
    // Drizzle errors include query parameters. Never expose editorial content in logs.
    return failure(500, "InternalServerError", "Could not save the post.");
  }
}
