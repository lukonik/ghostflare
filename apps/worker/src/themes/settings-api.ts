import type { R2Bucket } from "@cloudflare/workers-types";
import { z } from "zod";
import type { StaffRole } from "../auth";
import { failure, forbidden, readBody, respond } from "../auth/http";
import {
  isVisible,
  sourceDefaults,
  sourceDefinitions,
  sourceKeys,
  type CustomThemeSetting,
  type SourceKey,
  type SourceSettings,
} from "./settings";

export const activeKey = "active";
const settingsKey = "settings/source";
const input = z.object({
  custom_theme_settings: z.array(z.object({ key: z.string(), value: z.unknown() })).min(1),
});

function validate(key: SourceKey, value: unknown) {
  const definition = sourceDefinitions[key];
  switch (definition.type) {
    case "select":
      if (typeof value !== "string" || !definition.options.includes(value))
        return `Unallowed value for '${key}'. Allowed values: ${definition.options.join(", ")}.`;
      break;
    case "boolean":
      if (typeof value !== "boolean")
        return `Unallowed value for '${key}'. Allowed values: true, false.`;
      break;
    case "color":
      if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value))
        return `Invalid value for '${key}'. The value must follow this format: #1234AF.`;
      break;
    case "text":
      if (typeof value === "number" && Number.isFinite(value)) break;
      if (value !== null && typeof value !== "string") return `Invalid value for '${key}'.`;
      if (value && value.length > 65535 && Array.from(value).length > 65535)
        return "Value in [custom_theme_settings.value] exceeds maximum length of 65535 characters. custom_theme_settings.value";
  }
}

async function stored(bucket: R2Bucket) {
  const object = await bucket.get(settingsKey);
  const values = { ...sourceDefaults };
  if (object) {
    const saved = await object.json<Partial<SourceSettings>>();
    for (const key of sourceKeys) {
      if (Object.hasOwn(saved, key) && !validate(key, saved[key]))
        Object.assign(values, { [key]: saved[key] });
    }
  }
  return { values, etag: object?.etag };
}

// Ghost keeps numeric text inputs in its live settings cache until theme
// activation reloads the text column. Never overwrite a newer editor's save.
export async function reactivateSource(bucket: R2Bucket) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { values, etag } = await stored(bucket);
    if (etag && Object.values(values).some((value) => typeof value === "number")) {
      const body = JSON.stringify(values, (_, value) =>
        typeof value === "number" ? String(value) : value,
      );
      if (!(await bucket.put(settingsKey, body, { onlyIf: { etagMatches: etag } }))) continue;
    }
    await bucket.delete(activeKey);
    return true;
  }
  return false;
}

// Hidden values remain editable in Admin. Mask only the renderer's copy and
// use the version from the very same R2 read for the public cache key.
export async function sourceSettings(bucket: R2Bucket) {
  const { values, etag } = await stored(bucket);
  return { values: visibleSettings(values), version: etag ?? "defaults" };
}

function visibleSettings(values: SourceSettings) {
  for (const key of sourceKeys) {
    if (!isVisible(key, values)) Object.assign(values, { [key]: null });
  }
  return values;
}

export async function previewSettings(request: Request) {
  const body = await readBody(request, 1024 * 1024);
  if (body instanceof Response) return body;
  const values = { ...sourceDefaults };
  for (const key of sourceKeys) {
    if (!Object.hasOwn(body, key)) continue;
    const value = (body as Record<string, unknown>)[key];
    const error = validate(key, value);
    if (error) return invalid(error);
    Object.assign(values, { [key]: value });
  }
  return visibleSettings(values);
}

function list(values: SourceSettings, edited = false) {
  const rows: CustomThemeSetting[] = sourceKeys.map((key, index) => ({
    ...sourceDefinitions[key],
    key,
    // Source has fixed declarations, not per-install database rows.
    id: (index + 1).toString(16).padStart(24, "0"),
    value: values[key],
  }));
  const response = respond(200, { custom_theme_settings: rows });
  if (edited) response.headers.set("X-Cache-Invalidate", "/*");
  return response;
}

function invalid(context: string) {
  return failure(422, "ValidationError", "Validation error, cannot edit custom_theme_setting.", {
    context,
  });
}

export async function customThemeSettings(request: Request, bucket: R2Bucket, role: StaffRole) {
  if (request.method !== "GET" && request.method !== "PUT")
    return new Response(null, { status: 405 });
  if (role !== "Owner" && role !== "Administrator")
    return forbidden(request.method === "GET" ? "browse" : "edit", "custom_theme_settings");

  const patch: Partial<SourceSettings> = {};
  if (request.method === "PUT") {
    const body = await readBody(request, 1024 * 1024);
    if (body instanceof Response) return body;
    const parsed = input.safeParse(body);
    if (!parsed.success)
      return failure(
        400,
        "BadRequestError",
        "Request not understood error, cannot edit custom_theme_setting.",
        {
          context: "No root key ('custom_theme_settings') provided.",
        },
      );
    const rows = parsed.data.custom_theme_settings;
    const unknown = rows.find(({ key }) => !Object.hasOwn(sourceDefinitions, key));
    if (unknown) return invalid(`Unknown setting: ${unknown.key}.`);
    for (const { key, value } of rows) {
      const error = validate(key as SourceKey, value);
      if (error) return invalid(error);
      Object.assign(patch, { [key]: value });
    }
  }

  try {
    // A single conditional write publishes all fields. If another editor won
    // the race, merge only this request's keys into the new snapshot.
    for (let attempt = 0; attempt < 3; attempt++) {
      if (await bucket.head(activeKey)) {
        if (request.method === "GET") return respond(200, { custom_theme_settings: [] });
        return invalid(`Unknown setting: ${Object.keys(patch)[0]}.`);
      }
      const { values, etag } = await stored(bucket);
      if (request.method === "GET") return list(values);
      const next = { ...values, ...patch };
      const saved = await bucket.put(settingsKey, JSON.stringify(next), {
        onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
      });
      if (saved) return list(next, true);
    }
    return failure(409, "ConflictError", "Theme settings changed. Please try again.");
  } catch {
    return failure(503, "ServiceUnavailableError", "Theme settings unavailable.");
  }
}
