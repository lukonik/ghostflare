import { expect, it, vi } from "vitest";
import { memberBuilders } from "../member-fixture";

// Ghost packages/testing/test-data/test/builders.test.ts:80-87.
const timestamp = "2026-01-02T03:04:05.000Z";

function builders() {
  let id = 0;
  let uuid = 0;
  const hexadecimal = vi.fn(() => String(++id).padStart(16, "0"));
  const alphanumeric = vi.fn((length: number) => "ABC123xY".slice(0, length));
  const email = vi.fn(() => "Ada.Test@Example.COM");
  const { label, member } = memberBuilders({
    now: () => new Date(timestamp),
    hexadecimal,
    uuid: () => "00000000-0000-4000-8000-" + String(++uuid).padStart(12, "0"),
    adjective: () => "Bright",
    noun: () => "Sky",
    alphanumeric,
    firstName: () => "Ada",
    lastName: () => "Test",
    email,
  });
  return { label, member, hexadecimal, alphanumeric, email };
}

it("generates the full label and free member defaults", () => {
  const { label, member, hexadecimal, alphanumeric, email } = builders();
  expect(label()).toStrictEqual({
    id: "695735a50000000000000001",
    name: "Bright Sky",
    slug: "bright-sky-abc123",
    created_at: timestamp,
    updated_at: timestamp,
  });
  expect(member()).toStrictEqual({
    id: "695735a50000000000000002",
    transient_id: "00000000-0000-4000-8000-000000000001",
    uuid: "00000000-0000-4000-8000-000000000002",
    name: "Ada Test",
    email: "ada.test@example.com",
    status: "free",
    note: null,
    subscribed: false,
    labels: [],
    tiers: [],
    newsletters: [],
    subscriptions: [],
    email_count: 0,
    email_opened_count: 0,
    email_open_rate: null,
    geolocation: null,
    last_seen_at: null,
    last_commented_at: null,
    created_at: timestamp,
    updated_at: timestamp,
  });
  const options = { length: 16, casing: "lower", prefix: "" };
  expect(hexadecimal.mock.calls).toEqual([[options], [options]]);
  expect(alphanumeric.mock.calls).toEqual([[6]]);
  expect(email.mock.calls).toEqual([[{ firstName: "Ada", lastName: "Test" }]]);
});

it("attaches label entities to members and keeps generated slug and email", () => {
  const { label, member, email } = builders();
  const vip = label({ name: "VIP" });
  const labels = [vip];
  const built = member({ name: "Alice Alpha", labels });

  expect(email.mock.calls).toEqual([[{ firstName: "Ada", lastName: "Test" }]]);
  expect(built.labels).toEqual([vip]);
  expect(built.email).toContain("@");
  expect(member.many([{ name: "A" }, { name: "B" }]).map((row) => row.name)).toEqual(["A", "B"]);
  expect(built.name).toBe("Alice Alpha");
  expect(built.email).toBe("ada.test@example.com");
  expect(built.labels).toBe(labels);
  expect(built.labels[0]).toBe(vip);
  expect(vip.name).toBe("VIP");
  expect(vip.slug).toBe("bright-sky-abc123");
});

it("generates defaults even for overridden fields and preserves supplied references", () => {
  const { label, member, hexadecimal, alphanumeric, email } = builders();
  const count = { members: 3 };
  const labels = label.many([{ id: "first", count, slug: "custom" }, { name: "Second" }]);
  expect(labels.map((row) => row.id)).toEqual(["first", "695735a50000000000000002"]);
  expect(labels[0].count).toBe(count);
  expect(labels[0].slug).toBe("custom");
  expect(alphanumeric).toHaveBeenCalledTimes(2);

  const overrides = {
    id: "reader",
    name: null,
    avatar_image: "/avatar.png",
    email: "Custom@Example.COM",
    status: "paid" as const,
    subscribed: true,
    labels,
    tiers: [{ id: "t", name: "Gold", slug: "gold", active: true, type: "paid" as const }],
    newsletters: [{ id: "n", uuid: "u", name: "News", slug: "news", status: "active" }],
    subscriptions: [{ id: "s" }],
    email_open_rate: 50,
  };
  const built = member(overrides);
  expect(built).toMatchObject(overrides);
  for (const key of ["labels", "tiers", "newsletters", "subscriptions"] as const) {
    expect(built[key]).toBe(overrides[key]);
  }
  expect(email).toHaveBeenCalledWith({ firstName: "Ada", lastName: "Test" });
  expect(hexadecimal).toHaveBeenCalledTimes(3);
});

it("indexes both numeric batches and skips empty batches", () => {
  const { label, member, hexadecimal } = builders();
  expect(label.many([])).toEqual([]);
  expect(label.many(0)).toEqual([]);
  expect(member.many([])).toEqual([]);
  expect(member.many(0)).toEqual([]);
  expect(hexadecimal).not.toHaveBeenCalled();
  expect(label.many(2, (i) => ({ name: "L" + i })).map((row) => row.name)).toEqual(["L0", "L1"]);
  const rows = member.many(2, (i) => ({ email_count: i + 1 }));
  expect(rows.map((row) => row.email_count)).toEqual([1, 2]);
  expect(rows.map((row) => row.id)).toEqual([
    "695735a50000000000000003",
    "695735a50000000000000004",
  ]);
  expect(new Set(rows.flatMap((row) => [row.transient_id, row.uuid])).size).toBe(4);
});

it("isolates default collections across explicit rows and subsequent calls", () => {
  const { label, member } = builders();
  const rows = member.many([{}, {}]);

  const copy = structuredClone(rows);
  if (import.meta.env.MODE === "changed-member") {
    copy[1].labels = copy[0].labels;
  }
  copy[0].labels.push(label());
  expect(copy[1].labels).toStrictEqual([]);
  function checkCollections([first, second]: typeof rows) {
    first.labels.push(label());
    first.tiers.push({ id: "t", name: "Free", slug: "free", type: "free", active: true });
    first.newsletters.push({ id: "n", uuid: "u", name: "News", slug: "news", status: "active" });
    first.subscriptions.push({ id: "s" });
    for (const key of ["labels", "tiers", "newsletters", "subscriptions"] as const) {
      expect(first[key]).toHaveLength(1);
    }
    for (const row of [second, member(), ...member.many(2)]) {
      expect(row.labels).toStrictEqual([]);
      expect(row.tiers).toStrictEqual([]);
      expect(row.newsletters).toStrictEqual([]);
      expect(row.subscriptions).toStrictEqual([]);
    }
  }
  checkCollections(rows);
  checkCollections([member(), member()]);
  checkCollections(member.many(2));
});
