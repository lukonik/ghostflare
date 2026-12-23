import { Buffer } from "node:buffer";
import { gzipSync, gunzipSync } from "node:zlib";
import { customType } from "drizzle-orm/sqlite-core";

// Start compressing before the combined bodies reach the row guard. Leave
// room for the IDs, timestamps and UTF-8 image, sharing and email fields.
// SQLite still checks the actual stored size, including metadata.
const rowBudget = 1_999_900;
const plainBodyBudget = rowBudget - 64 * 1024;
// A JSON string is distinguishable from every valid Lexical root object.
const prefix = '"ghostflare:gzip:v1:';

export function storeLexical(lexical: string, html: string) {
  if (!lexical.trimStart().startsWith("{")) throw new TypeError("Expected a Lexical object");
  const bytes = Buffer.byteLength(lexical);
  if (bytes > rowBudget || bytes + Buffer.byteLength(html) <= plainBodyBudget) return lexical;

  // Validate before replacing the object, since SQLite's json_valid will
  // see only the wrapper. Compress the exact input including whitespace.
  JSON.parse(lexical);
  const packed = prefix + gzipSync(lexical, { level: 1 }).toString("base64") + '"';
  return packed.length < bytes ? packed : lexical;
}

export function readLexical(value: string) {
  if (!value.startsWith(prefix)) return value;
  const packed = Buffer.from(value.slice(prefix.length, -1), "base64");
  return gunzipSync(packed, { maxOutputLength: rowBudget }).toString("utf8");
}

// Apply the same decoder to SELECT and RETURNING, including revision
// snapshots copied by database triggers inside the guarded post write.
export const lexicalColumn = customType<{ data: string; driverData: string }>({
  dataType: () => "text",
  fromDriver: readLexical,
});
