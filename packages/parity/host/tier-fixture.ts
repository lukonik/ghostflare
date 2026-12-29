// Ghost packages/testing/test-data/src/builders/tier.ts, API response only.
type TierValues = {
  now: () => Date;
  adjective: () => string;
  hex: (options: { length: number; casing: "lower"; prefix: "" }) => string;
  suffix: (length: number) => string;
};

type Tier = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  active: boolean;
  type: "free" | "paid";
  welcome_page_url: string | null;
  visibility: "public" | "none";
  trial_days: number;
  currency?: string;
  monthly_price?: number;
  yearly_price?: number;
  benefits: string[];
  created_at: string;
  updated_at: string;
};

export function tierBuilder(values: TierValues) {
  function tier(overrides: Partial<Tier> = {}): Tier {
    const now = values.now().toISOString();
    const name = `${values.adjective()} Tier`;
    const seconds = Math.floor(values.now().getTime() / 1000);
    const slug = name
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s-]+/g, "-")
      .replace(/^-|-$/g, "");

    return {
      id: seconds.toString(16) + values.hex({ length: 16, casing: "lower", prefix: "" }),
      name,
      slug: `${slug}-${values.suffix(6).toLowerCase()}`,
      description: null,
      active: true,
      type: "paid",
      welcome_page_url: null,
      visibility: "public",
      trial_days: 0,
      currency: "usd",
      monthly_price: 500,
      yearly_price: 5000,
      benefits: [],
      created_at: now,
      updated_at: now,
      ...overrides,
    };
  }

  function many(input: Partial<Tier>[]): Tier[];
  function many(count: number, overrides?: (index: number) => Partial<Tier>): Tier[];
  function many(input: number | Partial<Tier>[], overrides?: (index: number) => Partial<Tier>) {
    return typeof input === "number"
      ? Array.from({ length: input }, (_, index) => tier(overrides?.(index)))
      : input.map((item) => tier(item));
  }

  tier.many = many;
  return tier;
}
