import { failure, forbidden, respond } from "./http";
import type { StaffRole } from "./roles";

// Ghost validates the decoded path option before checking resource permission.
// Job IDs are opaque host labels, not necessarily UUIDs.
export function upgradeStatus(role: StaffRole, segment?: string) {
  let id: string | undefined;
  try {
    if (segment !== undefined) id = decodeURIComponent(segment);
  } catch {
    return failure(400, "BadRequestError", "Invalid upgrade job identifier.");
  }
  if (id !== undefined && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id))
    return failure(422, "ValidationError", "Validation error, cannot read upgrade.", {
      context: "Expected a job id from this host.",
    });
  if (role !== "Owner" && role !== "Administrator")
    return forbidden(id === undefined ? "browse" : "read", "upgrades");

  const result =
    id === undefined ? { supported: false, reason: "not-configured" } : { id, state: "unknown" };
  return respond(200, { upgrades: [result] });
}
