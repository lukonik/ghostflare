import { createAuthorRepository, type Author, type AuthorFilter } from "@ghostflare/database";
import { listRoles, staffByIds } from "@ghostflare/database/staff";
import { z } from "zod";
import type { StaffEnv } from "../auth";
import { serializeStaff } from "../auth/directory";
import { failure, respond, staffPage } from "../auth/http";
import { segment, slugList } from "./tags";

export const authorAssignments = z
  .array(
    z.union([
      z.string().transform((email) => ({ email })),
      z.object({
        id: z.string().optional(),
        slug: z.string().optional(),
        email: z.string().optional(),
      }),
    ]),
  )
  .optional();

export function postAuthorFilter(
  filter: string | null,
): (AuthorFilter & { authorId?: string }) | undefined {
  const list = filter?.match(/^(?:author|authors|authors\.slug):(\[.*\])$/);
  if (list) {
    const author = slugList(list[1]);
    return author ? { author } : undefined;
  }
  const match = filter?.match(
    /^(author|authors|authors\.slug|authors\.id|primary_author):([\p{L}\p{N}_-]+)$/u,
  );
  if (!match) return;
  if (match[1] === "authors.id") return { authorId: match[2] };
  if (match[1] === "primary_author") return { primaryAuthor: match[2] };
  return { author: match[2] };
}

// Resolve the extra staff-only fields after authentication. Public responses
// always start from the restricted database projection below.
export async function adminWriters(
  env: StaffEnv,
  origin: string,
  rows: { authors: Author[] }[],
  withRoles = true,
) {
  const ids = [...new Set(rows.flatMap((row) => row.authors.map((author) => author.id)))];
  const [staff, roles] = await Promise.all([
    staffByIds(env.DB, ids),
    withRoles ? listRoles(env.DB) : undefined,
  ]);
  return new Map([...staff].map(([id, person]) => [id, serializeStaff(person, origin, roles)]));
}

export function publicAuthor(author: Author, origin: string) {
  // Only fields from the Content API author contract can cross this boundary.
  return {
    id: author.id,
    name: author.name,
    slug: author.slug,
    profile_image: author.profile_image,
    cover_image: author.cover_image,
    bio: author.bio || null,
    website: author.website || null,
    location: author.location || null,
    facebook: author.facebook || null,
    twitter: author.twitter || null,
    threads: author.threads,
    bluesky: author.bluesky,
    mastodon: author.mastodon,
    tiktok: author.tiktok,
    youtube: author.youtube,
    instagram: author.instagram,
    linkedin: author.linkedin,
    meta_title: author.meta_title || null,
    meta_description: author.meta_description || null,
    url: origin + "/author/" + encodeURIComponent(author.slug) + "/",
  };
}

const notFound = () =>
  failure(404, "NotFoundError", "Resource not found error, cannot read author.", {
    context: "Author not found.",
  });
const badQuery = () => failure(400, "BadRequestError", "Invalid author query.");
const order = z.enum(["name asc", "name desc", "count.posts asc", "count.posts desc"]).optional();

export async function readAuthors(url: URL, env: StaffEnv) {
  const { origin, pathname, searchParams } = url;
  const match = /^\/ghost\/api\/content\/authors\/(?:(?:slug\/([^/]+)|([a-z0-9_-]+))\/)?$/.exec(
    pathname,
  );
  if (!match) return notFound();
  const [, bySlug, id] = match;
  const repo = createAuthorRepository(env.DB);
  const include = searchParams.get("include");
  if (include && include !== "count.posts") return badQuery();
  const fields = searchParams.get("fields")?.split(",");
  const format = (author: Author & { postCount: number }) => {
    const data = {
      ...publicAuthor(author, origin),
      ...(include ? { count: { posts: author.postCount } } : {}),
    };
    if (!fields) return data;
    const identifier = bySlug ? "slug" : id ? "id" : undefined;
    return Object.fromEntries(
      Object.entries(data).filter(([key]) => key === identifier || fields.includes(key)),
    );
  };
  if (bySlug || id) {
    const author = bySlug ? await repo.findBySlug(segment(bySlug)) : await repo.findById(id);
    return author ? respond(200, { authors: [format(author)] }) : notFound();
  }
  const filter = searchParams.get("filter");
  const slug =
    filter?.match(/^slug:([\p{L}\p{N}_-]+)$/u)?.[1] ??
    (filter?.startsWith("slug:") ? slugList(filter.slice(5)) : undefined);
  const sort = order.safeParse(searchParams.get("order")?.toLowerCase());
  const page = staffPage(url);
  if ((filter && !slug) || !sort.success || !Number.isSafeInteger(page.offset)) return badQuery();
  const { rows, total } = await repo.list({
    slug,
    order: sort.data,
    page: page.page,
    limit: page.limit,
  });
  return respond(200, { authors: rows.map(format), meta: page.meta(total) });
}
