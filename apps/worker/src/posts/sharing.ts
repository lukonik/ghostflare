import type { SharingFields } from "@ghostflare/database";
import { z } from "zod";

export const metadataText = (limit: number) =>
  z
    .string()
    .refine((value) => value.length <= 2 * limit && Array.from(value).length <= limit)
    .transform((value) => (value === "" ? null : value))
    .nullish();

export const sharingAttributes = {
  meta_title: metadataText(300),
  meta_description: metadataText(500),
  og_title: metadataText(300),
  og_description: metadataText(500),
  twitter_title: metadataText(300),
  twitter_description: metadataText(500),
  canonical_url: metadataText(2000),
  og_image: metadataText(2000),
  twitter_image: metadataText(2000),
};

// Ghost expands site-relative metadata on save. The Worker never fetches
// external images to inspect dimensions.
export function sharingUrl(value: string | null | undefined, origin: string) {
  if (!value || /[\s\\\p{Cc}]/u.test(value)) return;
  const local = /^\/(?!\/)/.test(value);
  if (!local && !/^https?:\/\/[^/]/i.test(value)) return;
  const absolute = local ? origin + value : value;
  const url = URL.parse(absolute);
  if (!url || url.username || url.password || Array.from(absolute).length > 2000) return;
  return absolute;
}

export function resolveSharingUrls(input: Partial<SharingFields>, origin: string) {
  for (const key of ["canonical_url", "og_image", "twitter_image"] as const) {
    if (!input[key]) continue;
    const absolute = sharingUrl(input[key], origin);
    if (!absolute) return false;
    input[key] = absolute;
  }
  return true;
}
