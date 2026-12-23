import {
  acceptStaffInvite,
  invite,
  publication,
  reserveStaffInvite,
  siteTitle,
  user,
} from "@ghostflare/database/staff";
import { generateRandomString, makeSignature } from "better-auth/crypto";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { failure, forbidden, readBody, respond, staffPage } from "./http";
import { sendStaffMail } from "./mail";
import { passwordError, staffSlug } from "./owner";
import { canAssign, type Roles, type AdminIdentity } from "./roles";
import type { StaffContext } from "./staff";

const lifetime = 7 * 24 * 60 * 60 * 1000;
const invitationDigest = (ctx: StaffContext, token: string) =>
  makeSignature("staff-invite:" + token, ctx.env.BETTER_AUTH_SECRET);
const missing = () => failure(404, "NotFoundError", "Invite not found.");
const emailAddress = z.email().max(191).toLowerCase();

function serialize(row: typeof invite.$inferSelect, roles: Roles) {
  return {
    id: row.id,
    role_id: roles.find((role) => role.name === row.role)?.id,
    status: row.status,
    email: row.email,
    expires: row.expires,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

const addBody = z.object({
  invites: z
    .array(z.object({ email: z.string().trim(), role_id: z.string().optional() }))
    .length(1),
});

async function add(ctx: StaffContext, actor: AdminIdentity, roles: Roles) {
  const input = await readBody(ctx.request);
  if (input instanceof Response) return input;
  const parsed = addBody.safeParse(input);
  const message = "Validation error, cannot save invite.";
  if (!parsed.success || !parsed.data.invites[0].role_id) {
    const key = parsed.success ? "role_id" : "email";
    return failure(422, "ValidationError", message, {
      context: `Validation (FieldIsRequired) failed for ["${key}"]`,
    });
  }
  const [data] = parsed.data.invites;
  const address = emailAddress.safeParse(data.email);
  if (!address.success) {
    return failure(422, "ValidationError", message, {
      context: "Validation (isEmail) failed for email invites.email",
    });
  }
  const email = address.data;
  if (await ctx.db.select({ id: user.id }).from(user).where(eq(user.email, email)).get()) {
    return failure(422, "ValidationError", message, {
      context: "User is already registered.",
      code: "USER_ALREADY_REGISTERED",
      property: "email",
    });
  }
  const role = roles.find((role) => role.id === data.role_id);
  if (!role)
    return failure(404, "NotFoundError", "Resource not found error, cannot save invite.", {
      context: "Role not found",
    });
  // Invite.permissible is narrower than roles?permissions=assign for keys.
  const allowed =
    actor.role === "Admin Integration"
      ? ["Editor", "Super Editor", "Author", "Contributor"].includes(role.name)
      : canAssign(actor.role, role.name);
  if (!allowed) return forbidden("add", "invites");

  // Ghost Admin decodes the second field for its email preview. Only the digest
  // is kept in D1. An atomic replacement invalidates any earlier link immediately.
  const expires = Date.now() + lifetime;
  const token = btoa(`${expires}|${email}|${generateRandomString(44)}`)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  const pending = {
    id: crypto.randomUUID().replaceAll("-", "").slice(0, 24),
    email,
    role: role.name,
    expires,
    digest: await invitationDigest(ctx, token),
  };
  if (!(await reserveStaffInvite(ctx.env.DB, actor, pending))) return forbidden("add", "invites");

  const title = await siteTitle(ctx.env.DB);
  const subject =
    actor.role === "Admin Integration"
      ? `You have been invited to join ${title}`
      : `${actor.name} has invited you to join ${title}`;
  const sent = await sendStaffMail(ctx, {
    to: email,
    replyTo:
      actor.role === "Admin Integration" ? `ghost@${new URL(ctx.origin).hostname}` : actor.email,
    subject,
    text: `${subject}.\n\nAccept your invitation: ${ctx.origin}/ghost/signup/${token}/\n\nThis invitation expires in one week.`,
  });
  if (!sent) {
    return failure(
      500,
      "EmailError",
      "Error sending email: Failed to send email. Please check your email settings and resend the invitation.",
    );
  }
  // Do not mark a newer replacement as sent when an earlier delivery completes.
  const [row] = await ctx.db
    .update(invite)
    .set({ status: "sent", updatedAt: new Date() })
    .where(eq(invite.id, pending.id))
    .returning();
  if (!row) return missing();
  const result = respond(201, { invites: [serialize(row, roles)] });
  result.headers.set("Location", `${ctx.origin}/ghost/api/admin/invites/${row.id}/`);
  return result;
}

export async function invitations(
  ctx: StaffContext,
  actor: AdminIdentity,
  roles: Roles,
  id?: string,
) {
  const { method } = ctx.request;
  if (method === "POST" && !id) return add(ctx, actor, roles);
  const action = method === "DELETE" ? "destroy" : id ? "read" : "browse";
  if (actor.role === "Admin Integration" || actor.role === "Author" || actor.role === "Contributor")
    return forbidden(action, "invites");
  if (method === "DELETE" && id) {
    const [deleted] = await ctx.db
      .delete(invite)
      .where(eq(invite.id, id))
      .returning({ id: invite.id });
    if (!deleted)
      return failure(404, "NotFoundError", "Resource not found error, cannot delete invite.", {
        context: "Resource could not be found.",
      });
    return respond(204, null);
  }
  if (method !== "GET") return;
  if (id) {
    const row = await ctx.db.select().from(invite).where(eq(invite.id, id)).get();
    if (!row)
      return failure(404, "NotFoundError", "Resource not found error, cannot read invite.", {
        context: "Invite not found.",
      });
    return respond(200, { invites: [serialize(row, roles)] });
  }
  const { limit, offset, meta } = staffPage(ctx.request);
  const [rows, [summary]] = await ctx.db.batch([
    ctx.db.select().from(invite).orderBy(invite.createdAt, invite.id).limit(limit).offset(offset),
    ctx.db.select({ total: count() }).from(invite),
  ]);
  return respond(200, {
    invites: rows.map((row) => serialize(row, roles)),
    meta: meta(summary.total),
  });
}

const acceptBody = z.object({
  invitation: z
    .array(
      z.object({
        token: z.string().optional(),
        name: z.string().trim().optional(),
        password: z.string().optional(),
      }),
    )
    .length(1),
});

export async function invitation(ctx: StaffContext) {
  const { db, request } = ctx;
  const site = await db.select({ title: publication.title }).from(publication).get();
  if (!site)
    return failure(403, "NoPermissionError", "Setup must be completed before making this request.");
  if (request.method === "GET") {
    const email = emailAddress.safeParse(new URL(request.url).searchParams.get("email"));
    if (!email.success)
      return failure(400, "BadRequestError", "The server did not receive a valid email");
    const row = await db
      .select({ id: invite.id })
      .from(invite)
      .where(and(eq(invite.email, email.data), eq(invite.status, "sent")))
      .get();
    return respond(200, { invitation: [{ valid: !!row }] });
  }
  const input = await readBody(request);
  if (input instanceof Response) return input;
  const body = acceptBody.safeParse(input);
  if (!body.success) return failure(400, "BadRequestError", "Invalid invitation data.");
  const [{ token, password, name }] = body.data.invitation;
  if (!token) return failure(422, "ValidationError", "No token provided.");
  if (!password) return failure(422, "ValidationError", "No password provided.");
  if (!name) return failure(422, "ValidationError", "No name provided.");
  if (name.length > 191) return failure(422, "ValidationError", "Name is too long.");
  const digest = await invitationDigest(ctx, token);
  const row = await db
    .select()
    .from(invite)
    .where(and(eq(invite.digest, digest), eq(invite.status, "sent")))
    .get();
  if (!row) return missing();
  if (row.expires < Date.now()) return failure(404, "NotFoundError", "Invite is expired.");
  // The invitation, never a submitted email or role, determines this identity.
  const problem = passwordError(password, row.email, site.title, new URL(ctx.origin).host);
  if (problem) return failure(422, "ValidationError", problem);
  const passwordHash = await (await ctx.auth.$context).password.hash(password);
  const staff = await db.select({ name: user.name, slug: user.slug }).from(user);
  const slug = staffSlug(name, new Set(staff.map((u) => u.slug ?? staffSlug(u.name))));
  const created = await acceptStaffInvite(ctx.env.DB, digest, {
    name,
    slug,
    passwordHash,
  });
  if (!created) return missing();
  return respond(200, { invitation: [{ message: "Invitation accepted." }] });
}
