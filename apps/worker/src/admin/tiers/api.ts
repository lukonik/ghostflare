import { useQuery } from "@tanstack/react-query";
import { adminRequest, getAdmin } from "../api";

export interface TierReference {
  id: string;
  name?: string;
  type?: "paid" | "free";
}

export interface Tier extends TierReference {
  name: string;
  type: "paid" | "free";
  active: boolean;
  description: string | null;
  currency: string | null;
  monthly_price: number | null;
  yearly_price: number | null;
  benefits: string[];
}

export const tiersKey = ["admin", "tiers"];

export function useTiers() {
  return useQuery({
    queryKey: tiersKey,
    queryFn: async () => (await getAdmin<{ tiers: Tier[] }>("tiers/?limit=all")).tiers,
  });
}

export async function saveTier(tier: Omit<Tier, "id" | "active">, id?: string) {
  const path = id ? `tiers/${encodeURIComponent(id)}/` : "tiers/";
  const { tiers } = JSON.parse(
    await adminRequest(path, id ? "PUT" : "POST", { tiers: [tier] }),
  ) as { tiers: Tier[] };
  if (!tiers[0]) throw new Error("The tier could not be saved.");
  return tiers[0];
}
