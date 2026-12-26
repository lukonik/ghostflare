import { z } from "zod";
import { failure } from "../auth/http";

// The Admin client copies the API error fields onto the exception it throws.
// Preserve the paths and order used by admin-api-schema without compiling
// JSON schemas at request time on the Worker.
type Detail = {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  params: object;
  message: string;
};

export function invalidPost(
  type: "page" | "post",
  edit: boolean,
  context: string,
  fields?: { property?: string; help?: string; details?: Detail[] },
) {
  return failure(
    422,
    "ValidationError",
    `Validation error, cannot ${edit ? "edit" : "save"} ${type}.`,
    {
      context,
      ...fields,
    },
  );
}

const dateTime = z.iso.datetime({ offset: true });
const pageStatuses = ["published", "draft", "scheduled"];
const postStatuses = [...pageStatuses, "sent"];

export function emptyLexicalError(type: "page" | "post", edit: boolean) {
  return invalidPost(
    type,
    edit,
    "Invalid lexical structure. setEditorState: the editor state is empty. Ensure the editor state's root node never becomes empty.",
    { property: "lexical", help: "https://docs.ghost.org/publishing/" },
  );
}

export function postSchemaError(
  body: object,
  type: "page" | "post",
  edit: boolean,
  source: string | null,
) {
  const resource = type === "post" ? "posts" : "pages";
  const rows = (body as Record<string, unknown>)[resource];
  if (!Array.isArray(rows) || rows.length !== 1) return;
  const row: unknown = rows[0];
  if (!row || typeof row !== "object" || Array.isArray(row)) return;
  const input = row as Record<string, unknown>;
  const details: Detail[] = [];
  function add(field: string, keyword: string, params: object, message: string) {
    details.push({
      instancePath: `/${resource}/0/${field}`,
      schemaPath: `#/properties/${field}/${keyword}`,
      keyword,
      params,
      message,
    });
  }
  function checkString(field: string, nullable = false, limit?: number) {
    const value = input[field];
    if (value === undefined || (nullable && value === null)) return;
    if (typeof value !== "string") {
      const type = nullable ? ["string", "null"] : "string";
      add(field, "type", { type }, "must be " + type);
      return;
    }
    if (
      limit &&
      value.length > limit &&
      (value.length > 2 * limit || Array.from(value).length > limit)
    )
      add(field, "maxLength", { limit }, `must NOT have more than ${limit} characters`);
    return value;
  }
  checkString("title", false, 2000);
  checkString("slug", false, 191);
  let emptyRoot = false;
  for (const field of ["mobiledoc", "lexical"]) {
    const value = checkString(field, true);
    if (value === undefined) continue;
    if (value.length > 1_999_900)
      return failure(422, "ValidationError", "This post exceeds the current storage limit.");
    try {
      const parsed = JSON.parse(value);
      if (field === "lexical") emptyRoot = !parsed?.root?.children?.length;
    } catch {
      add(field, "format", { format: "json-string" }, 'must match format "json-string"');
    }
  }
  checkString("html", true);
  if (input.featured !== undefined && typeof input.featured !== "boolean")
    add("featured", "type", { type: "boolean" }, "must be boolean");
  const status = checkString("status");
  const allowedValues = type === "page" ? pageStatuses : postStatuses;
  if (input.status !== undefined && (!status || !allowedValues.includes(status)))
    add("status", "enum", { allowedValues }, "must be equal to one of the allowed values");
  for (const field of ["updated_at", "published_at"]) {
    const value = checkString(field, true);
    if (value !== undefined && !dateTime.safeParse(value).success)
      add(field, "format", { format: "date-time" }, 'must match format "date-time"');
  }
  checkString("custom_excerpt", true, 300);
  if (type === "post") checkString("email_subject", true, 300);
  const required = edit ? "updated_at" : "title";
  if (!Object.hasOwn(input, required))
    details.push({
      instancePath: `/${resource}/0`,
      schemaPath: `#/properties/${resource}/items/required`,
      keyword: "required",
      params: { missingProperty: required },
      message: `must have required property '${required}'`,
    });
  if (details.length) {
    const property = details[0].instancePath.split("/").pop();
    return invalidPost(type, edit, `Validation failed for ${property}.`, { property, details });
  }
  if (input.lexical && input.mobiledoc)
    return invalidPost(
      type,
      edit,
      `${type === "page" ? "Pages" : "Posts"} can have either a mobiledoc or a lexical property, never both. Both the mobiledoc and lexical properties are set, one must be null`,
      { property: "lexical", help: "https://docs.ghost.org/admin-api/#the-post-object" },
    );
  // The schema still requires valid JSON, but the HTML serializer replaces
  // a placeholder document before the model tries to open it.
  if (emptyRoot && !(source === "html" && input.html)) return emptyLexicalError(type, edit);
  if (typeof input.title === "string" && input.title.trim().length > 255)
    return invalidPost(
      type,
      edit,
      "Value in [posts.title] exceeds maximum length of 255 characters. posts.title",
    );
}
