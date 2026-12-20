import { listRoles, user } from "@ghostflare/database/staff";
import { and, asc, count, desc, eq, exists, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { failure, forbidden, readBody, respond, staffPage } from "./http";
import { invitations } from "./invites";
import { profile, staffSlug } from "./owner";
import { canAssign, type Roles, type StaffIdentity } from "./roles";
import type { StaffContext } from "./staff";

type Person = typeof user.$inferSelect;

function serialize(person: Person, origin: string, roles?: Roles) {
  const record = profile(person, origin);
  if (!roles) return record;
  return { ...record, roles: roles.filter((role) => role.name === person.role) };
}

const editBody = z.object({
  users: z
    .array(
      z.object({
        id: z.string().optional(),
        status: z.string().optional(),
        roles: z.array(z.union([z.string(), z.object({ id: z.string() })])),
      }),
    )
    .length(1),
});

async function editRole(ctx: StaffContext, actor: StaffIdentity, target: Person, roles: Roles) {
  const input = await readBody(ctx.request);
  if (input instanceof Response) return input;
  const parsed = editBody.safeParse(input);
  const invalid = (context: string) =>
    failure(422, "ValidationError", "Validation error, cannot edit user.", { context });
  if (!parsed.success) return invalid("Invalid role assigned to the user");
  const [data] = parsed.data.users;
  if (data.id && data.id !== target.id)
    return failure(400, "BadRequestError", "Mismatched user ID.");
  // Role assignment cannot acknowledge a suspension while leaving the
  // account active. Ghost Admin may echo an unchanged status on save.
  if (data.status !== undefined && data.status !== target.status)
    return invalid("Staff status changes are not supported.");
  if (data.roles.length > 1) return invalid("Only one role per user is supported at the moment.");
  const assigned = data.roles[0];
  const roleId = typeof assigned === "string" ? assigned : assigned?.id;
  const role = roles.find(
    (role) => role.id === roleId || (role.name !== "Owner" && role.name === roleId),
  );
  const refuse = () => forbidden("edit", "users");
  // A self edit may echo an unchanged role. A different target must pass
  // both checks, even if the role to assign is the actor's own role.
  if (target.id === actor.id)
    return !assigned || (role?.id === roleId && role.name === actor.role) ? target : refuse();
  if (!canAssign(actor.role, target.role)) return refuse();
  if (!assigned) return target;
  if (!role)
    return invalid(
      "Role should be an existing role id or a role name Invalid role assigned to the user",
    );
  if (role.name === "Owner" && actor.role === "Owner") {
    return invalid("This method does not support assigning the owner role");
  }
  if (!canAssign(actor.role, role.name)) return refuse();
  const editor = alias(user, "editor");
  const [updated] = await ctx.db
    .update(user)
    .set({ role: role.name, updatedAt: new Date() })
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
  return updated ?? refuse();
}

async function users(
  ctx: StaffContext,
  actor: StaffIdentity,
  roles: Roles,
  id?: string,
  field?: string,
) {
  const { request, db, origin } = ctx;
  const params = new URL(request.url).searchParams;
  const include = params.get("include")?.split(",");
  const includeRoles = include?.includes("roles") || include?.includes("roles.permissions");
  const record = (person: Person) => serialize(person, origin, includeRoles ? roles : undefined);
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
          : eq(user.id, value === "me" ? actor.id : value);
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
    if (request.method === "PUT" && !field) {
      const updated = await editRole(ctx, actor, person, roles);
      if (updated instanceof Response) return updated;
      return respond(200, { users: [record(updated)] });
    }
    if (request.method === "GET") return respond(200, { users: [record(person)] });
    return;
  }
  if (request.method !== "GET") return;
  const { limit, offset, meta } = staffPage(request);
  const filter = params.get("filter");
  const byRole = filter?.match(/^roles\.name:['"]?([^'"]+)['"]?$/);
  const where = byRole ? eq(user.role, byRole[1]) : undefined;
  const [rows, [summary]] = await db.batch([
    db
      .select()
      .from(user)
      .where(where)
      .orderBy(desc(user.lastSeen), asc(user.name), desc(user.createdAt), asc(user.id))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(user).where(where),
  ]);
  return respond(200, { users: rows.map(record), meta: meta(summary.total) });
}

export async function directory(ctx: StaffContext, actor: StaffIdentity, path: string) {
  const roles = await listRoles(ctx.env.DB);
  if (path === "/ghost/api/admin/roles" && ctx.request.method === "GET") {
    const permissions = new URL(ctx.request.url).searchParams.get("permissions");
    if (permissions && permissions !== "assign")
      return failure(422, "ValidationError", "Validation error, cannot list roles.", {
        context: "Validation (AllowedValues) failed for permissions",
      });
    return respond(200, {
      roles:
        permissions === "assign" ? roles.filter((role) => canAssign(actor.role, role.name)) : roles,
    });
  }
  const invites = path.match(/^\/ghost\/api\/admin\/invites(?:\/([^/]+))?$/);
  if (invites) return invitations(ctx, actor, roles, invites[1]);
  const staff = path.match(/^\/ghost\/api\/admin\/users(?:\/(?:(slug|email)\/)?([^/]+))?$/);
  if (staff) return users(ctx, actor, roles, staff[2], staff[1]);
}
