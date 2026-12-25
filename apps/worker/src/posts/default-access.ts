import { z } from "zod";

export const postVisibility = z.enum(["public", "members", "paid", "tiers"]);
const tierIds = z.array(z.string().min(1));

// The Admin API serves the tier list as a JSON string. A previous selection
// remains saved even while another mode is active, but grants no access.
export function readDefaultAccess(mode: unknown, selection: unknown) {
  const visibility = postVisibility.safeParse(mode || "public");
  if (!visibility.success) return null;
  if (visibility.data !== "tiers") return { visibility: visibility.data, tiers: [] };
  if (typeof selection !== "string") return null;
  try {
    const ids = tierIds.safeParse(JSON.parse(selection));
    return ids.success
      ? { visibility: visibility.data, tiers: ids.data.map((id) => ({ id })) }
      : null;
  } catch {
    return null;
  }
}
