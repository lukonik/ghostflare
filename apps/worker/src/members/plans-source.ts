// Source opens plans in a separate document. Close can return to the local
// homepage or an article, without replaying queries, fragments or Admin routes.
export function plansSource(referrer: string, origin: string) {
  if (!referrer) return null;
  try {
    const from = new URL(referrer);
    if (from.origin !== origin) return null;
    if (from.pathname === "/") return "/";
    const segment = /^\/([^/]+)\/$/.exec(from.pathname)?.[1];
    if (!segment) return null;
    const slug = decodeURIComponent(segment);
    if (!/^[\p{L}\p{N}-]+$/u.test(slug)) return null;
    if (["ghost", "amp", "feed", "rss", "unsubscribe"].includes(slug.toLowerCase())) return null;
    return from.pathname;
  } catch {
    return null;
  }
}
