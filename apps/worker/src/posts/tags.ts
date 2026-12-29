import { createTagRepository, sharingFields, TagInputError, type Tag } from "@ghostflare/database";
import { z } from "zod";
import type { StaffEnv, AdminIdentity } from "../auth";
import { failure, forbidden, readBody, respond, staffPage } from "../auth/http";
import { fieldNames, listingPagination, listingPageAndOrder, queryOption } from "./listing";
import { resolveSharingUrls, sharingAttributes } from "./sharing";

const name = z.string().trim().min(1).max(191).regex(/^[^,]/);
const attributes = z.object({
  ...sharingAttributes,
  name: name.optional(),
  slug: z
    .string()
    .max(191)
    .nullish()
    .transform((value) => value ?? undefined),
  visibility: z.enum(["public", "internal"]).optional(),
  description: z.string().max(500).nullish(),
});
const envelope = z.object({ tags: z.tuple([attributes]) });
// Ghost's postsTag/pagesTag cleaners only take relationship identifiers.
const reference = attributes
  .pick({ name: true, slug: true })
  .extend({ id: z.string().min(1).max(24).optional() });
export const assignments = z
  .array(z.union([name.transform((name) => ({ name })), reference]))
  .optional();

export function slugList(value: string) {
  if (!value.startsWith("[") || !value.endsWith("]")) return;
  const slugs = value.slice(1, -1).split(",");
  return slugs.every((slug) => /^[\p{L}\p{N}_-]+$/u.test(slug)) ? slugs : undefined;
}

export function segment(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return "";
  }
}

// Internal tags stay queryable through the keyed API. They have no archive.
function serialize(tag: Tag, origin: string, admin: boolean) {
  return {
    id: tag.id,
    name: tag.name,
    slug: tag.slug,
    description: tag.description,
    visibility: tag.visibility,
    url:
      origin +
      (tag.visibility === "public" ? "/tag/" + encodeURIComponent(tag.slug) + "/" : "/404/"),
    feature_image: null,
    ...sharingFields(tag),
    codeinjection_head: null,
    codeinjection_foot: null,
    accent_color: null,
    ...(admin ? { created_at: tag.createdAt, updated_at: tag.updatedAt } : {}),
  };
}

export function postTags(
  post: { tags: Tag[]; primaryTag: Tag | null },
  origin: string,
  admin: boolean,
) {
  const tags = post.tags.map((tag) => serialize(tag, origin, admin));
  return { tags, primary_tag: post.primaryTag ? tags[0] : null };
}

const notFound = () =>
  failure(404, "NotFoundError", "Resource not found error, cannot read tag.", {
    context: "Tag not found.",
  });
const badQuery = () => failure(400, "BadRequestError", "Invalid tag query.");
const order = z.enum(["name asc", "name desc", "count.posts asc", "count.posts desc"]).optional();

function tagPage(url: URL, admin: boolean) {
  if (!admin) return { ...staffPage(url), order: url.searchParams.get("order") };
  const options = listingPageAndOrder(url.searchParams, "tags");
  if (options instanceof Response) return options;
  const { page, limit } = options;
  return {
    ...options,
    offset: (page - 1) * limit,
    meta: (total: number) => ({ pagination: listingPagination(page, limit, total) }),
  };
}

function adminTagFields(params: URLSearchParams) {
  const value = queryOption(params, "fields");
  // A named property alone is an object. Combined with a scalar it
  // produces an array containing an object in Ghost's query parser.
  if (value === null || (Array.isArray(value) && value.some(Array.isArray))) {
    return failure(400, "IncorrectUsageError", "Incorrect usage error, cannot list tags.", {
      context:
        value === null && !params.has("fields")
          ? "Params must be a string or array"
          : "Params must contain only strings",
    });
  }
  return fieldNames(value);
}

// Called behind the corresponding Admin session or Content key check.
export async function readTags(url: URL, env: StaffEnv, admin: boolean) {
  const { origin, pathname, searchParams } = url;
  const match =
    /^\/ghost\/api\/(?:admin|content)\/tags(?:\/(?:slug\/([^/]+)|([a-z0-9_-]+)))?\/?$/.exec(
      pathname,
    );
  if (!match) return notFound();
  const [, bySlug, id] = match;
  const repo = createTagRepository(env.DB);
  const include = searchParams.get("include");
  if (include && include !== "count.posts") return badQuery();
  const fields =
    admin && !bySlug && !id ? adminTagFields(searchParams) : searchParams.get("fields")?.split(",");
  if (fields instanceof Response) return fields;
  const filter = searchParams.get("filter");
  const visibility = filter?.match(/^visibility:(public|internal)$/)?.[1] as
    | Tag["visibility"]
    | undefined;
  const slug =
    filter?.match(/^slug:([\p{L}\p{N}_-]+)$/u)?.[1] ??
    (filter?.startsWith("slug:") ? slugList(filter.slice(5)) : undefined);
  if (filter && !visibility && !slug) return badQuery();
  const options = { public: !admin, visibility, slug };
  const format = (tag: Tag & { postCount: number }) => {
    const data = {
      ...serialize(tag, origin, admin),
      ...(include ? { count: { posts: tag.postCount } } : {}),
    };
    if (!fields) return data;
    const identifier = bySlug ? "slug" : id ? "id" : undefined;
    return Object.fromEntries(
      Object.entries(data).filter(([key]) => key === identifier || fields.includes(key)),
    );
  };
  if (bySlug || id) {
    const tag = bySlug
      ? await repo.findBySlug(segment(bySlug), options)
      : await repo.findById(id, options);
    return tag ? respond(200, { tags: [format(tag)] }) : notFound();
  }
  const page = tagPage(url, admin);
  if (page instanceof Response) return page;
  const sort = order.safeParse(page.order?.toLowerCase());
  if (!sort.success || !Number.isSafeInteger(page.offset)) return badQuery();
  const { rows, total } = await repo.list({
    ...options,
    order: sort.data,
    page: page.page,
    limit: page.limit,
  });
  return respond(200, { tags: rows.map(format), meta: page.meta(total) });
}

export async function adminTags(request: Request, env: StaffEnv, staff: AdminIdentity) {
  const url = new URL(request.url);
  if (request.method === "GET") return readTags(url, env, true);
  const match = /^\/ghost\/api\/admin\/tags(?:\/([a-z0-9_-]+))?\/?$/.exec(url.pathname);
  if (!match) return notFound();
  const id = match[1];
  const action =
    request.method === "DELETE" && id
      ? "destroy"
      : request.method === "PUT" && id
        ? "edit"
        : request.method === "POST" && !id
          ? "add"
          : undefined;
  if (!action) return notFound();
  if (staff.role === "Contributor" || (staff.role === "Author" && action !== "add"))
    return forbidden(action, "tags");
  const repo = createTagRepository(env.DB);
  const existing = id ? await repo.findById(id) : null;
  if (id && !existing)
    return failure(
      404,
      "NotFoundError",
      "Resource not found error, cannot " + (action === "destroy" ? "delete" : "edit") + " tag.",
      { context: "Resource could not be found." },
    );
  const collision = () =>
    failure(409, "UpdateCollisionError", "The tag has changed. Reload and try again.");
  if (action === "destroy" && existing) {
    if (!(await repo.remove(id, existing.updatedAt))) return collision();
    const response = respond(204, null);
    response.headers.set("X-Cache-Invalidate", "/*");
    return response;
  }
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const parsed = envelope.safeParse(body);
  if (!parsed.success || (!existing && !parsed.data.tags[0].name)) {
    const property = parsed.success ? "name" : String(parsed.error.issues[0].path[2] ?? "name");
    return failure(
      422,
      "ValidationError",
      existing ? "Validation error, cannot edit tag." : "Validation error, cannot save tag.",
      {
        property,
        context: "Validation failed for " + property + ".",
      },
    );
  }
  const [input] = parsed.data.tags;
  if (!resolveSharingUrls(input, url.origin))
    return failure(422, "ValidationError", "Invalid canonical or sharing image URL.");
  try {
    const saved = existing
      ? await repo.edit(id, existing.updatedAt, input)
      : await repo.create(input);
    if (!saved) return collision();
    const record = serialize(saved, url.origin, true);
    const response = respond(existing ? 200 : 201, {
      tags: [
        {
          ...record,
          ...(existing && url.searchParams.get("include") === "count.posts"
            ? { count: { posts: existing.postCount } }
            : {}),
        },
      ],
    });
    if (!existing)
      response.headers.set("Location", url.origin + "/ghost/api/admin/tags/" + saved.id + "/");
    response.headers.set("X-Cache-Invalidate", "/*");
    return response;
  } catch (error) {
    if (error instanceof TagInputError) return failure(422, "ValidationError", "Invalid tag.");
    return failure(500, "InternalServerError", "Could not save the tag.");
  }
}
