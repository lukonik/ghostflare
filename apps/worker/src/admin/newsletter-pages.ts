import { getAdmin } from "./api";

type NewsletterPage<T> = {
  newsletters: T[];
  meta: {
    pagination: { next: number | null };
    newsletter_delivery_enabled?: boolean;
  };
};

// Admin caps even limit=all. Keep later subscriptions visible, and only
// request archives and counts for the staff directory.
export async function readNewsletters<T>(
  scope: "member" | "active" | "directory",
  signal?: AbortSignal,
) {
  const options =
    scope === "directory"
      ? "include=count.active_members%2Ccount.posts&limit=all"
      : "filter=status:active&limit=" + (scope === "member" ? "50" : "all");
  const path = "newsletters/?" + options;
  const first = await getAdmin<NewsletterPage<T>>(path, signal);
  const newsletters = [...first.newsletters];
  let current = first;
  for (let page = 2; current.meta.pagination.next !== null; page++) {
    if (current.meta.pagination.next !== page) throw new Error("Invalid newsletter pagination.");
    current = await getAdmin<NewsletterPage<T>>(path + "&page=" + page, signal);
    newsletters.push(...current.newsletters);
  }
  return { newsletters, deliveryEnabled: first.meta.newsletter_delivery_enabled === true };
}
