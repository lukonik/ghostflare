// Synthetic inputs for the host equivalents of Ghost test-data's factory and utils.
export type IdentityValues = {
  now: () => Date;
  hex: (options: { length: 16; casing: "lower"; prefix: "" }) => string;
};
export function generateId(values: IdentityValues) {
  return (
    Math.floor(values.now().getTime() / 1000).toString(16) +
    values.hex({ length: 16, casing: "lower", prefix: "" })
  );
}
export function generateSlug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "");
}
export function fixtureBuilder<T extends object>(defaults: () => T) {
  function build(overrides: Partial<T> = {}): T {
    return { ...defaults(), ...overrides };
  }
  function many(list: Partial<T>[]): T[];
  function many(count: number, overrides?: (index: number) => Partial<T>): T[];
  function many(input: number | Partial<T>[], overrides?: (index: number) => Partial<T>) {
    if (typeof input === "number")
      return Array.from({ length: input }, (_, index) => build(overrides?.(index)));
    return input.map((item) => build(item));
  }
  return Object.assign(build, { many });
}
