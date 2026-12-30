import { topReportedCommenters } from "@ghostflare/database";
import { z } from "zod";
import { failure, respond } from "../auth/http";
import type { AdminIdentity } from "../auth/roles";
import type { StaffContext } from "../auth/staff";

const day = 86_400_000;
const maxDays = 3660;
const options = z.strictObject({
  date_from: z.iso.date().optional(),
  date_to: z.iso.date(),
  timezone: z.literal("UTC").optional(),
  filter: z.string(),
  limit: z.string().optional(),
});

function invalid(context: string) {
  return failure(422, "ValidationError", "Invalid comments stats options.", { context });
}

export async function topCommenters(ctx: StaffContext, staff: AdminIdentity) {
  if (!["Owner", "Administrator", "Super Editor"].includes(staff.role))
    return failure(403, "NoPermissionError", "You do not have permission to browse comments");

  // Only the complete reported-comments expression is supported. Never drop a
  // second condition or choose between conflicting query parameters.
  const query = new URL(ctx.request.url).searchParams;
  const input = Object.fromEntries(query);
  if (query.size !== Object.keys(input).length || input.filter !== "count.reports:>0")
    return failure(400, "BadRequestError", "Error parsing filter");
  const parsed = options.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0].message);
  const { date_from, date_to, limit } = parsed.data;

  // Ghost's maxLimitCap runs before option validation, including for "all".
  const requested = limit ?? "25";
  const numeric = Number.parseInt(requested, 10);
  const capped = requested && (Number.isNaN(numeric) || numeric > 100) ? "100" : requested;
  if (!/^\d+$/.test(capped))
    return failure(422, "ValidationError", "Validation (matches) failed for limit", {
      context: "undefined.limit",
    });
  if (Number(capped) < 1) return invalid("Too small: expected number to be >=1");

  const tomorrow = new Date(Date.now() + day).toISOString().slice(0, 10);
  if (date_to > tomorrow) return invalid("date_to must not be later than tomorrow.");
  const until = Date.parse(date_to) + day;
  const from = date_from ? Date.parse(date_from) : until - maxDays * day;
  if (from >= until) return invalid("date_from must be on or before date_to.");
  if (until - from > maxDays * day) return invalid("The date range must not exceed 3660 days.");

  const rows = await topReportedCommenters(ctx.env.DB, {
    from: new Date(from).toISOString(),
    until: new Date(until).toISOString(),
    limit: Number(capped),
  });
  // The private reference disables Gravatar. No member email is needed.
  const stats = rows.map((row) => ({ ...row, avatar_image: null }));
  return respond(200, { stats, meta: { filters: true } });
}
