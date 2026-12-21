import {
  publicationSettings,
  updatePublicationSettings,
  type PublicationSettings,
} from "@ghostflare/database/staff";
import { z } from "zod";
import { analyticsConfig } from "../analytics/provider";
import { failure, forbidden, readBody, respond } from "./http";
import type { AdminIdentity } from "./roles";
import type { StaffContext } from "./staff";

const input = z.object({
  settings: z.array(z.object({ key: z.string(), value: z.unknown().optional() })).min(1),
});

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

function browse(site: PublicationSettings, env: StaffContext["env"], group?: string | null) {
  const groups = group?.split(",");
  const settings: { key: string; value: string | boolean | null }[] =
    !groups || groups.includes("site")
      ? [
          { key: "title", value: site.title || null },
          { key: "description", value: site.description || null },
          { key: "navigation", value: JSON.stringify(site.navigation) },
          { key: "secondary_navigation", value: JSON.stringify(site.secondary_navigation) },
        ]
      : [];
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
  const address = z.email().safeParse(env.DEFAULT_EMAIL_ADDRESS);
  if (!group && address.success)
    settings.push({ key: "default_email_address", value: address.data });
  return respond(200, {
    settings,
    meta: group ? { filters: { group } } : {},
  });
}

export async function settings(ctx: StaffContext, actor: AdminIdentity) {
  const { request, env } = ctx;
  if (request.method === "GET") {
    const group = new URL(request.url).searchParams.get("group");
    return browse(await publicationSettings(env.DB), env, group);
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
  const patch: Partial<PublicationSettings> = {};
  let modelError: Response | undefined;
  for (const { key, value } of parsed.data.settings) {
    if (key === "web_analytics") {
      if (typeof value !== "boolean" && value !== "true" && value !== "false")
        return invalid("Please select whether to track web analytics.", key);
      patch.web_analytics = value === true || value === "true";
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

  // Settings.edit in the pinned release persists valid siblings even when
  // another model fails. Commit those fields and the cache revision together.
  const write = Object.keys(patch).length > 0;
  const site = write
    ? await updatePublicationSettings(env.DB, actor.id, patch)
    : await publicationSettings(env.DB);
  if (!site) return forbidden("edit", "settings");
  if (modelError) return modelError;
  const response = browse(site, env);
  if (write) response.headers.set("X-Cache-Invalidate", "/*");
  return response;
}
