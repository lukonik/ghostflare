import {
  confirmDraftSave,
  createAuthorRepository,
  createPostRepository,
  listTiers,
  sharingFields,
  TagInputError,
  TierInputError,
  type Tier,
  type Post,
} from "@ghostflare/database";
import { defaultPostAccess } from "@ghostflare/database/staff";
import { postVisibility, readDefaultAccess } from "./default-access";
import { adminWriters, authorAssignments } from "./authors";
import ObjectId from "bson-objectid";
import { z } from "zod";
import type { StaffEnv, AdminIdentity } from "../auth";
import type { ExecutionContext } from "@cloudflare/workers-types";
import { adminPostFields, publishedTime } from "./admin-fields";
import { notifyPostChange, notifyTagChange } from "../webhooks/delivery";
import { failure, forbidden, readBody, respond } from "../auth/http";
import { blankDocument, lexicalFromHtml, lexicalFromMobiledoc, renderLexical } from "./lexical";
import { resolveCardUrls } from "./card-html";
import { emptyLexicalError, invalidPost, postSchemaError } from "./post-validation";
import { listingOptions, listingPagination, listingError, projectListing } from "./listing";
import { draftRevisionResponse, revisionInclude } from "./revision-read";
import { contentText } from "./plaintext";
import { slugify } from "./slug";
import { afterPublication, postNewsletters, publicationEmail } from "./newsletter";
import { isUploadedImage } from "../media/path";
import { adminTags, assignments, segment } from "./tags";
import { metadataText, resolveSharingUrls, sharingAttributes } from "./sharing";

const postStatus = z.enum(["draft", "scheduled", "published"]);
const records = z
  .array(
    z.object({
      title: z.string().max(255).optional(),
      slug: z.string().max(191).optional(),
      tags: assignments,
      authors: authorAssignments,
      status: postStatus.optional(),
      visibility: postVisibility.optional(),
      tiers: z.array(z.object({ id: z.string().min(1) })).optional(),
      featured: z.boolean().optional(),
      ...sharingAttributes,
      email_subject: metadataText(300),
      custom_excerpt: metadataText(300),
      show_title_and_feature_image: z.boolean().optional(),
      feature_image: z.string().max(2000).nullish(),
      feature_image_alt: z.string().max(191).nullish(),
      // Only publish and schedule query options select a newsletter.
      // Round-tripping the response body cannot request another send.
      email_only: z.literal(false).optional(),
      posts_meta: z.object({ email_only: z.literal(false).optional() }).nullish(),
      lexical: z.string().nullish(),
      html: z.string().nullish(),
      mobiledoc: z.string().nullish(),
      updated_at: z.string().optional(),
      published_at: z.string().nullish(),
    }),
  )
  .length(1);
const bodies = { posts: z.object({ posts: records }), pages: z.object({ pages: records }) };

function serialize(
  post: Omit<Post, "lexical" | "html" | "publishedBy"> & Partial<Post>,
  origin: string,
  writers: Awaited<ReturnType<typeof adminWriters>>,
  formats: string[],
  directory: Tier[],
  newsletters: Awaited<ReturnType<typeof postNewsletters>>,
) {
  // Listings can omit the body. A loaded but empty body has a null excerpt.
  const text = post.html === undefined ? undefined : contentText(post.html);
  return {
    ...adminPostFields(post, origin, writers, directory),
    lexical: formats.includes("lexical") ? post.lexical : undefined,
    html: formats.includes("html") ? post.html || null : undefined,
    plaintext: formats.includes("plaintext") ? text || undefined : undefined,
    excerpt: text === undefined ? undefined : post.custom_excerpt || text.slice(0, 500) || null,
    mobiledoc: formats.includes("mobiledoc") ? null : undefined,
    ...(post.type === "page"
      ? {
          show_title_and_feature_image: post.showTitleAndFeatureImage,
        }
      : {
          email_subject: post.email_subject,
          ...newsletters(post.id),
        }),
  };
}

type PostInput = z.infer<typeof records>[number];

// Ghost stores second precision. A future timestamp alone does not schedule
// a post and the status can stay scheduled during an ordinary text update.
function publicationDate(input: PostInput, existing: Post | null, type: Post["type"]) {
  const invalid = (context: string) =>
    failure(
      422,
      "ValidationError",
      "Validation error, cannot " + (existing ? "edit " : "save ") + type + ".",
      { context },
    );
  let date = input.published_at;
  if (date != null) {
    if (
      !z.iso.datetime({ offset: true }).safeParse(date).success ||
      !Number.isFinite(Date.parse(date))
    )
      return invalid("Validation failed for published_at.");
    date = new Date(date).toISOString().replace(/\.\d{3}Z$/, ".000Z");
  }
  if ((input.status ?? existing?.status) === "scheduled") {
    if (existing?.status === "published")
      return invalid("Your post is already published, please reload your page.");
    const due = date === undefined ? existing?.publishedAt : date;
    if (!due) return invalid("Value in published_at cannot be blank.");
    // v6.85.0 sets cannotScheduleAPostBeforeInMinutes to -2, allowing
    // slight clock skew. Only a changed date is subject to that cutoff.
    if (due !== existing?.publishedAt && Date.parse(due) < Date.now() - 120_000)
      return invalid("Date must be at least -2 minutes in the future.");
  }
  return date;
}

// Ghost checks the saved authors relation before Post.permissible. An
// attacker cannot become the author by submitting their own ID on an edit.
function postPermission(
  staff: AdminIdentity,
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
  const proposedId = primary && "id" in primary ? primary.id : undefined;
  if (!post) {
    if (proposedId !== staff.id) return refuse();
  } else if (!input) {
    if (post.authorId !== staff.id) return refuse();
  } else {
    if (!post.authors.some((author) => author.id === staff.id)) return refuse();
    if (input.authors && proposedId !== post.authorId) return refuse();
  }

  if (staff.role === "Contributor") {
    if ((post && post.status !== "draft") || (input?.status && input.status !== "draft"))
      return refuse();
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

export function missingRecord(type: Post["type"], action: "read" | "edit" = "read") {
  return failure(404, "NotFoundError", `Resource not found error, cannot ${action} ${type}.`, {
    context: type === "page" ? "Page not found." : "Post not found.",
  });
}
const collision = (details?: object) =>
  failure(409, "UpdateCollisionError", "Saving failed! Someone else is editing this post.", {
    code: "UPDATE_COLLISION",
    context: "Saving failed! Someone else is editing this post.",
    ...(details && { details }),
  });

// Bookshelf reports the names of changed columns, never their values or
// derived HTML. First publication also assigns a publication timestamp.
function editCollision(input: PostInput, current: Post) {
  const changedFields: string[] = [];
  for (const field of ["title", "slug", "lexical", "featured", "status", "visibility"] as const) {
    if (input[field] !== undefined && input[field] !== current[field]) changedFields.push(field);
  }
  if (input.feature_image !== undefined && input.feature_image !== current.featureImage)
    changedFields.push("feature_image");
  if (
    (input.published_at !== undefined &&
      input.published_at !== publishedTime(current.publishedAt)) ||
    (input.status === "published" && !current.publishedAt)
  )
    changedFields.push("published_at");
  if (input.custom_excerpt !== undefined && input.custom_excerpt !== current.custom_excerpt)
    changedFields.push("custom_excerpt");
  for (const relation of ["tags", "authors", "tiers"] as const) {
    const values = input[relation];
    if (
      values &&
      (values.length !== current[relation].length ||
        values.some((value, i) => !("id" in value) || value.id !== current[relation][i]?.id))
    )
      changedFields.push(relation);
  }
  return collision({
    changedFields,
    clientUpdatedAt: input.updated_at,
    serverUpdatedAt: current.updatedAt,
  });
}

// Compare after converting Mobiledoc but before expanding caption URLs.
// A root-relative link differs from the saved absolute link. A different
// primary tag or byline is also an edit, even with the same set of IDs.
function repeatsSavedFields(input: PostInput, existing: Post) {
  return Object.keys(input).every((field) => {
    if (field === "tags" || field === "authors") {
      const refs = input[field];
      const saved = existing[field];
      return (
        refs?.length === saved.length &&
        refs.every(
          (ref, i) => "id" in ref && ref.id === saved[i].id && Object.keys(ref).length === 1,
        )
      );
    }
    return (
      field === "updated_at" ||
      ((field === "title" ||
        field === "slug" ||
        field === "lexical" ||
        field === "featured" ||
        field === "status" ||
        field === "visibility") &&
        input[field] === existing[field])
    );
  });
}

function invalidatePreviews(response: Response, uuid: string) {
  const path = "/p/" + uuid + "/";
  response.headers.set(
    "X-Cache-Invalidate",
    [
      path,
      ...["anonymous", "free", "paid"].map((status) => path + "?member_status=" + status),
    ].join(", "),
  );
}

export async function adminPosts(
  request: Request,
  env: StaffEnv,
  staff: AdminIdentity,
  execution: ExecutionContext,
) {
  const { pathname, searchParams, origin } = new URL(request.url);
  // Both editors ask for a post slug. The current record can keep its
  // address, even when it is a page or already has a numeric suffix.
  const suggestion = /^\/ghost\/api\/admin\/slugs\/post\/([^/]+)(?:\/([\w-]+))?\/?$/.exec(pathname);
  if (suggestion && request.method === "GET") {
    const name = segment(suggestion[1]);
    if (!name) return failure(400, "BadRequestError", "Invalid slug name.");
    const slug = await createPostRepository(env.DB).availableSlug(slugify(name), suggestion[2]);
    return respond(200, { slugs: [{ slug }] });
  }
  const match =
    /^\/ghost\/api\/admin\/(posts|pages)(?:\/(?:slug\/([^/]+)|([a-z0-9_-]+)))?\/?$/.exec(pathname);
  if (!match && !/^\/ghost\/api\/admin\/tags(?:\/|$)/.test(pathname)) return;
  if (!match)
    return adminTags(request, env, staff, (before, saved) =>
      execution.waitUntil(notifyTagChange(env, before, saved)),
    );
  const resource = match[1] === "pages" ? "pages" : "posts";
  const type = resource === "pages" ? "page" : "post";
  const repo = createPostRepository(env.DB, type);
  const [, , bySlug, id] = match;
  if (bySlug && request.method !== "GET") return missingRecord(type);
  // A different tab can change the session after the editor checks users/me.
  // This precondition can only refuse an edit. Permissions still use the
  // identity authenticated for this request.
  if (type === "post" && id && request.method === "PUT") {
    const expected = request.headers.get("X-Ghostflare-Draft-Writer");
    if (expected !== null && (staff.role === "Admin Integration" || expected !== staff.id))
      return failure(
        403,
        "NoPermissionError",
        "Sign in as the original writer before retrying this save.",
        {
          code: "DRAFT_WRITER_CHANGED",
        },
      );
  }
  const existing = bySlug
    ? await repo.findBySlug(segment(bySlug))
    : id
      ? await repo.findById(id)
      : null;
  if ((id || bySlug) && !existing)
    return missingRecord(type, type === "post" && request.method === "PUT" ? "edit" : "read");
  const formats = searchParams.get("formats")?.toLowerCase().split(",") ?? ["mobiledoc", "lexical"];
  async function show(post: Post) {
    const writers = await adminWriters(env, origin, [post]);
    const newsletters = await postNewsletters(env, type === "post" ? [post] : []);
    return respond(200, {
      [resource]: [
        serialize(post, origin, writers, formats, await listTiers(env.DB, true), newsletters),
      ],
    });
  }
  async function concurrentEdit(input: PostInput) {
    const winner = await repo.findById(id);
    return winner ? editCollision(input, winner) : collision();
  }
  if (request.method === "DELETE" && existing) {
    const blocked = postPermission(staff, resource, existing);
    if (blocked) return blocked;
    if (!(await repo.remove(id, existing.updatedAt))) return collision();
    if (type === "post" && env.WEBHOOK_ORIGINS)
      execution.waitUntil(notifyPostChange(env, existing, null));
    const response = respond(204, null);
    response.headers.set("X-Cache-Invalidate", existing.status === "published" ? "/*" : "");
    return response;
  }
  if (request.method === "GET") {
    if (existing) {
      const include =
        id && type === "post" && existing.status === "draft"
          ? revisionInclude(searchParams)
          : undefined;
      if (!include) return show(existing);
      // An explicit revision include replaces the default relations. In
      // particular, never return a byline as a substitute for a saved writer.
      const newsletters = await postNewsletters(env, [existing]);
      const detail = serialize(existing, origin, new Map(), formats, [], newsletters);
      return draftRevisionResponse(env, origin, existing, detail, include);
    }
    const options = listingOptions(searchParams, resource, "admin");
    if (options instanceof Response) return options;
    const { page, limit, query, include, fields } = options;
    const excerpt = fields?.includes("excerpt");
    try {
      const { rows, total } = await repo.listAdmin(page, limit, {
        formats: excerpt ? [...options.formats, "plaintext"] : options.formats,
        query,
      });
      const [directory, writers, newsletters] = await Promise.all([
        include.includes("tiers") && (!fields || fields.includes("visibility"))
          ? listTiers(env.DB, true)
          : [],
        include.includes("authors")
          ? adminWriters(env, origin, rows, include.includes("authors.roles"))
          : new Map(),
        postNewsletters(env, type === "post" ? rows : []),
      ]);
      return respond(200, {
        [resource]: rows.map((row) => {
          const data = serialize(row, origin, writers, options.formats, directory, newsletters);
          return projectListing({ ...data, comment_id: row.id }, options);
        }),
        meta: { pagination: listingPagination(page, limit, total) },
      });
    } catch (error) {
      return listingError(resource, error);
    }
  }
  if (request.method !== (existing ? "PUT" : "POST")) return missingRecord(type);
  const payload = await readBody(request, 50 * 1024 * 1024);
  if (payload instanceof Response) return payload;
  const source = searchParams.get("source");
  const error = postSchemaError(payload, type, !!existing, source);
  if (error) return error;
  const parsed = bodies[resource].safeParse(payload);
  if (!parsed.success) return failure(422, "ValidationError", `Invalid ${type}.`);
  let [input] = "pages" in parsed.data ? parsed.data.pages : parsed.data.posts;
  const blocked = postPermission(staff, resource, existing, input);
  if (blocked) return blocked;
  if (source !== null && source !== "html")
    return type === "post"
      ? invalidPost(type, !!existing, "Validation (AllowedValues) failed for source")
      : failure(422, "ValidationError", "Only plain HTML paragraphs are supported.");
  if (type === "page" && input.html && !input.lexical && !input.mobiledoc && !source)
    return failure(
      422,
      "ValidationError",
      "Use Lexical or supply plain paragraphs with source=html.",
    );
  // Clients can keep source=html on an edit that supplies only metadata.
  if (source && input.html) {
    const converted = lexicalFromHtml(input.html);
    if (!converted)
      return failure(422, "ValidationError", "Only plain HTML paragraphs are supported.");
    input.lexical = converted;
  }
  // Ghost resolves both sources before comparing revisions. A changed HTML
  // conversion wins, otherwise a supplied Mobiledoc replaces stored Lexical.
  if (input.mobiledoc && (!input.lexical || input.lexical === existing?.lexical)) {
    try {
      input.lexical = lexicalFromMobiledoc(input.mobiledoc);
      if (!input.lexical) return emptyLexicalError(type, !!existing);
    } catch {
      return invalidPost(type, !!existing, "Invalid mobiledoc structure.", {
        help: "https://docs.ghost.org/publishing/",
      });
    }
  }
  // Only Lexical participates in collision checks. A client can also
  // send back the generated HTML from its last read.
  delete input.html;
  delete input.mobiledoc;
  // Ghost parses the literal "false" as a boolean. Other nonempty strings
  // (including "0") and arrays of repeated options are truthy.
  const enabled = (key: string) => {
    const values = searchParams.getAll(key);
    return values.length > 1 || (!!values[0] && values[0] !== "false");
  };
  const forceRender = enabled("force_rerender");
  if (
    existing &&
    (!input.updated_at || Date.parse(input.updated_at) !== Date.parse(existing.updatedAt))
  ) {
    const retry =
      repeatsSavedFields(input, existing) &&
      !searchParams.has("newsletter") &&
      !searchParams.has("email_segment");
    if (retry && !forceRender && input.updated_at) {
      const response = await show(existing);
      if (existing.status === "draft") invalidatePreviews(response, existing.uuid);
      return response;
    }
    // Ghost can refresh derived HTML on an unchanged retry. Render from the
    // winning row and discard the stale payload, including relation IDs.
    if (
      !forceRender ||
      !retry ||
      !z.iso.datetime({ offset: true }).safeParse(input.updated_at).success
    )
      return editCollision(input, existing);
    input = { updated_at: existing.updatedAt };
  }
  const newsletter = await publicationEmail(env, searchParams, existing, input.status);
  if (newsletter instanceof Response) return newsletter;
  if (!resolveSharingUrls(input, origin))
    return failure(422, "ValidationError", "Invalid canonical or sharing image URL.");
  if (input.feature_image && !isUploadedImage(input.feature_image, origin))
    return failure(422, "ValidationError", "Select an image uploaded to this publication.");
  const publishedAt = publicationDate(input, existing, type);
  if (publishedAt instanceof Response) return publishedAt;
  // Ghost ignores secondary author changes submitted by Authors or
  // Contributors after checking that the saved primary author is unchanged.
  let authorIds: string[] | undefined;
  if (input.authors && staff.role !== "Contributor" && staff.role !== "Author") {
    if (!input.authors.length)
      return failure(
        422,
        "ValidationError",
        "Validation error, cannot " + (existing ? "edit " : "save ") + type + ".",
        { context: "At least one author is required." },
      );
    authorIds = await createAuthorRepository(env.DB).resolve(input.authors);
  }
  const title = (input.title ?? existing?.title)?.trim() || "(Untitled)";
  // A current draft save can still be due for a recovery snapshot. Keep
  // explicit revision requests and relation changes on the regular path.
  const repeatedDraft =
    existing?.status === "draft" &&
    input.lexical === existing.lexical &&
    !forceRender &&
    !enabled("save_revision") &&
    !input.tags &&
    !input.authors &&
    repeatsSavedFields(input, existing);
  // A resubmitted site path can be a real body edit even if it resolves
  // to the same saved URL. Compare before expanding card destinations.
  const submitted =
    input.lexical === null ? blankDocument : (input.lexical ?? existing?.lexical ?? blankDocument);
  const unchanged = submitted === existing?.lexical;
  const { lexical, rendering } = unchanged
    ? { lexical: submitted, rendering: submitted }
    : resolveCardUrls(submitted, origin);
  // Even email-only cards count toward the D1 row limit. Reject oversized
  // documents before parsing nested HTML. D1 checks the complete row on write.
  if (lexical.length > 1_999_900 || new TextEncoder().encode(lexical).length > 1_999_900)
    return failure(422, "ValidationError", "This post exceeds the current storage limit.");
  let html: string;
  try {
    // The stored web body may predate this renderer. A metadata edit or an
    // exact resubmission must not rewrite it. Email renders independently.
    html = existing && unchanged && !forceRender ? existing.html : renderLexical(rendering, origin);
  } catch {
    return invalidPost(type, !!existing, "Invalid lexical structure.", {
      property: "lexical",
      help: "https://docs.ghost.org/publishing/",
    });
  }
  const titleChanged = existing && title !== existing.title;
  // Only the editor proposes a new address for a renamed draft. A client
  // that omits the slug keeps the saved value, including any suffix.
  const requested = input.slug || existing?.slug || title;
  const slug =
    requested === existing?.slug
      ? requested
      : await repo.availableSlug(slugify(requested), titleChanged ? existing.id : null);
  // Apply Post.defaults only on insert, after checking the writer's own
  // fields. An untouched draft must use the policy at save time.
  let visibility = input.visibility ?? existing?.visibility;
  let selection = input.tiers;
  if (!existing && (!visibility || (visibility === "tiers" && !selection))) {
    const site = await defaultPostAccess(env.DB);
    const defaults = readDefaultAccess(
      site?.default_content_visibility,
      site?.default_content_visibility_tiers,
    );
    if (!defaults)
      return failure(
        500,
        "InternalServerError",
        "Internal server error, cannot save " + type + ".",
        {
          context: "An unexpected error occurred, please try again.",
          code: "UNEXPECTED_ERROR",
        },
      );
    visibility ??= defaults.visibility;
    if (defaults.visibility === "tiers") selection ??= defaults.tiers;
  }
  const tiers = visibility === "tiers" ? selection?.map((tier) => tier.id) : undefined;
  // Authors may round-trip the existing audience but cannot change its
  // membership by repeating an ID or omitting one of the saved tiers.
  if (staff.role === "Author" && tiers && existing) {
    const requested = new Set(tiers);
    if (
      requested.size !== existing.tiers.length ||
      existing.tiers.some((tier) => !requested.has(tier.id))
    )
      return forbidden("edit", resource, "posts");
  }
  const fields = {
    title,
    status: input.status,
    publishedAt,
    authorIds,
    // Post.permissible excludes this relation from Contributor writes.
    tags: staff.role === "Contributor" ? undefined : input.tags,
    slug,
    visibility,
    tiers,
    featured: input.featured,
    ...sharingFields(input),
    email_subject: type === "post" ? input.email_subject : undefined,
    custom_excerpt: input.custom_excerpt,
    showTitleAndFeatureImage: type === "page" ? input.show_title_and_feature_image : undefined,
    featureImage: input.feature_image === "" ? null : input.feature_image,
    featureImageAlt: input.feature_image_alt === "" ? null : input.feature_image_alt,
  };
  try {
    // Integrations have no staff account. Ghost uses the publication owner
    // for the default byline, without inheriting any owner permissions.
    const writerId =
      staff.role === "Admin Integration"
        ? await createAuthorRepository(env.DB).ownerId()
        : staff.id;
    if (existing && repeatedDraft) {
      if (!(await confirmDraftSave(env.DB, existing, writerId))) return concurrentEdit(input);
      const response = await show(existing);
      invalidatePreviews(response, existing.uuid);
      return response;
    }
    const saved = existing
      ? await repo.edit(id, existing.updatedAt, {
          ...fields,
          // Re-encoding an unchanged legacy body would look like an edit
          // to the trigger that compares stored revision snapshots.
          ...(lexical === existing.lexical && html === existing.html
            ? { lexical: undefined, html: undefined }
            : { lexical, html }),
          revisionAuthorId: writerId,
          newsletter,
          publisherId: writerId,
        })
      : await repo.create(
          {
            ...fields,
            lexical,
            html,
            authorId: authorIds?.[0] ?? writerId,
            revisionAuthorId: writerId,
            // Ghost's generateId supplies the public tie-break for posts
            // published in the same second. Preview UUIDs stay independent.
            id: ObjectId().toHexString(),
          },
          input.status === "published" ? writerId : undefined,
        );
    if (!saved) return concurrentEdit(input);
    if (type === "post" && env.WEBHOOK_ORIGINS)
      execution.waitUntil(notifyPostChange(env, existing, saved, input.tiers !== undefined));
    if (
      type === "post" &&
      existing &&
      existing.status !== "published" &&
      saved.status === "published"
    )
      await afterPublication(env, saved.id, !!newsletter);
    const newsletters = await postNewsletters(env, type === "post" ? [saved] : []);
    const writers = await adminWriters(env, origin, [saved]);
    const response = respond(existing ? 200 : 201, {
      [resource]: [
        serialize(saved, origin, writers, formats, await listTiers(env.DB, true), newsletters),
      ],
    });
    if (!existing)
      response.headers.set(
        "Location",
        origin + "/ghost/api/admin/" + resource + "/" + saved.id + "/",
      );
    if (saved.status === "published" || existing?.status === "published")
      response.headers.set("X-Cache-Invalidate", "/*");
    else if (existing) invalidatePreviews(response, saved.uuid);
    return response;
  } catch (error) {
    if (error instanceof TierInputError)
      return failure(
        422,
        "ValidationError",
        "Validation error, cannot " + (existing ? "edit " : "save ") + type + ".",
        { context: "Value in [products.name] cannot be blank. products.name" },
      );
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
