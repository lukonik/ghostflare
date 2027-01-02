import { expect, test } from "vitest";
import { tierBody } from "../src/auth/tiers";

test("An explicit null trial becomes zero on both creation and edit", () => {
  const input = { tiers: [{ trial_days: null }] };
  expect(tierBody.parse(input)).toStrictEqual({ tiers: [{ trial_days: 0 }] });
});

test("An omitted trial stays absent and numbers pass through to tier validation", () => {
  for (const fields of [{ name: "Renamed" }, { trial_days: 7 }, { trial_days: 0 }]) {
    const input = { tiers: [fields] };
    expect(tierBody.parse(input)).toStrictEqual(input);
  }
});

test.each(["0", "7", "", false, [], {}])("Reject a nonnumeric trial value %j", (trial_days) => {
  expect(tierBody.safeParse({ tiers: [{ trial_days }] }).success).toBe(false);
});
