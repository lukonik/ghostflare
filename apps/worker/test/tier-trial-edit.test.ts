import { expect, test } from "vitest";
import { editTierBody, tierBody } from "../src/auth/tiers";

test("Only an edit can clear a trial with null", () => {
  const input = { tiers: [{ trial_days: null }] };
  expect(editTierBody.parse(input)).toEqual({ tiers: [{ trial_days: 0 }] });
  expect(tierBody.safeParse(input).success).toBe(false);
});

test("An omitted trial stays absent and numbers pass through to tier validation", () => {
  for (const fields of [{ name: "Renamed" }, { trial_days: 7 }, { trial_days: 0 }]) {
    const input = { tiers: [fields] };
    expect(editTierBody.parse(input)).toStrictEqual(input);
  }
});

test.each(["7", "", false, [], {}])("Reject a nonnumeric trial value %j", (trial_days) => {
  expect(editTierBody.safeParse({ tiers: [{ trial_days }] }).success).toBe(false);
});
