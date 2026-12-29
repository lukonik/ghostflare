import { expect, it } from "vitest";
import { browseResponse } from "../browse-response";

// Ghost packages/testing/test-data/test/envelopes.test.ts, with synthetic rows.
const members = Array.from({ length: 25 }, (_, n) => ({ n }));

function browseMembers(options: { page?: number; limit: number | "all" }) {
  const input = structuredClone(members);
  const response = browseResponse("members", input, options);
  expect(input).toStrictEqual(members);
  return response;
}

it("wraps two ordered tags on a single page", () => {
  const response = browseResponse("tags", [{ name: "A" }, { name: "B" }], { limit: 100 });
  expect(response).toStrictEqual({
    tags: [{ name: "A" }, { name: "B" }],
    meta: { pagination: { page: 1, limit: 100, pages: 1, total: 2, next: null, prev: null } },
  });
});

it("slices the second member page and links to both adjacent pages", () => {
  const original = browseMembers({ page: 2, limit: 10 });
  const response = structuredClone(original);
  if (import.meta.env.MODE === "changed-next") {
    response.meta.pagination.next = 2;
  }
  expect(original.meta.pagination.next).toBe(3);
  expect(response.meta.pagination.next, "meta.pagination.next").toBe(3);
  expect(response).toStrictEqual({
    members: members.slice(10, 20),
    meta: { pagination: { page: 2, limit: 10, pages: 3, total: 25, next: 3, prev: 1 } },
  });
});

it("returns every member on one page for limit all", () => {
  expect(browseMembers({ limit: "all" })).toStrictEqual({
    members,
    meta: { pagination: { page: 1, limit: "all", pages: 1, total: 25, next: null, prev: null } },
  });
});

it("defaults to one page of capacity 15 for an empty result", () => {
  expect(browseResponse("members", [])).toStrictEqual({
    members: [],
    meta: { pagination: { page: 1, limit: 15, pages: 1, total: 0, next: null, prev: null } },
  });
});

it("keeps the requested page past the end with no rows", () => {
  expect(browseMembers({ page: 4, limit: 10 })).toStrictEqual({
    members: [],
    meta: { pagination: { page: 4, limit: 10, pages: 3, total: 25, next: null, prev: 3 } },
  });
});

it("keeps page two and its previous link even when all members are returned", () => {
  expect(browseMembers({ page: 2, limit: "all" })).toStrictEqual({
    members,
    meta: { pagination: { page: 2, limit: "all", pages: 1, total: 25, next: null, prev: 1 } },
  });
});
