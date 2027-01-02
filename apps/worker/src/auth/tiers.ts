import { z } from "zod";
import {
  addTier,
  editTier,
  getTier,
  listTiers,
  TierInputError,
  type Tier,
} from "@ghostflare/database";
import { failure, forbidden, readBody, respond } from "./http";
import type { StaffContext, StaffEnv } from "./staff";
import type { AdminIdentity } from "./roles";

const tierFields = z
  .object({
    name: z.string().trim(),
    description: z.string().nullable(),
    slug: z.string(),
    type: z.enum(["free", "paid"]),
    active: z.boolean(),
    visibility: z.enum(["public", "none"]),
    welcome_page_url: z.string().nullable(),
    benefits: z.array(z.string()),
    currency: z.string(),
    monthly_price: z.number().nullable(),
    yearly_price: z.number().nullable(),
    trial_days: z.number(),
  })
  .partial();
export const tierBody = z.object({ tiers: z.tuple([tierFields]) });
// Ghost's trialDays setter clears an explicit null. Omission keeps the saved value.
const editFields = tierFields.extend({
  trial_days: z
    .number()
    .nullable()
    .transform((days) => days ?? 0)
    .optional(),
});
export const editTierBody = z.object({ tiers: z.tuple([editFields]) });

function serialize(tier: Tier) {
  const { currency, monthly_price, yearly_price, ...common } = tier;
  return tier.type === "paid" ? { ...common, currency, monthly_price, yearly_price } : common;
}

// Ghost returns product relations on members and posts, separately from
// the tier directory. Prices on computed post audiences use lowercase.
export function product(tier: Tier, computed = false) {
  const { benefits: _benefits, currency, ...fields } = tier;
  return {
    ...fields,
    currency: computed ? (currency?.toLowerCase() ?? null) : currency,
    monthly_price_id: null,
    yearly_price_id: null,
  };
}

export function postTiers(post: { visibility: string; tiers: Tier[] }, directory: Tier[]) {
  if (post.visibility === "tiers") return post.tiers.map((tier) => product(tier));
  return directory
    .filter((tier) => post.visibility !== "paid" || tier.type === "paid")
    .map((tier) => product(tier, true));
}

export async function browseTiers(url: URL, env: StaffEnv, admin: boolean) {
  const params = url.searchParams;
  let rows = await listTiers(env.DB, admin);
  for (const clause of params.get("filter")?.split("+") ?? []) {
    if (clause === "active:true" || clause === "active:false")
      rows = rows.filter((row) => row.active === (clause === "active:true"));
    else if (clause === "type:free" || clause === "type:paid")
      rows = rows.filter((row) => row.type === clause.slice(5));
    else if (clause === "visibility:public" || clause === "visibility:none")
      rows = rows.filter((row) => row.visibility === clause.slice(11));
    else return failure(400, "BadRequestError", "Invalid filter.");
  }
  // TiersAPI.browse returns the entire filtered directory as one page.
  const pagination = {
    page: 1,
    pages: 1,
    limit: rows.length,
    total: rows.length,
    prev: null,
    next: null,
  };
  return respond(200, { tiers: rows.map(serialize), meta: { pagination } });
}

export async function adminTiers(ctx: StaffContext, staff: AdminIdentity, id?: string) {
  const { env, request } = ctx;
  const url = new URL(request.url);
  const missing = () => failure(404, "NotFoundError", "Tier not found.");
  if (request.method === "GET") {
    if (staff.role === "Contributor") return forbidden(id ? "read" : "browse", "tiers", "products");
    if (!id) return browseTiers(url, env, true);
    const tier = await getTier(env.DB, id);
    return tier ? respond(200, { tiers: [serialize(tier)] }) : missing();
  }
  if (request.method !== (id ? "PUT" : "POST")) return;
  const refused = () => forbidden(id ? "edit" : "add", "tiers", "products");
  if (
    staff.role !== "Owner" &&
    staff.role !== "Administrator" &&
    staff.role !== "Admin Integration"
  )
    return refused();
  const input = await readBody(request);
  if (input instanceof Response) return input;
  const parsed = (id ? editTierBody : tierBody).safeParse(input);
  const invalid = (context?: string) =>
    failure(
      422,
      "ValidationError",
      id ? "Validation error, cannot edit tier." : "Validation error, cannot save tier.",
      context ? { context } : {},
    );
  if (!parsed.success) return invalid();
  const [fields] = parsed.data.tiers;
  if (id && !(await getTier(env.DB, id))) return missing();
  try {
    const tier = id
      ? await editTier(env.DB, id, fields, staff.id)
      : await addTier(env.DB, fields, staff.id);
    if (!tier) return refused();
    const response = respond(id ? 200 : 201, { tiers: [serialize(tier)] });
    response.headers.set("X-Cache-Invalidate", "/*");
    return response;
  } catch (error) {
    if (error instanceof TierInputError) return invalid(error.message);
    throw error;
  }
}
