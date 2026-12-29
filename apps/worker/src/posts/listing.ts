import { ContentQueryError } from "@ghostflare/database";
import { failure } from "../auth/http";

export function pagination(page: number, limit: number, total: number) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    pages,
    prev: page > 1 ? page - 1 : null,
    next: page < pages ? page + 1 : null,
  };
}

// Ghost caps limits before the API framework validates each option.
export function contentLimit(value: string | null) {
  const cap = Number.parseInt(value ?? "15", 10);
  return value && (Number.isNaN(cap) || cap > 100) ? "100" : (value ?? "15");
}

export function invalidOption(resource: string, field: string) {
  return failure(422, "ValidationError", "Validation error, cannot list " + resource + ".", {
    context: "Validation (matches) failed for " + field + " undefined." + field,
  });
}

export function listingPagination(page: number, limit: number, total: number) {
  const result = pagination(page, limit, total);
  // Ghost preserves both neighbours beyond the end of multi-page results.
  if (result.pages === 1) result.prev = null;
  else if (page > result.pages) result.next = page + 1;
  return result;
}

// Ghost accepts repeated options and bracket notation in query strings.
// Keep scalar fields distinct from a one-element array.
export function queryOption(params: URLSearchParams, name: string) {
  const values: (string | string[])[] = [];
  let array = false;
  for (const [key, value] of params) {
    if (key === name) values.push(value);
    else if (key.startsWith(name + "[")) {
      // The reference query parser treats an index past 999 or a named
      // property as an object. A repeated explicit index is a nested array.
      const match = /^\[(0|[1-9]\d{0,2})?\]$/.exec(key.slice(name.length));
      if (!match) return null;
      array = true;
      const index = match[1] ? Number(match[1]) : values.length;
      const existing = values[index];
      if (Array.isArray(existing)) existing.push(value);
      else values[index] = existing === undefined ? value : [existing, value];
    }
  }
  if (!array && values.length < 2) return values[0];
  return Object.values(values); // Compact sparse indices like Ghost.
}

// Ghost splits a scalar on commas. Repeated and indexed fields already
// form an array, so each value represents a single column name.
export function selectedFields(params: URLSearchParams) {
  return fieldNames(queryOption(params, "fields"));
}

export function fieldNames(fields: ReturnType<typeof queryOption>) {
  if (!fields) return;
  const values = Array.isArray(fields) ? fields : fields.split(",");
  return values.map((field) => String(field).trim().toLowerCase());
}

export function listingError(resource: string, error: unknown) {
  if (!(error instanceof ContentQueryError)) throw error;
  return failure(
    400,
    "BadRequestError",
    "Request not understood error, cannot list " + resource + ".",
    {
      ...(error.code === "ORDER_RESTRICTED" ? {} : { code: error.code }),
      context: error.message,
    },
  );
}

const adminIncludes = [
  "authors",
  "authors.roles",
  "tags",
  "tiers",
  "email",
  "newsletter",
  "count.clicks",
];
const bodyFormats = ["html", "plaintext", "mobiledoc", "lexical"];

const relationFields = ["tags", "authors", "tiers"];

// Validate includes before normalization. Ghost splits and lowercases a
// scalar but checks each element of an array as a single, case-sensitive name.
export function pageProjection(params: URLSearchParams, action: "read page" | "list pages") {
  const invalid = (context: string) =>
    failure(400, "IncorrectUsageError", "Incorrect usage error, cannot " + action + ".", {
      context,
    });
  const value = queryOption(params, "include");
  const columns = queryOption(params, "fields");
  // Ghost converts literal booleans before validation. A false include
  // survives to the model, whereas false fields leave the defaults intact.
  if (value === null || value === "true" || columns === null || columns === "true")
    return invalid("Params must be a string or array");
  if (
    Array.isArray(columns) &&
    columns.some((item) => typeof item !== "string" || item === "true" || item === "false")
  )
    return invalid("Params must contain only strings");
  if (value === "false" || value === "")
    return invalid("The model layer expects using `withRelated`.");

  const names = Array.isArray(value) ? value : (value?.trim().toLowerCase().split(",") ?? []);
  const include = names.filter(
    (name): name is string => typeof name === "string" && relationFields.includes(name),
  );
  const fields = columns === "false" ? undefined : fieldNames(columns);
  if (fields?.some((field) => relationFields.includes(field)))
    return failure(400, "BadRequestError", "Request not understood error, cannot " + action + ".", {
      code: "SQLITE_ERROR",
      context: "Could not understand request.",
    });
  return { fields, include };
}

export function adminListFields(params: URLSearchParams, resource: "tags" | "users") {
  const value = queryOption(params, "fields");
  // A named property alone is an object. Combined with a scalar it
  // produces an array containing an object in Ghost's query parser.
  if (value === null || (Array.isArray(value) && value.some(Array.isArray))) {
    return failure(
      400,
      "IncorrectUsageError",
      "Incorrect usage error, cannot list " + resource + ".",
      {
        context:
          value === null && !params.has("fields")
            ? "Params must be a string or array"
            : "Params must contain only strings",
      },
    );
  }
  return fieldNames(value);
}

export function listingPageAndOrder(
  params: URLSearchParams,
  resource: "posts" | "pages" | "tags" | "users",
) {
  const option = (name: string) => queryOption(params, name);
  const rawLimit = option("limit");
  const limit = contentLimit(rawLimit === undefined ? null : String(rawLimit));
  const rawPage = option("page");
  const page = rawPage === undefined ? "1" : String(rawPage);
  const rawOrder = option("order");
  const order = rawOrder === undefined ? null : String(rawOrder);
  if (!/^\d+$/.test(limit)) return invalidOption(resource, "limit");
  if (rawOrder === null || (order !== null && !/^[a-z0-9_,. ]+$/i.test(order)))
    return invalidOption(resource, "order");
  if (!/^\d+$/.test(page) || !Number.isSafeInteger(Number(page) * (Number(limit) || 15)))
    return invalidOption(resource, "page");
  return { page: Number(page) || 1, limit: Number(limit) || 15, order };
}

export function listingOptions(
  params: URLSearchParams,
  resource: "posts" | "pages",
  api: "admin" | "content",
) {
  const options = listingPageAndOrder(params, resource);
  if (options instanceof Response) return options;
  const { page, limit, order } = options;
  const option = (name: string) => queryOption(params, name);
  const csv = (name: string) => {
    const value = option(name);
    if (!value) return;
    // The framework checks include and formats before normalizing columns.
    // Whitespace after a comma is significant for these two options.
    return Array.isArray(value) ? value.map(String) : value.trim().toLowerCase().split(",");
  };
  const requested = csv("formats");
  if (requested?.some((name) => !bodyFormats.includes(name))) {
    return failure(422, "ValidationError", "Validation error, cannot list " + resource + ".", {
      context: "Validation (AllowedValues) failed for formats",
    });
  }
  const filter = option("filter");
  if (filter === null) return listingError(resource, new ContentQueryError("FILTER_SYNTAX"));
  const projection =
    api === "content" && resource === "pages" ? pageProjection(params, "list pages") : undefined;
  if (projection instanceof Response) return projection;
  const fields = projection ? projection.fields : selectedFields(params);
  if (!projection && fields?.some((field) => relationFields.includes(field)))
    return listingError(resource, new ContentQueryError("SQLITE_ERROR"));

  // Explicit formats add columns to a narrow projection. Without formats
  // Admin selects only requested source fields, Content only rendered ones.
  const defaults = api === "admin" ? ["mobiledoc", "lexical"] : ["html", "plaintext"];
  const formats =
    requested ??
    (fields
      ? defaults.filter((name) => fields.includes(name))
      : api === "admin"
        ? defaults
        : ["html"]);
  const include =
    projection?.include ?? csv("include") ?? (api === "admin" && !fields ? adminIncludes : []);
  return {
    page,
    limit,
    query: { filter: Array.isArray(filter) ? filter.map(String) : filter, order },
    fields,
    formats,
    include,
  };
}

export type ListingOptions = Exclude<ReturnType<typeof listingOptions>, Response>;

// Project an already authorized response. The public serializer never supplies
// editorial fields, even when the query explicitly requests a source format.
export function projectListing(record: object, { fields, formats, include }: ListingOptions) {
  const selected = (name: string) => !fields || fields.includes(name);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (["authors", "tags", "tiers", "email", "newsletter"].includes(key)) {
      if (!include.includes(key)) continue;
    } else if (key === "count") {
      if (!include.includes("count.clicks")) continue;
    } else if (key === "primary_author" || key === "primary_tag") {
      if (!selected(key) || !include.includes(key === "primary_author" ? "authors" : "tags"))
        continue;
    } else if (!selected(key) && !formats.includes(key)) continue;

    if (!selected("url") && (key === "authors" || key === "tags")) {
      result[key] = value?.map(({ url: _url, ...profile }: { url?: string }) => profile);
    } else if (!selected("url") && (key === "primary_author" || key === "primary_tag") && value) {
      const { url: _url, ...profile } = value;
      result[key] = profile;
    } else {
      result[key] = value;
    }
  }
  return result;
}
