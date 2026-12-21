import type { StaffEnv } from "../auth/staff";

export const postEvents = [
  "post.added",
  "post.edited",
  "post.published",
  "post.published.edited",
  "post.unpublished",
  "post.deleted",
] as const;

// Workers fetch does not expose Ghost's connection-time DNS check. The
// operator must opt in to each receiver origin. Recheck on every delivery
// so removing an origin stops existing hooks as well as new registrations.
export function targetAllowed(
  env: Pick<StaffEnv, "WEBHOOK_ORIGINS" | "ADMIN_ORIGIN">,
  value: string,
) {
  const target = URL.parse(value);
  if (!target || target.username || target.password || target.hash) return false;
  if (!env.WEBHOOK_ORIGINS?.split(",").some((origin) => origin.trim() === target.origin))
    return false;
  if (target.protocol === "https:") return true;
  return (
    target.protocol === "http:" &&
    target.hostname === "127.0.0.1" &&
    URL.parse(env.ADMIN_ORIGIN ?? "")?.hostname === "127.0.0.1"
  );
}
