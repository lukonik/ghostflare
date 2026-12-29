import { expect, it, vi } from "vitest";
import { automationBuilder } from "../automation-fixture";

const instant = "2026-01-02T03:04:05.000Z";

function controlledAutomation() {
  const values = {
    adjective: vi.fn(() => "Bright!"),
    noun: vi.fn(() => "Blue  Sky"),
    now: vi.fn(() => new Date(instant)),
    hex: vi.fn(() => "0123456789abcdef"),
    sentence: vi.fn(() => "Example."),
    suffix: vi.fn((length: number) => "AbC123suffix".slice(0, length)),
  };
  return { automation: automationBuilder(values), values };
}

// Ghost packages/testing/test-data/test/builders.test.ts:107-110.
it("builds automations", () => {
  const { automation } = controlledAutomation();
  expect(automation({ status: "active" }).status).toBe("active");
  expect(automation().slug).toBeTruthy();
});

it("returns exactly six list fields with fresh zero counts", () => {
  const { automation, values } = controlledAutomation();
  const original = automation();
  const built = { ...original, stats: { ...original.stats! } };
  if (import.meta.env.MODE === "changed-automation") {
    built.stats.total_run_count = 1;
  }
  expect(original.stats?.total_run_count).toBe(0);
  expect(built.stats.total_run_count).toBe(0);
  expect(built).toStrictEqual({
    id: "695735a50123456789abcdef",
    name: "Bright! Blue  Sky flow",
    description: "Example.",
    slug: "bright-blue-sky-flow-abc123",
    status: "inactive",
    stats: {
      last_run_created_at: null,
      total_run_count: 0,
      in_progress_run_count: 0,
    },
  });
  expect(values.hex).toHaveBeenCalledWith({ length: 16, casing: "lower", prefix: "" });
  expect(values.suffix).toHaveBeenCalledWith(6);
});

it("generates defaults before applying shallow overrides", () => {
  const { automation, values } = controlledAutomation();
  const stats = { last_run_created_at: instant, total_run_count: 4, in_progress_run_count: 2 };
  const overrides = {
    id: "fixed",
    name: "Custom",
    description: "Changed.",
    slug: "custom",
    status: "archived" as const,
    stats,
  };
  const row = automation(overrides);
  expect(row).toStrictEqual(overrides);
  expect(row.stats).toBe(stats);
  for (const generator of Object.values(values)) {
    expect(generator).toHaveBeenCalledTimes(1);
  }
  expect(automation({ name: "New" }).slug).toBe("bright-blue-sky-flow-abc123");
});

it("builds ordered batches with independent stats even for identical generated values", () => {
  const { automation, values } = controlledAutomation();
  const indexed = vi.fn((index: number) => ({ name: String(index) }));
  expect(automation.many([])).toEqual([]);
  expect(automation.many(0, indexed)).toEqual([]);
  expect(indexed).not.toHaveBeenCalled();
  for (const generator of Object.values(values)) {
    expect(generator).not.toHaveBeenCalled();
  }

  const explicit = automation.many([{ name: "New" }, { status: "archived" }]);
  expect(explicit.map(({ name, status }) => [name, status])).toEqual([
    ["New", "inactive"],
    ["Bright! Blue  Sky flow", "archived"],
  ]);
  const numbered = automation.many(2, indexed);
  expect(numbered.map((row) => row.name)).toEqual(["0", "1"]);
  expect(indexed.mock.calls).toEqual([[0], [1]]);
  const counted = automation.many(2);
  expect(counted).toHaveLength(2);
  for (const row of [...explicit, ...numbered, ...counted, automation(), automation()]) {
    expect(row.stats).toStrictEqual({
      last_run_created_at: null,
      total_run_count: 0,
      in_progress_run_count: 0,
    });
    row.stats!.total_run_count++;
  }
  expect(automation().stats?.total_run_count).toBe(0);
  for (const generator of Object.values(values)) {
    expect(generator).toHaveBeenCalledTimes(9);
  }
});
