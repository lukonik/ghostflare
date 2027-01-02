import { randomInt } from "node:crypto";
import {
  adminPublicationSettings,
  announcementBackgrounds,
  emailRecipientModes,
  privateSiteSettings,
  signupPolicies,
  updatePublicationSettings,
  type AdminPublicationSettings,
  type PublicationPatch,
} from "@ghostflare/database/staff";
import isEmail from "validator/es/lib/isEmail";
import isLength from "validator/es/lib/isLength";
import { z } from "zod";
import { analyticsConfig } from "../analytics/provider";
import { signupSettings } from "../members/signup-access";
import { supportAddress } from "../members/support-address";
import type { BillingEnv } from "../members/stripe";
import { failure, forbidden, readBody, respond } from "./http";
import type { AdminIdentity } from "./roles";
import type { StaffContext } from "./staff";
import { isTimezone } from "./timezone";

const input = z.object({
  settings: z.array(z.object({ key: z.string(), value: z.unknown().optional() })).min(1),
});
const signupPolicy = z.enum(signupPolicies);
const recipientMode = z.enum(emailRecipientModes);
const background = z.enum(announcementBackgrounds);
const audiences = new Set(["visitors", "free_members", "paid_members"]);

function validIcon(value: string) {
  if (!value) return true;
  if (/\s/.test(value)) return false;
  if (/^(?:\/|__GHOST_URL__\/)/.test(value)) return true;
  if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) return false;
  const { hostname } = new URL(value);
  return (
    hostname === "localhost" ||
    hostname.startsWith("[") ||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname) ||
    /^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(hostname)
  );
}

// Ghost's navigation validator accepts either an array or its JSON encoding.
// Keep the optional Labs properties across edits even with navigationIcons off.
const item = z
  .object({
    label: z.string().optional(),
    url: z
      .string()
      .regex(/^(?:\/|#|[a-zA-Z0-9-]+:)/)
      .regex(/^\S+$/),
    icon: z.string().refine(validIcon).nullish(),
    visibility: z
      .enum([
        "public",
        "members",
        "paid",
        "public_free",
        "public_paid",
        "public_only",
        "free_members",
        "none",
      ])
      .optional(),
  })
  .refine(({ label, icon }) => !!(label?.trim() || icon));

function invalid(context: string, property?: string) {
  return failure(422, "ValidationError", "Validation error, cannot edit setting.", {
    context,
    ...(property && { property }),
  });
}

function invalidChoice(key: string, value: unknown) {
  const empty =
    key !== "is_private" && (value === "" || value === null)
      ? `ValidationError: Validation (isEmpty) failed for ${key}\n`
      : "";
  return invalid(empty + `ValidationError: Validation (isIn) failed for ${key}`);
}

function announcementVisibility(value: unknown) {
  // The pin parses the serialized list again during validation. Return its
  // generic error for unparsable input without throwing or echoing the input.
  const malformed = () =>
    failure(500, "InternalServerError", "Internal server error, cannot edit setting.", {
      context: "An unexpected error occurred, please try again.",
    });
  const notList = () => invalid("Value in announcement_visibility should be an array.", "value");
  // JSON.parse coerces these primitives to valid JSON, but neither is a list.
  if (typeof value === "number" || typeof value === "boolean") return notList();
  if (typeof value !== "string") return malformed();
  let choices: unknown;
  try {
    choices = JSON.parse(value);
  } catch {
    return malformed();
  }
  if (choices === null) return malformed();
  if (!Array.isArray(choices)) {
    // A truthy length leads the reference to call forEach before returning
    // the array validation error. Non-lists cannot satisfy that call.
    if (typeof choices === "string" || (typeof choices === "object" && "length" in choices))
      return choices.length ? malformed() : notList();
    return notList();
  }
  if (choices.some((choice) => !audiences.has(choice)))
    return invalid("Please enter a valid announcement visibility value", "announcement_visibility");
  // Return exactly the serialized setting, including spacing and duplicates.
  return value;
}

function navigation(key: string, value: unknown, origin: string) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  if (!Array.isArray(value)) return invalid(`Value in ${key} should be an array.`, "value");
  const links = z.array(item).safeParse(value);
  if (!links.success) return invalid("Please enter a valid navigation item", key);
  for (const link of links.data) {
    if (link.icon?.startsWith("__GHOST_URL__/"))
      link.icon = origin + link.icon.slice("__GHOST_URL__".length);
  }
  return links.data;
}

async function browse(
  site: AdminPublicationSettings,
  { env, origin }: StaffContext & { env: BillingEnv },
  group?: string | null,
) {
  const groups = group?.split(",");
  const settings: { key: string; value: string | boolean | null }[] =
    !groups || groups.includes("site")
      ? [
          { key: "title", value: site.title || null },
          { key: "description", value: site.description || null },
          { key: "locale", value: site.locale },
          { key: "timezone", value: site.timezone },
          { key: "navigation", value: JSON.stringify(site.navigation) },
          { key: "secondary_navigation", value: JSON.stringify(site.secondary_navigation) },
        ]
      : [];
  if (!groups || groups.includes("private")) {
    const privacy = await privateSiteSettings(env.DB);
    settings.push(
      { key: "is_private", value: privacy.is_private },
      { key: "password", value: privacy.password },
      { key: "public_hash", value: privacy.public_hash },
    );
  }
  if (!groups || groups.includes("members")) {
    settings.push(
      { key: "members_support_address", value: site.members_support_address },
      { key: "default_content_visibility", value: site.default_content_visibility },
      { key: "default_content_visibility_tiers", value: site.default_content_visibility_tiers },
    );
    for (const [key, value] of Object.entries(signupSettings(site.members_signup_access))) {
      settings.push({ key, value });
    }
    settings.push({
      key: "paid_members_enabled",
      value:
        site.members_signup_access !== "none" &&
        Boolean(env.STRIPE_WEBHOOK_SECRET && (env.STRIPE_RESTRICTED_KEY || env.STRIPE_API_URL)),
    });
  }
  if (!groups || groups.includes("portal"))
    settings.push({ key: "portal_name", value: site.portal_name });
  if (!groups || groups.includes("editor")) {
    settings.push(
      { key: "editor_default_email_recipients", value: site.editor_default_email_recipients },
      {
        key: "editor_default_email_recipients_filter",
        value: site.editor_default_email_recipients_filter,
      },
    );
  }
  if (!groups || groups.includes("announcement"))
    settings.push(
      { key: "announcement_content", value: site.announcement_content },
      { key: "announcement_visibility", value: site.announcement_visibility },
      { key: "announcement_background", value: site.announcement_background },
    );
  if (!groups || groups.includes("comments"))
    settings.push({ key: "comments_enabled", value: site.comments_enabled });
  if (!groups || groups.includes("analytics")) {
    const configured = !!analyticsConfig(env);
    settings.push(
      { key: "web_analytics", value: site.web_analytics },
      { key: "web_analytics_enabled", value: site.web_analytics && configured },
      { key: "web_analytics_configured", value: configured },
    );
  }
  if (!groups || groups.includes("email")) {
    settings.push({
      key: "support_email_address",
      value: supportAddress(site.members_support_address, origin),
    });
  }
  const address = z.email().safeParse(env.DEFAULT_EMAIL_ADDRESS);
  if (!group && address.success)
    settings.push({ key: "default_email_address", value: address.data });
  return respond(200, {
    settings,
    meta: group ? { filters: { group } } : {},
  });
}

// Match Ghost's word and three digits with an independent 48-word pool.
const words = (
  "alder amber apple arch atlas basin bay bell bloom blue brook canyon " +
  "cave cherry cliff coast creek dawn delta dune echo elm falcon ferry " +
  "flame frost grove hill island jade lake leaf light moon moss oak " +
  "orchid pearl pond rain reed ridge sail shore spring star tide wave"
).split(" ");

export async function regenerateAccessCode(ctx: StaffContext, actor: AdminIdentity) {
  if (actor.role !== "Owner" && actor.role !== "Administrator")
    return forbidden("edit", "settings");
  const previous = (await privateSiteSettings(ctx.env.DB)).password;
  let password: string;
  do {
    password = words[randomInt(words.length)] + String(randomInt(1000)).padStart(3, "0");
  } while (password === previous);
  return save(ctx, actor.id, { password });
}

export async function settings(ctx: StaffContext, actor: AdminIdentity) {
  const { request, env } = ctx;
  if (request.method === "GET") {
    const group = new URL(request.url).searchParams.get("group");
    return browse(await adminPublicationSettings(env.DB), ctx, group);
  }
  if (request.method !== "PUT") return new Response(null, { status: 405 });
  const body = await readBody(request, 1024 * 1024);
  if (body instanceof Response) return body;
  const parsed = input.safeParse(body);
  if (!parsed.success)
    return failure(400, "BadRequestError", "Request not understood error, cannot edit setting.", {
      context: "No root key ('settings') provided.",
    });

  // Input validation precedes authorization. A malformed menu rejects the
  // whole request. Length checks run later in Ghost's per-setting model saves.
  const patch: PublicationPatch = {};
  let modelError: Response | undefined;
  let invalidateWithoutWrite = false;
  for (const { key, value } of parsed.data.settings) {
    if ((key === "is_private" || key === "portal_name") && value !== undefined) {
      if (value === true || value === "1" || value === "true") patch[key] = true;
      else if (value === false || value === "0" || value === "false") patch[key] = false;
      else modelError ??= invalidChoice(key, value);
    } else if (
      (key === "default_content_visibility" || key === "default_content_visibility_tiers") &&
      value !== undefined
    ) {
      // Ghost stores these as strings and resolves the audience on creation.
      const text =
        typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
      if (Array.from(text).length > 65535)
        modelError ??= invalid(
          "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
        );
      else patch[key] = text;
    } else if (
      (key === "password" || key === "editor_default_email_recipients_filter") &&
      value !== undefined
    ) {
      const text =
        value === null ? null : typeof value === "object" ? JSON.stringify(value) : String(value);
      if (text && Array.from(text).length > 65535)
        modelError ??= invalid(
          "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
        );
      else patch[key] = text;
    } else if (key === "editor_default_email_recipients" && value !== undefined) {
      const mode = recipientMode.safeParse(value);
      if (mode.success) patch[key] = mode.data;
      else modelError ??= invalidChoice(key, value);
    } else if (key === "announcement_background") {
      const choice = background.safeParse(value);
      if (!choice.success)
        return invalid("Please enter a valid announcement background value", key);
      patch[key] = choice.data;
    } else if (key === "announcement_visibility") {
      const text = announcementVisibility(value);
      if (text instanceof Response) return text;
      if (!isLength(text, { max: 65535 }))
        modelError ??= invalid(
          "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
        );
      else patch[key] = text;
    } else if (key === "locale" || key === "announcement_content") {
      if (value === undefined) invalidateWithoutWrite = true;
      else if (value === "" || value === null) {
        if (key === "announcement_content") patch[key] = null;
        else modelError ??= invalid("ValidationError: Validation (isEmpty) failed for locale");
      } else {
        // The reference stores strings verbatim, objects as JSON and boolean
        // bindings as numeric text in this string setting.
        const text =
          typeof value === "boolean"
            ? Number(value).toFixed(1)
            : typeof value === "object"
              ? JSON.stringify(value)
              : String(value);
        if (!isLength(text, { max: 65535 }))
          modelError ??= invalid(
            "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
          );
        else patch[key] = text;
      }
    } else if (key === "timezone") {
      // A missing value keeps the setting, but changesSite still invalidates.
      if (value === undefined) invalidateWithoutWrite = true;
      else if (isTimezone(value)) patch.timezone = value;
      else {
        const empty =
          value === "" || value === null
            ? "\nValidationError: Validation (isEmpty) failed for timezone"
            : "";
        modelError ??= invalid(
          "ValidationError: Validation (isTimezone) failed for timezone" + empty,
        );
      }
    } else if (key === "web_analytics") {
      if (typeof value !== "boolean" && value !== "true" && value !== "false")
        return invalid("Please select whether to track web analytics.", key);
      patch.web_analytics = value === true || value === "true";
    } else if (key === "members_support_address") {
      if (typeof value !== "string" || (value !== "noreply" && !isEmail(value)))
        return invalid("Please enter a valid email address.", key);
      // Self-hosted publications save the address without managed mail verification.
      patch.members_support_address = value;
    } else if (key === "members_signup_access" && value !== undefined) {
      const policy = signupPolicy.safeParse(value);
      if (policy.success) patch.members_signup_access = policy.data;
      else modelError ??= invalidChoice(key, value);
    } else if (key === "comments_enabled") {
      if (value !== "all" && value !== "paid" && value !== "off")
        return invalid("Please select who can comment.", key);
      patch.comments_enabled = value;
    } else if (key === "navigation" || key === "secondary_navigation") {
      const links = navigation(key, value, ctx.origin);
      if (links instanceof Response) return links;
      if (Array.from(JSON.stringify(links)).length > 65535) {
        modelError ??= invalid(
          "Value in [settings.value] exceeds maximum length of 65535 characters. settings.value",
        );
      } else patch[key] = links;
    } else if ((key === "title" || key === "description") && value !== undefined) {
      const text =
        typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
      const maximum = key === "title" ? 150 : 200;
      if (Array.from(text).length > maximum) {
        modelError ??= invalid(
          `ValidationError: Value in [settings.${key}] exceeds maximum length of ${maximum} characters.`,
        );
      } else patch[key] = text;
    }
  }
  if (actor.role !== "Owner" && actor.role !== "Administrator")
    return forbidden("edit", "settings");
  return save(ctx, actor.id, patch, modelError, invalidateWithoutWrite);
}

async function save(
  ctx: StaffContext,
  actorId: string,
  patch: PublicationPatch,
  modelError?: Response,
  invalidateWithoutWrite = false,
) {
  // Settings.edit in the pinned release persists valid siblings even when
  // another model fails. Commit those fields and the cache revision together.
  const { env } = ctx;
  const write = Object.keys(patch).length > 0;
  const site = write
    ? await updatePublicationSettings(env.DB, actorId, patch)
    : await adminPublicationSettings(env.DB);
  if (!site) return forbidden("edit", "settings");
  if (modelError) return modelError;
  const response = await browse(site, ctx);
  if (write || invalidateWithoutWrite) response.headers.set("X-Cache-Invalidate", "/*");
  return response;
}
