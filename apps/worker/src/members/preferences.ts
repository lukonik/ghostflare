import { constantTimeEqual } from "better-auth/crypto";
import { z } from "zod";
import {
  allowMemberEmail,
  editMember,
  getMemberByUuid,
  listNewsletters,
  listPortalNewsletters,
  type MemberChanges,
  type MemberProfile,
  type Newsletter,
} from "@ghostflare/database/members";
import { publicationSettings } from "@ghostflare/database/staff";
import { signupSettings } from "./signup-access";
import { supportAddress } from "./support-address";
import { memberSubscriptions } from "./subscriptions";
import type { StaffEnv } from "../auth";
import { failure, originError, readBody } from "../auth/http";
import { empty, json, mac, privateHeaders, readMemberSession, type Members } from "./session";

const unauthorized = (message = "You must be signed in to do this.") =>
  failure(401, "UnauthorizedError", message);
const invalid = (message: string) => failure(422, "ValidationError", message);
// The pinned controllers dereference newsletter.name or newsletter.id. A
// null entry fails the entire request before the repository saves anything.
const invalidList = () =>
  failure(500, "InternalServerError", "An unexpected error occurred, please try again.");
const signupChoices = z.array(z.object({ name: z.string().min(1) }));
const updateChoices = z.array(z.object({ id: z.string().min(1) }));

function newsletterFields({
  id,
  uuid,
  name,
  description,
  sort_order,
}: Pick<Newsletter, "id" | "uuid" | "name" | "description" | "sort_order">) {
  return { id, uuid, name, description, sort_order };
}

export async function portalNewsletters(ctx: Members) {
  const { env, origin } = ctx;
  const [site, newsletters] = await Promise.all([
    publicationSettings(env.DB),
    listPortalNewsletters(env.DB),
  ]);
  // Only the signed-in Account Home switch sends the complete Content row.
  // Keep the compact projection for guests and the preferences screen.
  const singleSwitch =
    newsletters.length === 1 && site.comments_enabled === "off" && (await readMemberSession(ctx));
  return json({
    title: site.title,
    support_email_address: supportAddress(site.members_support_address, origin),
    default_email_address: z.email().safeParse(env.DEFAULT_EMAIL_ADDRESS).data,
    comments_enabled: site.comments_enabled,
    portal_name: site.portal_name,
    ...signupSettings(site.members_signup_access),
    accent_color: "#ff1a75",
    newsletters: singleSwitch
      ? newsletters
      : newsletters.map((item) => ({
          ...newsletterFields(item),
          subscribe_on_signup: item.subscribe_on_signup,
        })),
  });
}

// RouterController._validateNewsletters uses names at signup. An omitted
// selection chooses defaults on confirmation, whereas [] explicitly opts out.
export async function signupNewsletters(env: StaffEnv, input: unknown) {
  if (input === undefined) return;
  if (Array.isArray(input) && input.includes(null)) return invalidList();
  const choices = signupChoices.safeParse(input);
  // Never turn a supplied but unreadable selection into signup consent.
  if (!choices.success) return failure(400, "BadRequestError", "Invalid newsletter selection.");
  if (!choices.data.length) return [];
  const names = choices.data.map(({ name }) => name);
  const available = await listNewsletters(env.DB, true);
  const found = available.filter((item) => names.includes(item.name));
  if (found.length !== names.length) {
    const unknown = names.filter((name) => !found.some((item) => item.name === name));
    return failure(
      400,
      "BadRequestError",
      "Cannot subscribe to invalid newsletters " + unknown.join(","),
    );
  }
  const archived = found.filter((item) => item.status === "archived").map((item) => item.name);
  if (archived.length)
    return failure(
      400,
      "BadRequestError",
      "Cannot subscribe to archived newsletters " + archived.join(","),
    );
  return found.map((item) => item.id);
}

// Keep the link key separate from session cookies, sign-in challenges and
// identity tokens. A link permits changing email preferences only.
function linkKey(env: StaffEnv, uuid: string) {
  return mac(mac(env.BETTER_AUTH_SECRET, "ghostflare/member-newsletters"), uuid);
}

export function unsubscribeUrl(env: StaffEnv, uuid: string) {
  const url = new URL("/unsubscribe/", env.ADMIN_ORIGIN);
  url.searchParams.set("uuid", uuid);
  url.searchParams.set("key", linkKey(env, uuid));
  return url.href;
}

function verifiedUuid(env: StaffEnv, query: URLSearchParams) {
  const uuid = query.get("uuid");
  const key = query.get("key");
  if (
    !uuid ||
    !key ||
    query.getAll("uuid").length !== 1 ||
    query.getAll("key").length !== 1 ||
    !/^[a-f0-9]{64}$/.test(key) ||
    !constantTimeEqual(linkKey(env, uuid), key)
  )
    return null;
  return uuid;
}

function preferences(member: MemberProfile) {
  return {
    uuid: member.uuid,
    email: member.email,
    name: member.name,
    newsletters: member.newsletters.map(newsletterFields),
    enable_comment_notifications: member.enable_comment_notifications,
    enable_updates_and_announcements: member.enable_updates_and_announcements,
    status: member.status,
  };
}

// Ghost's formattedMemberResponse splits on an ordinary space.
export function memberFirstName(name: string | null) {
  return name && name.split(" ")[0];
}

function account(env: StaffEnv, member: MemberProfile) {
  return {
    ...preferences(member),
    firstname: memberFirstName(member.name),
    expertise: member.expertise,
    avatar_image: member.avatar_image,
    unsubscribe_url: unsubscribeUrl(env, member.uuid),
    // Ghost's formattedMemberResponse casts the missing legacy column.
    // Admin separately derives subscribed from the active newsletters.
    subscribed: false,
    subscriptions: memberSubscriptions(member, false).subscriptions,
    paid: member.status !== "free",
    created_at: member.created_at,
    can_comment: member.can_comment,
    commenting: member.commenting,
    email_suppression: member.email_suppression,
  };
}

const emailFields = z.object({
  newsletters: z.unknown().optional(),
  enable_comment_notifications: z.boolean().optional(),
  enable_updates_and_announcements: z.boolean().nullish(),
});
const accountFields = emailFields.extend({
  name: z.string().nullish(),
  expertise: z.string().trim().nullish(),
  subscribed: z.boolean().optional(),
});

async function parseChanges(env: StaffEnv, input: object, signedLink: boolean) {
  // The signed endpoint's smaller allowlist drops even valid profile fields.
  const parsed = (signedLink ? emailFields : accountFields).safeParse(input);
  if (!parsed.success) return invalid("Invalid member preferences.");
  const { newsletters, ...fields } = parsed.data;
  const changes: MemberChanges = fields;
  if (changes.name && Array.from(changes.name).length > 191)
    return invalid(
      "Value in [members.name] exceeds maximum length of 191 characters. members.name",
    );
  if (changes.expertise && Array.from(changes.expertise).length > 50)
    return invalid("Value in [members.expertise] is invalid.");
  if (newsletters != null) {
    if (!Array.isArray(newsletters) || newsletters.includes(null)) return invalidList();
    // Validate the entire replacement first. Filtering malformed references
    // out would silently unsubscribe the reader from the omitted newsletters.
    const selection = updateChoices.safeParse(newsletters);
    if (!selection.success) return invalid("Value in [newsletters.name] cannot be blank.");
    const ids = selection.data.map((item) => item.id);
    if (ids.length) {
      const known = new Set((await listNewsletters(env.DB, true)).map((item) => item.id));
      if (ids.some((id) => !known.has(id)))
        return invalid("Value in [newsletters.name] cannot be blank.");
    }
    changes.newsletters = ids;
  }
  return changes;
}

async function accountSession(ctx: Members, write: boolean) {
  const current = await readMemberSession(ctx);
  if (!current) return write ? unauthorized() : empty();
  // A second tab may have changed the cookie since Portal rendered.
  // This optional precondition cannot grant access to another member.
  const expected = ctx.request.headers.get("X-Ghostflare-Member");
  if (write && expected !== null && expected !== current.user.id)
    return failure(409, "ConflictError", "The signed-in member has changed.");
  return current;
}

export async function removeEmailSuppression(ctx: Members) {
  const error = originError(ctx.request, ctx.origin);
  if (error) return error;
  const current = await accountSession(ctx, true);
  if (current instanceof Response) return current;
  // Ghost removes provider suppressions before clearing the member flag.
  // The local operation can only complete when no provider is configured.
  if (ctx.env.BULK_MAIL_URL)
    return failure(503, "ServiceUnavailableError", "Email suppression removal is unavailable.");
  const { user, session } = current;
  const saved = await allowMemberEmail(ctx.env.DB, user.id, user.email, session.id);
  return saved ? empty() : unauthorized();
}

export async function memberAccount(ctx: Members, signedLink: boolean) {
  const { request, env } = ctx;
  const write = request.method === "PUT";
  if (write) {
    const error = originError(request, ctx.origin);
    if (error) return error;
  }
  const body = write ? await readBody(request) : undefined;
  if (body instanceof Response) return body;
  let uuid: string;
  let sessionId: string | undefined;
  if (signedLink) {
    const query = new URL(request.url).searchParams;
    if (!query.get("uuid")) return unauthorized("Missing uuid.");
    const verified = verifiedUuid(env, query);
    if (!verified) return unauthorized("Invalid key.");
    uuid = verified;
  } else {
    const current = await accountSession(ctx, write);
    if (current instanceof Response) return current;
    uuid = current.user.id;
    sessionId = current.session.id;
  }
  if (body) {
    const changes = await parseChanges(env, body, signedLink);
    if (changes instanceof Response)
      return signedLink
        ? new Response("Failed to update newsletters", { status: 400, headers: privateHeaders })
        : changes;
    const saved = await editMember(env.DB, uuid, changes, sessionId);
    if (!saved) return unauthorized(signedLink ? "Invalid uuid." : undefined);
  }
  const member = await getMemberByUuid(env.DB, uuid);
  if (!member) return signedLink ? unauthorized("Invalid uuid.") : empty();
  return json(signedLink ? preferences(member) : account(env, member));
}

// RFC 8058 one-click requests come from the mail client without a session.
// The query selects a single category, a newsletter UUID, or all newsletters.
export async function handleUnsubscribe(request: Request, env: StaffEnv) {
  if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN)
    return new Response(null, { status: 503, headers: privateHeaders });
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: privateHeaders });
  const query = new URL(request.url).searchParams;
  const bad = { status: 400, headers: privateHeaders };
  if (!query.get("uuid")) return new Response("Email address not found.", bad);
  const uuid = verifiedUuid(env, query);
  if (!uuid) return new Response(null, bad);
  const newsletter = query.get("newsletter");
  let changes: MemberChanges;
  if (query.get("comments")) changes = { enable_comment_notifications: false };
  else if (query.get("updatesandannouncements"))
    changes = { enable_updates_and_announcements: false };
  else changes = newsletter ? { removeNewsletterUuid: newsletter } : { newsletters: [] };
  try {
    await editMember(env.DB, uuid, changes);
  } catch {
    return new Response(null, bad);
  }
  return new Response(null, { status: 201, headers: privateHeaders });
}
