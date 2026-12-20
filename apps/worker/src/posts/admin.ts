import { createPostRepository, type Post } from "@ghostflare/database";
import { z } from "zod";
import { currentStaff, type StaffEnv } from "../auth";
import { authorizationError, denied, failure, originError, readBody, respond } from "../auth/http";
import { renderLexical } from "./lexical";

const body = z.object({
  posts: z
    .array(
      z.object({
        title: z.string().max(255).optional(),
        slug: z.string().max(191).optional(),
        status: z.literal("draft").optional(),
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
) {
  return {
    id: post.id,
    uuid: post.uuid,
    title: post.title,
    slug: post.slug,
    status: post.status,
    visibility: post.visibility,
    lexical: post.lexical,
    html: post.html,
    created_at: post.createdAt,
    updated_at: post.updatedAt,
    published_at: post.publishedAt,
    url: origin + "/p/" + post.uuid + "/",
    email: null,
    newsletter: null,
  };
}

const missing = () => failure(404, "NotFoundError", "Post not found.");
const collision = () =>
  failure(409, "UpdateCollisionError", "Saving failed! Someone else is editing this post.", {
    code: "UPDATE_COLLISION",
  });
const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .slice(0, 180)
    .replace(/^-|-$/g, "") || "untitled";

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
  if (request.method === "GET") {
    if (existing) return respond(200, { posts: [serialize(existing, origin)] });
    const page = Number(searchParams.get("page") ?? 1);
    const limit = Number(searchParams.get("limit") ?? 15);
    const filter = searchParams.get("filter");
    if (
      !Number.isSafeInteger(page * limit) ||
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (filter && filter !== "status:draft" && filter !== "status:published")
    )
      return failure(400, "BadRequestError", "Invalid post query.");
    const { rows, total } = await repo.listAdmin(
      page,
      limit,
      filter === "status:draft" ? "draft" : filter === "status:published" ? "published" : undefined,
    );
    return respond(200, {
      posts: rows.map((row) => serialize(row, origin)),
      meta: { pagination: pagination(page, limit, total) },
    });
  }
  if (request.method !== (existing ? "PUT" : "POST")) return missing();
  const payload = await readBody(request, 50 * 1024 * 1024);
  if (payload instanceof Response) return payload;
  const parsed = body.safeParse(payload);
  if (!parsed.success) return failure(422, "ValidationError", "Invalid post.");
  const [input] = parsed.data.posts;
  if (existing && input.updated_at !== existing.updatedAt) return collision();
  const title = (input.title ?? existing?.title)?.trim() || "(Untitled)";
  const lexical =
    input.lexical ?? existing?.lexical ?? '{"root":{"type":"root","version":1,"children":[]}}';
  let html: string;
  try {
    html = renderLexical(lexical);
  } catch {
    return failure(422, "ValidationError", "Invalid lexical structure.", {
      help: "https://docs.ghost.org/publishing/",
    });
  }
  const desired = slugify(input.slug || existing?.slug || title);
  let slug = desired;
  for (let suffix = 2; ; suffix++) {
    const owner = await repo.slugOwner(slug);
    if (!owner || owner === id) break;
    if (suffix > 32) return failure(422, "ValidationError", "Choose another slug.");
    slug = desired + "-" + suffix;
  }
  const fields = { title, slug, lexical, html };
  try {
    const saved = existing
      ? await repo.edit(id, existing.updatedAt, fields)
      : await repo.createDraft({
          ...fields,
          id: crypto.randomUUID().replaceAll("-", "").slice(0, 24),
          authorId: staff.id,
        });
    if (!saved) return collision();
    return respond(existing ? 200 : 201, { posts: [serialize(saved, origin)] });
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
