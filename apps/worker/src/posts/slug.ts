export function slugify(value: string) {
  const slug =
    value
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 180)
      .replace(/^-|-$/g, "") || "untitled";
  return ["ghost", "amp", "rss"].includes(slug) ? slug + "-post" : slug;
}
