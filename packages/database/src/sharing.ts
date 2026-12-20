import { text } from "drizzle-orm/sqlite-core";

export function sharingColumns() {
  return {
    meta_title: text(),
    meta_description: text(),
    og_title: text(),
    og_description: text(),
    twitter_title: text(),
    twitter_description: text(),
    canonical_url: text(),
    og_image: text(),
    twitter_image: text(),
  };
}

export type SharingFields = Record<keyof ReturnType<typeof sharingColumns>, string | null>;

// Keep the same allowlist on both sides of the API. Drizzle omits undefined
// values on edit and clears a saved override only on an explicit null.
export function sharingFields(row: Partial<SharingFields>) {
  return {
    meta_title: row.meta_title,
    meta_description: row.meta_description,
    og_title: row.og_title,
    og_description: row.og_description,
    twitter_title: row.twitter_title,
    twitter_description: row.twitter_description,
    canonical_url: row.canonical_url,
    og_image: row.og_image,
    twitter_image: row.twitter_image,
  };
}
