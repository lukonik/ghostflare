import { z } from "zod";
import { setMemberTiers, TierInputError } from "@ghostflare/database";
import { memberSubscriptions } from "../members/subscriptions";
import {
  addAdminMember,
  addNewsletter,
  browseMembers,
  getMember,
  listNewsletters,
  newsletterDirectory,
  revokeMemberSessions,
  setMemberCommenting,
  type MemberProfile,
  type MemberSubscriptionFilter,
} from "@ghostflare/database/members";
import { unsubscribeUrl } from "../members";
import { deliveryEnabled } from "../posts/delivery";
import { failure, forbidden, readBody, respond, staffPage } from "./http";
import { newsletterFilter } from "./newsletter-filter";
import type { AdminIdentity } from "./roles";
import type { StaffContext, StaffEnv } from "./staff";

// The Admin projection uses the active associations, even when the legacy
// member-facing subscribed field is false. Never serialize session records.
function serializeMember(env: StaffEnv, member: MemberProfile) {
  return {
    id: member.id,
    uuid: member.uuid,
    email: member.email,
    name: member.name,
    avatar_image: member.avatar_image,
    created_at: member.created_at,
    updated_at: member.updated_at,
    status: member.status,
    note: null,
    geolocation: null,
    labels: [],
    ...memberSubscriptions(member, true),
    comped: member.status === "comped",
    email_count: 0,
    email_opened_count: 0,
    email_open_rate: null,
    last_seen_at: null,
    enable_comment_notifications: member.enable_comment_notifications,
    enable_updates_and_announcements: member.enable_updates_and_announcements,
    can_comment: member.can_comment,
    commenting: member.commenting,
    email_suppression: member.email_suppression,
    subscribed: member.subscribed,
    newsletters: member.newsletters.map(({ id, name, description, status }) => ({
      id,
      name,
      description,
      status,
    })),
    unsubscribe_url: unsubscribeUrl(env, member.uuid),
  };
}

const newsletter = z.strictObject({
  name: z.string().trim().min(1).max(191),
  description: z.string().max(2000).nullish(),
  subscribe_on_signup: z.boolean().default(true),
});
const newNewsletter = z.object({ newsletters: z.tuple([newsletter]) });

async function directory(ctx: StaffContext, staff: AdminIdentity) {
  const { request, env } = ctx;
  const params = new URL(request.url).searchParams;
  if (request.method === "GET") {
    const page = staffPage(request);
    const include = params.get("include")?.split(",") ?? [];
    const canManage = staff.role === "Owner" || staff.role === "Administrator";
    const counts = (["members", "active_members", "posts"] as const).filter((key) =>
      include.includes("count." + key),
    );
    const order = params.get("order")?.trim().toLowerCase();
    // Restrict the directory before applying any request options.
    const visible =
      counts.length && canManage
        ? await newsletterDirectory(env.DB, order, counts)
        : await listNewsletters(env.DB, canManage, order);
    const status = /^status:(active|archived)$/.exec(params.get("filter") ?? "")?.[1];
    const rows = status ? visible.filter((row) => row.status === status) : visible;
    const { pagination } = page.meta(rows.length);
    if (pagination.page > pagination.pages) pagination.prev = null;

    const fields = new Set(
      params
        .get("fields")
        ?.toLowerCase()
        .split(",")
        .map((key) => key.trim()),
    );
    const selected = rows.slice(page.offset, page.offset + page.limit);
    return respond(200, {
      newsletters: fields.size
        ? selected.map((row) =>
            Object.fromEntries(Object.entries(row).filter(([key]) => fields.has(key))),
          )
        : selected,
      meta: {
        pagination,
        // Only a configured local sender advertises this capability to the editor.
        ...(deliveryEnabled(env) && { newsletter_delivery_enabled: true }),
      },
    });
  }
  if (request.method !== "POST") return;
  if (
    staff.role !== "Owner" &&
    staff.role !== "Administrator" &&
    staff.role !== "Admin Integration"
  )
    return forbidden("add", "newsletters");
  const input = await readBody(request);
  if (input instanceof Response) return input;
  const parsed = newNewsletter.safeParse(input);
  if (!parsed.success || params.has("opt_in_existing"))
    return failure(422, "ValidationError", "Validation error, cannot save newsletter.");
  const { name, description, subscribe_on_signup } = parsed.data.newsletters[0];
  const slug =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") || "newsletter";
  try {
    const result = await addNewsletter(
      env.DB,
      { name, description: description ?? null, subscribe_on_signup, slug },
      staff.id,
    );
    if (!result) return forbidden("add", "newsletters");
    const response = respond(201, { newsletters: [result] });
    response.headers.set("X-Cache-Invalidate", "/*");
    return response;
  } catch (error) {
    if (
      error instanceof Error &&
      /UNIQUE constraint failed: newsletters\.(name|slug)/.test(error.message + String(error.cause))
    )
      return failure(422, "ValidationError", "A newsletter with this name already exists.");
    throw error;
  }
}

// Accept only permanent grants here. Dropping an unfamiliar expiry or
// billing field during parsing could turn a temporary grant into a permanent one.
const grants = z.array(z.strictObject({ id: z.string().min(1), expiry_at: z.null().optional() }));
const add = z.object({
  members: z.tuple([
    z.strictObject({
      email: z.email().toLowerCase(),
      name: z.string().trim().max(191).nullish(),
      tiers: grants.default([]),
      newsletters: z.array(z.object({ id: z.string().min(1) })).optional(),
    }),
  ]),
});
const edit = z.object({
  members: z.tuple([
    z.strictObject({
      id: z.string().optional(),
      email: z.email().toLowerCase().optional(),
      tiers: grants,
    }),
  ]),
});

async function writeMember(ctx: StaffContext, staff: AdminIdentity, id?: string) {
  const { request, env } = ctx;
  const input = await readBody(request);
  if (input instanceof Response) return input;
  const invalid = (context?: string) =>
    failure(
      422,
      "ValidationError",
      id ? "Validation error, cannot edit member." : "Validation error, cannot save member.",
      context ? { context } : {},
    );
  try {
    if (!id) {
      const parsed = add.safeParse(input);
      if (!parsed.success) return invalid();
      const [person] = parsed.data.members;
      const created = await addAdminMember(
        env.DB,
        {
          email: person.email,
          name: person.name ?? null,
          tiers: person.tiers.map((t) => t.id),
          newsletters: person.newsletters?.map((n) => n.id),
        },
        staff.id,
      );
      if (!created) return forbidden("add", "members");
      const response = respond(201, { members: [serializeMember(env, created)] });
      response.headers.set("Location", ctx.origin + "/ghost/api/admin/members/" + created.id + "/");
      return response;
    }
    const parsed = edit.safeParse(input);
    if (!parsed.success) return invalid();
    const [change] = parsed.data.members;
    const current = await getMember(env.DB, id);
    if (!current) return failure(404, "NotFoundError", "Member not found.");
    if (
      (change.id !== undefined && change.id !== id) ||
      (change.email !== undefined && change.email !== current.email)
    )
      return invalid();
    if (
      !(await setMemberTiers(
        env.DB,
        id,
        change.tiers.map((t) => t.id),
        staff.id,
      ))
    )
      return forbidden("edit", "members");
    const saved = await getMember(env.DB, id);
    return saved
      ? respond(200, { members: [serializeMember(env, saved)] })
      : failure(404, "NotFoundError", "Member not found.");
  } catch (error) {
    if (!(error instanceof TierInputError)) throw error;
    if (error.message === "Member already exists")
      return invalid("Attempting to add member with existing email address");
    return failure(400, "BadRequestError", error.message);
  }
}

const disableCommenting = z.object({
  reason: z.string().min(1).max(2000),
  expires_at: z
    .string()
    .refine((date) => Number.isFinite(Date.parse(date)))
    .nullish(),
  hide_comments: z.boolean().optional(),
});

async function commenting(ctx: StaffContext, staff: AdminIdentity, id: string, disable: boolean) {
  const input = await readBody(ctx.request);
  if (input instanceof Response) return input;
  let restriction = null;
  if (disable) {
    const parsed = disableCommenting.safeParse(input);
    if (!parsed.success) {
      const problem = parsed.error.issues[0];
      const property = String(problem.path[0]);
      const message =
        property === "expires_at"
          ? "expires_at must be a valid ISO 8601 date string"
          : property === "hide_comments"
            ? "hide_comments must be a boolean"
            : problem.code === "too_big"
              ? "Reason must be 2000 characters or less"
              : "A reason is required when disabling commenting for a member";
      return failure(422, "ValidationError", message, { property });
    }
    const { reason, hide_comments, expires_at } = parsed.data;
    restriction = {
      reason,
      hide_comments,
      expires_at: expires_at ? new Date(expires_at).toISOString() : null,
    };
  }
  const member = await setMemberCommenting(ctx.env.DB, staff.id, id, restriction);
  if (!member) return failure(404, "NotFoundError", "Member not found.");
  const response = respond(200, { members: [serializeMember(ctx.env, member)] });
  response.headers.set("X-Cache-Invalidate", "/members/");
  return response;
}

function directoryStatus(filter: string | null) {
  if (!filter?.startsWith("status:")) return;
  const term = filter.slice("status:".length);
  const exclude = term.startsWith("-");
  const value = exclude ? term.slice(1) : term;
  if (value === "free" || value === "comped" || value === "paid")
    return { value, exclude } as const;
}

// Admin's grouped subscription filters describe directory rows, not delivery audiences.
function directorySubscription(filter: string | null): MemberSubscriptionFilter | undefined {
  switch (filter) {
    case "(subscribed:true+email_disabled:0)":
      return { value: "subscribed", exclude: false };
    case "(subscribed:false,email_disabled:1)":
      return { value: "subscribed", exclude: true };
    case "(subscribed:false+email_disabled:0)":
      return { value: "unsubscribed", exclude: false };
    case "(subscribed:true,email_disabled:1)":
      return { value: "unsubscribed", exclude: true };
    case "(email_disabled:1)":
      return { value: "email-disabled", exclude: false };
    case "(email_disabled:0)":
      return { value: "email-disabled", exclude: true };
  }
  if (!filter) return;
  const selected = /^\(newsletters\.slug:'([\p{L}\p{N}_-]+)'\+email_disabled:0\)$/u.exec(filter);
  if (selected) return { value: "newsletter", slug: selected[1], exclude: false };
  const excluded = /^\(newsletters\.slug:-'([\p{L}\p{N}_-]+)',email_disabled:1\)$/u.exec(filter);
  if (excluded) return { value: "newsletter", slug: excluded[1], exclude: true };
}

export async function audience(ctx: StaffContext, staff: AdminIdentity, path: string) {
  const canRead = ["Owner", "Administrator", "Super Editor", "Admin Integration"].includes(
    staff.role,
  );
  if (path === "/ghost/api/admin/newsletters") {
    if (staff.role === "Contributor")
      return forbidden(ctx.request.method === "GET" ? "browse" : "add", "newsletters");
    return directory(ctx, staff);
  }

  const sessions = /^\/ghost\/api\/admin\/members\/([^/]*)\/sessions$/.exec(path);
  if (sessions && ctx.request.method === "DELETE") {
    const id = sessions[1];
    if (!id) return failure(404, "NotFoundError", "Resource not found");
    // members.logout validates the ID after authentication, before checking edit access.
    if (!/^(?:[a-f\d]{24}|me)$/i.test(id))
      return failure(422, "ValidationError", "Validation (matches) failed for id", {
        context: "undefined.id",
      });
    const result = canRead ? await revokeMemberSessions(ctx.env.DB, staff.id, id) : "forbidden";
    if (result === "forbidden")
      return failure(403, "NoPermissionError", "You do not have permission to edit members");
    if (result === "missing") return failure(404, "NotFoundError", `Could not find Member ${id}`);
    const response = respond(204, null);
    // Ghost returns the same weak validator for every empty logout result.
    response.headers.set("ETag", 'W/"10-g1uubfFL1aV0eaN2irxKmnjijvU"');
    response.headers.set("Vary", "Origin");
    return response;
  }

  const permission = /^\/ghost\/api\/admin\/members\/([\w-]+)\/commenting\/(enable|disable)$/.exec(
    path,
  );
  if (permission && ctx.request.method === "POST") {
    if (!canRead) return forbidden("edit", "members");
    return commenting(ctx, staff, permission[1], permission[2] === "disable");
  }
  const match = /^\/ghost\/api\/admin\/members(?:\/([\w-]+))?$/.exec(path);
  if (!match) return;
  const id = match[1];
  if (ctx.request.method === (id ? "PUT" : "POST")) {
    if (!canRead) return forbidden(id ? "edit" : "add", "members");
    return writeMember(ctx, staff, id);
  }
  if (ctx.request.method !== "GET") return;
  if (!canRead) return forbidden(id ? "read" : "browse", "members");
  if (id) {
    const member = await getMember(ctx.env.DB, id);
    return member
      ? respond(200, { members: [serializeMember(ctx.env, member)] })
      : failure(404, "NotFoundError", "Member not found.");
  }
  const params = new URL(ctx.request.url).searchParams;
  const filter = params.get("filter");
  const address = filter && /^email:(?:'([^']+)'|([^' ,+]+))$/i.exec(filter);
  const status = directoryStatus(filter);
  const subscription = directorySubscription(filter);
  const selection =
    filter && !address && !status && !subscription ? newsletterFilter(filter) : undefined;
  const activeSubscribers = filter === "newsletters.status:active+email_disabled:0";
  if (
    (filter && !address && !status && !subscription && !selection && !activeSubscribers) ||
    params.getAll("filter").length > 1
  )
    return failure(400, "BadRequestError", "Invalid filter.");
  const page = staffPage(ctx.request);
  const order = params.get("order")?.trim().toLowerCase();
  const { members, total } = await browseMembers(ctx.env.DB, {
    limit: page.limit,
    offset: page.offset,
    order: order === "id" || order === "email asc" || order === "email desc" ? order : undefined,
    status,
    audience: selection,
    activeSubscribers,
    subscription,
    email: address ? (address[1] ?? address[2]).toLowerCase() : undefined,
    search: params.get("search") ?? undefined,
  });
  return respond(200, {
    members: members.map((member) => serializeMember(ctx.env, member)),
    meta: page.meta(total),
  });
}
