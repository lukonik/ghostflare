// Ghost packages/testing/test-data/src/builders/{label,member}.ts with controlled Faker and clock.
type Generators = {
  now: () => Date;
  hexadecimal: (options: { length: number; casing: "lower"; prefix: "" }) => string;
  uuid: () => string;
  adjective: () => string;
  noun: () => string;
  alphanumeric: (length: number) => string;
  firstName: () => string;
  lastName: () => string;
  email: (names: { firstName: string; lastName: string }) => string;
};

type Label = {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  updated_at: string;
  count?: { members: number };
};

type Tier = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  type: "free" | "paid";
};

type Newsletter = {
  id: string;
  uuid: string;
  name: string;
  slug: string;
  status: string;
};

function builder<Row extends object>(defaults: () => Row) {
  type Overrides = Partial<Row>;
  function build(overrides: Overrides = {}) {
    return { ...defaults(), ...overrides };
  }

  function many(input: Overrides[]): Row[];
  function many(count: number, overrides?: (index: number) => Overrides): Row[];
  function many(input: number | Overrides[], overrides?: (index: number) => Overrides) {
    return typeof input === "number"
      ? Array.from({ length: input }, (_, index) => build(overrides?.(index)))
      : input.map((row) => build(row));
  }
  build.many = many;
  return build;
}

export function memberBuilders(generate: Generators) {
  function id() {
    const seconds = Math.floor(generate.now().getTime() / 1000).toString(16);
    return seconds + generate.hexadecimal({ length: 16, casing: "lower", prefix: "" });
  }

  const label = builder<Label>(() => {
    const now = generate.now();
    const timestamp = now.toISOString();
    const name = `${generate.adjective()} ${generate.noun()}`;
    const slug = name
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s-]+/g, "-")
      .replace(/^-|-$/g, "");

    return {
      id: id(),
      name,
      slug: `${slug}-${generate.alphanumeric(6).toLowerCase()}`,
      created_at: timestamp,
      updated_at: timestamp,
    };
  });

  function memberDefaults() {
    const now = generate.now();
    const timestamp = now.toISOString();
    const firstName = generate.firstName();
    const lastName = generate.lastName();

    return {
      id: id(),
      transient_id: generate.uuid(),
      uuid: generate.uuid(),
      name: `${firstName} ${lastName}` as string | null,
      email: generate.email({ firstName, lastName }).toLowerCase(),
      status: "free" as "free" | "paid" | "comped" | "gift",
      note: null as string | null,
      subscribed: false,
      labels: [] as Label[],
      tiers: [] as Tier[],
      newsletters: [] as Newsletter[],
      subscriptions: [] as unknown[],
      email_count: 0,
      email_opened_count: 0,
      email_open_rate: null as number | null,
      geolocation: null as string | null,
      last_seen_at: null as string | null,
      last_commented_at: null as string | null,
      created_at: timestamp,
      updated_at: timestamp,
    };
  }

  type Member = ReturnType<typeof memberDefaults> & { avatar_image?: string };
  return { label, member: builder<Member>(memberDefaults) };
}
