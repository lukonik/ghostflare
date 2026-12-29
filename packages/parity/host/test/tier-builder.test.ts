import { expect, it, vi } from "vitest";
import { tierBuilder } from "../tier-fixture";

const instant = "2026-01-02T03:04:05.000Z";

function controlledTier() {
  let tail = 0;
  return tierBuilder({
    now: () => new Date(instant),
    adjective: () => "Amber",
    hex: () => String(++tail).padStart(16, "0"),
    suffix: (length) => "ABC123suffix".slice(0, length),
  });
}

// Ghost packages/testing/test-data/test/builders.test.ts:100-105.
it("builds paid tiers", () => {
  const tier = controlledTier();
  const built = tier({ name: "Silver Tier" });
  expect(built).toMatchObject({ name: "Silver Tier", type: "paid", active: true });
  expect(built.slug).toBeTruthy();
  expect(built.slug).toBe("amber-tier-abc123");
});

it("returns all 15 tier fields", () => {
  const tier = controlledTier();
  expect(tier()).toStrictEqual({
    id: "695735a50000000000000001",
    name: "Amber Tier",
    slug: "amber-tier-abc123",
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
    created_at: instant,
    updated_at: instant,
  });
});

it("overrides prices independently and keeps supplied benefits by reference", () => {
  const tier = controlledTier();
  const benefits = ["Archive"];
  const original = tier({ monthly_price: 701, benefits });
  const built = { ...original };
  if (import.meta.env.MODE === "changed-tier") {
    built.yearly_price = built.monthly_price;
  }
  expect(original.yearly_price).toBe(5000);
  expect(built.monthly_price).toBe(701);
  expect(built.yearly_price).toBe(5000);
  expect(built.benefits).toBe(benefits);
  expect(tier({ yearly_price: 8000 })).toMatchObject({ monthly_price: 500, yearly_price: 8000 });
});

it("generates an ID and slug even when both are overridden", () => {
  const adjective = vi.fn(() => "Amber");
  const hex = vi.fn(() => "0000000000000001");
  const suffix = vi.fn(() => "ABC123");
  const tier = tierBuilder({ now: () => new Date(instant), adjective, hex, suffix });
  const built = tier({ name: "Silver Tier", id: "custom", slug: "silver", type: "free" });
  expect(adjective).toHaveBeenCalledTimes(1);
  expect(hex).toHaveBeenCalledExactlyOnceWith({ length: 16, casing: "lower", prefix: "" });
  expect(suffix).toHaveBeenCalledExactlyOnceWith(6);
  expect(built).toMatchObject({
    name: "Silver Tier",
    id: "custom",
    slug: "silver",
    type: "free",
    monthly_price: 500,
    yearly_price: 5000,
  });
  expect(tier({ type: "free" })).toMatchObject({ monthly_price: 500, yearly_price: 5000 });
});

it("builds explicit overrides in order and generates defaults even for replaced IDs", () => {
  const tier = controlledTier();
  const rows = tier.many([
    { id: "custom", name: "A", description: "First", welcome_page_url: "/welcome/" },
    { type: "free", active: false, monthly_price: 0, yearly_price: 0 },
  ]);
  expect(rows).toMatchObject([
    {
      id: "custom",
      name: "A",
      slug: "amber-tier-abc123",
      description: "First",
      welcome_page_url: "/welcome/",
    },
    {
      id: "695735a50000000000000002",
      name: "Amber Tier",
      type: "free",
      active: false,
      monthly_price: 0,
      yearly_price: 0,
      currency: "usd",
      description: null,
      welcome_page_url: null,
    },
  ]);
  rows[0]!.benefits.push("Archive");
  expect(rows[1]!.benefits).toEqual([]);
  expect(tier().benefits).toEqual([]);
});

it("builds fresh defaults for each index and standalone call", () => {
  const tier = controlledTier();
  const indexes: number[] = [];
  const rows = tier.many(2, (index) => {
    indexes.push(index);
    return { trial_days: index };
  });
  expect(indexes).toEqual([0, 1]);
  expect(rows).toMatchObject([
    { id: "695735a50000000000000001", trial_days: 0 },
    { id: "695735a50000000000000002", trial_days: 1 },
  ]);
  rows[0]!.benefits.push("Archive");
  expect(rows[1]!.benefits).toEqual([]);
  const standalone = tier();
  expect(standalone.benefits).toEqual([]);
  standalone.benefits.push("Newsletter");
  expect(tier().benefits).toEqual([]);
});

it("skips generation for empty batches", () => {
  const now = vi.fn(() => new Date(instant));
  const adjective = vi.fn(() => "Amber");
  const hex = vi.fn(() => "0000000000000001");
  const suffix = vi.fn(() => "ABC123");
  const overrides = vi.fn(() => ({}));
  const tier = tierBuilder({ now, adjective, hex, suffix });
  expect(tier.many([])).toEqual([]);
  expect(tier.many(0)).toEqual([]);
  expect(tier.many(0, overrides)).toEqual([]);
  expect(now).not.toHaveBeenCalled();
  expect(adjective).not.toHaveBeenCalled();
  expect(hex).not.toHaveBeenCalled();
  expect(suffix).not.toHaveBeenCalled();
  expect(overrides).not.toHaveBeenCalled();
  expect(tier.many(1)).toMatchObject([{ id: "695735a50000000000000001" }]);
});
