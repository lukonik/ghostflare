import { isRestrictedAdminOrderField } from "@ghostflare/database";
import { authorPostCount, listRoles, user } from "@ghostflare/database/staff";
import { and, asc, count, desc, eq, exists, getTableColumns, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { adminListFields, listingPageAndOrder, listingPagination } from "../posts/listing";
import { failure, forbidden, readBody, respond } from "./http";
import { invitations } from "./invites";
import { profile, staffSlug } from "./owner";
import { canAssign, type Roles, type AdminIdentity, type StaffIdentity } from "./roles";
import type { StaffContext } from "./staff";

type Person = typeof user.$inferSelect;

export function serializeStaff(person: Person, origin: string, roles?: Roles) {
  const record = profile(person, origin);
  if (!roles) return record;
  return { ...record, roles: roles.filter((role) => role.name === person.role) };
}

const text = (length: number) =>
  z
    .string()
    .refine((value) => Array.from(value).length <= length)
    .nullish();
const webUrl = z
  .url({ protocol: /^https?$/ })
  .max(2000)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password;
  });
const imageUrl = z
  .union([
    z.literal(""),
    webUrl,
    z
      .string()
      .max(2000)
      .regex(/^\/content\/images\/[^\s\\]+$/),
  ])
  .nullish();
export const staffWebsite = z
  .string()
  .trim()
  .transform((value) => {
    // A dotted hostname before a numeric port can look like a URI scheme.
    if (!value) return value;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) return "http://" + value;
    const host = value.match(/^([^:]+):\d+(?:\/|$)/)?.[1];
    return host && z.regexes.domain.test(host) ? "http://" + value : value;
  })
  .pipe(z.union([z.literal(""), webUrl]))
  .nullish();
const profileFields = z.object({
  name: z.string().trim().min(1).max(191).optional(),
  slug: z.string().max(191).optional(),
  profile_image: imageUrl,
  cover_image: imageUrl,
  bio: text(250),
  location: text(150),
  website: staffWebsite,
  facebook: text(2000),
  twitter: text(2000),
  threads: text(191),
  bluesky: text(191),
  mastodon: text(191),
  tiktok: text(191),
  youtube: text(191),
  instagram: text(191),
  linkedin: text(191),
  meta_title: text(300),
  meta_description: text(500),
});

async function profileSlug(ctx: StaffContext, target: Person, input: string) {
  const normalized =
    input
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 185)
      .replace(/^-|-$/g, "") || staffSlug(target.name);
  const base = ["ghost", "rss", "amp"].includes(normalized) ? normalized + "-user" : normalized;
  const staff = await ctx.db.select({ id: user.id, name: user.name, slug: user.slug }).from(user);
  const taken = new Set(
    staff
      .filter((person) => person.id !== target.id)
      .map((person) => person.slug ?? staffSlug(person.name)),
  );
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = base + "-" + i;
  return slug;
}

const notificationChoice = z.literal([true, false, 0, 1, "", "true", "false", "0", "1"]);
const editBody = z.object({
  users: z
    .array(
      profileFields.extend({
        id: z.string().optional(),
        status: z.string().optional(),
        comment_notifications: z.unknown().optional(),
        recommendation_notifications: z.unknown().optional(),
        roles: z.array(z.union([z.string(), z.object({ id: z.string() })])).optional(),
      }),
    )
    .length(1),
});

async function editUser(ctx: StaffContext, actor: StaffIdentity, target: Person, roles: Roles) {
  const input = await readBody(ctx.request);
  if (input instanceof Response) return input;
  const parsed = editBody.safeParse(input);
  const invalid = (context: string) =>
    failure(422, "ValidationError", "Validation error, cannot edit user.", { context });
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[2];
    if (field === "website")
      return invalid("Validation (isEmptyOrURL) failed for website users.website");
    if (field === "name") return invalid("Value in [users.name] cannot be blank.");
    if (field === "bio" || field === "location") {
      return invalid(
        `Value in [users.${field}] exceeds maximum length of ${field === "bio" ? 250 : 150} characters. users.${field}`,
      );
    }
    return invalid(
      field === "roles" ? "Invalid role assigned to the user" : "Invalid user profile.",
    );
  }
  const [data] = parsed.data.users;
  if (data.id && data.id !== target.id)
    return failure(400, "BadRequestError", "Mismatched user ID.");
  // Role assignment cannot acknowledge a suspension while leaving the
  // account active. Ghost Admin may echo an unchanged status on save.
  if (data.status !== undefined && data.status !== target.status)
    return invalid("Staff status changes are not supported.");
  if (data.roles && data.roles.length > 1)
    return invalid("Only one role per user is supported at the moment.");
  const assigned = data.roles?.[0];
  const roleId = typeof assigned === "string" ? assigned : assigned?.id;
  const role = roles.find(
    (role) => role.id === roleId || (role.name !== "Owner" && role.name === roleId),
  );
  const refuse = () => forbidden("edit", "users");
  // A self edit may echo an unchanged role. A different target must pass
  // both checks, even if the role to assign is the actor's own role.
  if (target.id === actor.id) {
    if (assigned && (role?.id !== roleId || role?.name !== actor.role)) return refuse();
  } else {
    if (!canAssign(actor.role, target.role)) return refuse();
    if (assigned) {
      if (!role)
        return invalid(
          "Role should be an existing role id or a role name Invalid role assigned to the user",
        );
      if (role.name === "Owner" && actor.role === "Owner")
        return invalid("This method does not support assigning the owner role");
      if (!canAssign(actor.role, role.name)) return refuse();
    }
  }
  const {
    profile_image,
    comment_notifications,
    recommendation_notifications,
    id: _id,
    status: _status,
    roles: _roles,
    ...fields
  } = data;
  // A role and profile submitted together must succeed or fail together.
  const patch: Partial<Person> = fields;
  const absolute = (value: string | null) => (value?.startsWith("/") ? ctx.origin + value : value);
  if (profile_image !== undefined) patch.image = absolute(profile_image);
  if (fields.cover_image !== undefined) patch.cover_image = absolute(fields.cover_image);
  if (fields.slug !== undefined) patch.slug = await profileSlug(ctx, target, fields.slug);
  else if (fields.name !== undefined && !target.slug) patch.slug = staffSlug(target.name);
  // Keep unchanged columns out of UPDATE OF triggers. Role changes alone
  // do not affect public profiles or anonymous cache entries.
  for (const key of Object.keys(patch) as (keyof Person)[]) {
    if (patch[key] === target[key]) delete patch[key];
  }
  const invalidate = Object.keys(patch).length > 0;
  // Ghost validates the scalar's spelling, then converts the original value
  // to a Boolean. Even "false" and "0" are truthy. Null fails its NOT NULL
  // constraint. Preserve that refusal without exposing database diagnostics.
  for (const key of ["comment_notifications", "recommendation_notifications"] as const) {
    if (data[key] === undefined || data[key] === null) continue;
    const value = notificationChoice.safeParse(data[key]);
    if (!value.success)
      return invalid(`Value in [users.${key}] must be one of true, false, 0 or 1. users.${key}`);
    if (Boolean(value.data) !== target[key]) patch[key] = Boolean(value.data);
  }
  if (comment_notifications === null || recommendation_notifications === null)
    return failure(500, "InternalServerError", "Could not save user.");
  if (assigned && role && role.name !== target.role) patch.role = role.name;
  if (!Object.keys(patch).length) return { person: target, invalidate };
  const editor = alias(user, "editor");
  try {
    const [updated] = await ctx.db
      .update(user)
      .set({ ...patch, updatedAt: new Date() })
      .where(
        and(
          eq(user.id, target.id),
          eq(user.role, target.role),
          exists(
            ctx.db
              .select()
              .from(editor)
              .where(
                and(
                  eq(editor.id, actor.id),
                  eq(editor.role, actor.role),
                  eq(editor.status, "active"),
                ),
              ),
          ),
        ),
      )
      .returning();
    return updated ? { person: updated, invalidate } : refuse();
  } catch (error) {
    if (error instanceof Error && String(error.cause).includes("staff_user.slug"))
      return invalid("Choose another slug.");
    return failure(500, "InternalServerError", "Could not save user.");
  }
}

async function users(
  ctx: StaffContext,
  actor: AdminIdentity,
  roles: Roles,
  id?: string,
  field?: string,
) {
  const { request, db, origin } = ctx;
  const params = new URL(request.url).searchParams;
  const include = params.get("include")?.split(",");
  const includeRoles = include?.includes("roles") || include?.includes("roles.permissions");
  const counts = include?.includes("count.posts");
  const record = (person: Person & { postCount?: number }) => ({
    ...serializeStaff(person, origin, includeRoles ? roles : undefined),
    ...(counts && person.postCount !== undefined ? { count: { posts: person.postCount } } : {}),
  });
  if (id) {
    let value;
    try {
      value = decodeURIComponent(id);
    } catch {
      return failure(400, "BadRequestError", "Invalid user identifier.");
    }
    const match =
      field === "email"
        ? eq(user.email, value)
        : field === "slug"
          ? eq(user.slug, value)
          : eq(
              user.id,
              value === "me" ? (actor.role === "Admin Integration" ? "" : actor.id) : value,
            );
    let person = await db.select().from(user).where(match).get();
    if (!person && field === "slug") {
      // Owners set up before the invitations migration have a derived slug.
      const legacy = await db.select().from(user).where(isNull(user.slug)).get();
      if (legacy && staffSlug(legacy.name) === value) person = legacy;
    }
    if (!person)
      return failure(404, "NotFoundError", "Resource not found error, cannot read user.", {
        context: "User not found.",
      });
    let invalidate = false;
    if (request.method === "PUT" && !field) {
      if (actor.role === "Admin Integration") return forbidden("edit", "users");
      const updated = await editUser(ctx, actor, person, roles);
      if (updated instanceof Response) return updated;
      person = updated.person;
      invalidate = updated.invalidate;
    } else if (request.method !== "GET") return;
    const count = counts
      ? await db
          .select({ postCount: authorPostCount() })
          .from(user)
          .where(eq(user.id, person.id))
          .get()
      : undefined;
    const response = respond(200, { users: [record({ ...person, ...count })] });
    if (invalidate) response.headers.set("X-Cache-Invalidate", "/*");
    return response;
  }
  if (request.method !== "GET") return;
  const options = listingPageAndOrder(params, "users");
  if (options instanceof Response) return options;
  const fields = adminListFields(params, "users");
  if (fields instanceof Response) return fields;
  const { page, limit, order } = options;
  if (
    order?.split(",").some((clause) => isRestrictedAdminOrderField(clause.trim().split(/\s+/)[0]))
  ) {
    return failure(400, "BadRequestError", "Request not understood error, cannot list users.", {
      context: "Restricted fields cannot be used in order.",
    });
  }
  const filter = params.get("filter");
  const byRole = filter?.match(/^roles\.name:['"]?([^'"]+)['"]?$/);
  const where = byRole ? eq(user.role, byRole[1]) : undefined;
  const byCount = /^count\.posts desc(?:,\s*name asc)?$/i.test(order ?? "");
  const byName = order?.trim().match(/^(?:users\.)?name\s+(asc|desc)$/i);
  const sort = byName
    ? [byName[1].toLowerCase() === "desc" ? desc(user.name) : asc(user.name)]
    : [byCount ? desc(authorPostCount()) : desc(user.lastSeen), asc(user.name)];
  const [rows, [summary]] = await db.batch([
    db
      .select({ ...getTableColumns(user), ...(counts ? { postCount: authorPostCount() } : {}) })
      .from(user)
      .where(where)
      .orderBy(...sort, desc(user.createdAt), asc(user.id))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ total: count() }).from(user).where(where),
  ]);
  const users = rows.map((row) => {
    // Ghost narrows scalar attributes (including counts) before serializing
    // the requested roles relation. Project only the authorized profile.
    const profile = record(row);
    if (!fields) return profile;
    return Object.fromEntries(
      Object.entries(profile).filter(([key]) => key === "roles" || fields.includes(key)),
    );
  });
  return respond(200, {
    users,
    meta: { pagination: listingPagination(page, limit, summary.total) },
  });
}

export async function directory(ctx: StaffContext, actor: AdminIdentity, path: string) {
  const roles = await listRoles(ctx.env.DB);
  if (path === "/ghost/api/admin/roles" && ctx.request.method === "GET") {
    const permissions = new URL(ctx.request.url).searchParams.get("permissions");
    if (permissions && permissions !== "assign")
      return failure(422, "ValidationError", "Validation error, cannot list roles.", {
        context: "Validation (AllowedValues) failed for permissions",
      });
    return respond(200, {
      roles:
        permissions === "assign"
          ? roles.filter((role) =>
              actor.role === "Admin Integration"
                ? role.name !== "Owner"
                : canAssign(actor.role, role.name),
            )
          : roles,
    });
  }
  const invites = path.match(/^\/ghost\/api\/admin\/invites(?:\/([^/]+))?$/);
  if (invites) return invitations(ctx, actor, roles, invites[1]);
  const staff = path.match(/^\/ghost\/api\/admin\/users(?:\/(?:(slug|email)\/)?([^/]+))?$/);
  if (staff) return users(ctx, actor, roles, staff[2], staff[1]);
}
