import { getAllTimezones } from "countries-and-timezones";

// Ghost's moment-timezone lookup folds case and treats slashes as underscores.
// Normalize only for lookup. The setting retains the submitted spelling.
function lookupKey(name: string) {
  return name.toLowerCase().replaceAll("/", "_");
}

// Including aliases, 3.11.0 has the same names as Ghost's 2026f data plus Factory.
const zones = new Set(
  Object.keys(getAllTimezones({ deprecated: true }))
    .filter((name) => name !== "Factory")
    .map(lookupKey),
);

export function isTimezone(value: unknown): value is string {
  return typeof value === "string" && zones.has(lookupKey(value));
}
