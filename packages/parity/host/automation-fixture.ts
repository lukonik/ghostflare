// Ghost packages/testing/test-data/src/builders/automation.ts, Admin list response only.
type Automation = {
  id: string;
  name: string;
  description: string;
  slug: string;
  status: "active" | "inactive" | "archived";
  stats?: {
    last_run_created_at: string | null;
    total_run_count: number;
    in_progress_run_count: number;
  };
};

type AutomationValues = {
  now: () => Date;
  adjective: () => string;
  noun: () => string;
  hex: (options: { length: number; casing: "lower"; prefix: "" }) => string;
  sentence: () => string;
  suffix: (length: number) => string;
};

export function automationBuilder(values: AutomationValues) {
  function automation(overrides: Partial<Automation> = {}): Automation {
    const name = `${values.adjective()} ${values.noun()} flow`;
    const slug = name
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s-]+/g, "-")
      .replace(/^-|-$/g, "");
    const timestamp = Math.floor(values.now().getTime() / 1000).toString(16);
    return {
      id: timestamp + values.hex({ length: 16, casing: "lower", prefix: "" }),
      name,
      description: values.sentence(),
      slug: `${slug}-${values.suffix(6).toLowerCase()}`,
      status: "inactive",
      stats: {
        last_run_created_at: null,
        total_run_count: 0,
        in_progress_run_count: 0,
      },
      ...overrides,
    };
  }

  function many(input: Partial<Automation>[]): Automation[];
  function many(count: number, overrides?: (index: number) => Partial<Automation>): Automation[];
  function many(
    input: number | Partial<Automation>[],
    overrides?: (index: number) => Partial<Automation>,
  ) {
    return typeof input === "number"
      ? Array.from({ length: input }, (_, index) => automation(overrides?.(index)))
      : input.map((item) => automation(item));
  }

  automation.many = many;
  return automation;
}
