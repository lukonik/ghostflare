import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { composeLabsBootOverrides } from "../boot-composition";
import { settingsResponse } from "../boot-fixture";
import { createSharedViews } from "../shared-views";

const at = "2026-04-03T06:00:00.000Z";
const labs = { automations: true };
const first = { name: "Editor's Pick", route: "members", filter: { filter: "status:free" } };
const second = { name: "Editors Pick", route: "members", filter: { filter: "status:paid" } };
const third = { name: "É !", route: "members", filter: { filter: "label:test" } };
const remaining = [
  { ...first, route: "posts" },
  { ...second, route: "pages" },
  { ...first, filter: { filter: "" } },
  { ...first, filter: { filter: 1 } },
  { ...first, name: 5 },
  { route: "members", filter: null },
  null,
  42,
  [],
];
const mixed = JSON.stringify(
  [remaining[0], first, remaining[1], second, ...remaining.slice(2), third],
  null,
  2,
);
const compact = JSON.stringify(remaining);
const settings = (shared_views: string) => settingsResponse({ settings: { shared_views } });
const shared = (value: unknown) => ({ key: "shared_views", value });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(at), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("projects static views after labs and lists only filtered member views in declaration order", () => {
  const store = createSharedViews();
  const source = settings(mixed);
  const snapshot = structuredClone(source);
  const { browseSettings } = composeLabsBootOverrides(labs, {
    browseSettings: { response: source, responseStatus: 202 },
  });
  expect(browseSettings.responseStatus).toBe(202);
  const body = browseSettings.response as typeof source;
  const before = structuredClone(body);
  store.declareSharedViews(body);
  const result = store.withStoredSharedViews(body) as typeof source;
  const observed = structuredClone(result);
  if (import.meta.env.MODE === "changed-static-projection") {
    observed.settings.find((row) => row.key === "shared_views")!.value = mixed;
  }
  expect(observed).toStrictEqual(settingsResponse({ labs, settings: { shared_views: compact } }));
  const next = store.withStoredSharedViews(body) as typeof source;
  expect(next).toStrictEqual(result);
  expect(next).not.toBe(result);
  expect(next.settings).not.toBe(result.settings);
  expect(result).not.toBe(body);
  expect(result.settings).not.toBe(body.settings);
  expect(result.meta).toBe(body.meta);
  for (const [index, row] of body.settings.entries()) {
    if (row.key === "shared_views") expect(result.settings[index]).not.toBe(row);
    else expect(result.settings[index]).toBe(row);
  }
  const { segments } = store.segmentsResponse();
  expect(segments).toStrictEqual([
    {
      id: "000000000000000000000001",
      name: "Editor's Pick",
      slug: "editors-pick",
      filter: "status:free",
      created_at: at,
      updated_at: at,
    },
    {
      id: "000000000000000000000002",
      name: "Editors Pick",
      slug: "editors-pick-2",
      filter: "status:paid",
      created_at: at,
      updated_at: at,
    },
    {
      id: "000000000000000000000003",
      name: "É !",
      slug: "segment",
      filter: "label:test",
      created_at: at,
      updated_at: at,
    },
  ]);
  const again = store.segmentsResponse();
  expect(again.segments).not.toBe(segments);
  segments.forEach((segment, index) => expect(again.segments[index]).toBe(segment));
  segments.pop();
  expect(store.segmentsResponse()).toStrictEqual(again);
  expect(body).toStrictEqual(before);
  expect(source).toStrictEqual(snapshot);
});

it("leaves deferred settings intact on both resolutions without declaring their segments", async () => {
  const store = createSharedViews();
  const source = settings(mixed);
  const snapshot = structuredClone(source);
  const callback = vi.fn(async () => source);
  const { browseSettings } = composeLabsBootOverrides(labs, {
    browseSettings: { response: callback, responseStatus: 202 },
  });
  const { response } = browseSettings;
  store.declareSharedViews(response);
  expect(callback).not.toHaveBeenCalled();
  expect(browseSettings.responseStatus).toBe(202);
  if (typeof response !== "function") throw new Error("Expected lazy settings");
  for (let call = 1; call <= 2; call++) {
    const body = await response(new Request("https://ghost.test/settings/"));
    expect(callback).toHaveBeenCalledTimes(call);
    const result = store.withStoredSharedViews(body);
    expect(result).toBe(body);
    expect(result).toStrictEqual(settingsResponse({ labs, settings: { shared_views: mixed } }));
    const observed = store.segmentsResponse();
    if (import.meta.env.MODE === "changed-deferred-segments") {
      const eager = createSharedViews();
      eager.declareSharedViews(body);
      observed.segments = eager.segmentsResponse().segments;
    }
    expect(observed).toStrictEqual({ segments: [] });
  }
  expect(source).toStrictEqual(snapshot);
});

it("declares only the first matching row and projects every matching row without inserting one", () => {
  const store = createSharedViews();
  const body = { settings: [null, { ...shared(mixed), marker: true }, shared("[]")] };
  const snapshot = structuredClone(body);
  store.declareSharedViews(body);
  const prior = store.segmentsResponse().segments;
  expect(prior).toHaveLength(3);
  const missing = { settings: [{ key: "title", value: "Local" }] };
  expect(store.withStoredSharedViews(missing)).toStrictEqual(missing);
  for (const input of [() => settings("[]"), missing, { settings: [shared(null), shared("[]")] }]) {
    store.declareSharedViews(input);
    expect(store.withStoredSharedViews(body)).toStrictEqual({
      settings: [null, { ...shared(compact), marker: true }, shared(compact)],
    });
    prior.forEach((segment, index) =>
      expect(store.segmentsResponse().segments[index]).toBe(segment),
    );
  }
  expect(body).toStrictEqual(snapshot);
});

it("reuses previous matches and reserves dropped slugs during replacement", () => {
  const store = createSharedViews();
  store.declareSharedViews(settings(mixed));
  const previous = store.segmentsResponse().segments;
  store.declareSharedViews(settings(mixed));
  previous.forEach((segment, index) =>
    expect(store.segmentsResponse().segments[index]).toBe(segment),
  );
  const changed = { ...second, filter: { filter: "status:other" } };
  store.declareSharedViews(settings(JSON.stringify([second, second, changed])));
  const { segments } = store.segmentsResponse();
  expect(segments).toHaveLength(3);
  expect(segments[0]).toBe(previous[1]);
  expect(segments[1]).toBe(previous[1]);
  expect(segments[2]).toStrictEqual({
    id: "000000000000000000000004",
    name: "Editors Pick",
    slug: "editors-pick-3",
    filter: "status:other",
    created_at: at,
    updated_at: at,
  });
  expect(store.withStoredSharedViews(settings(mixed))).toStrictEqual(settings("[]"));
});

it("keeps invalid and non-array declarations verbatim while clearing segments and continuing hexadecimal IDs", () => {
  const store = createSharedViews();
  for (const value of ["[", " { } ", "null"]) {
    store.declareSharedViews(settings(mixed));
    expect(store.segmentsResponse().segments).toHaveLength(3);
    store.declareSharedViews(settings(value));
    expect(store.segmentsResponse()).toStrictEqual({ segments: [] });
    expect(store.withStoredSharedViews(settings(mixed))).toStrictEqual(settings(value));
  }
  store.declareSharedViews(settings(JSON.stringify([first])));
  expect(store.segmentsResponse().segments[0]?.id).toBe("00000000000000000000000a");
});

it("isolates stores and resets projection, segments and ID allocation", () => {
  const store = createSharedViews();
  const body = settings(mixed);
  store.declareSharedViews(body);
  const other = createSharedViews();
  expect(other.withStoredSharedViews(body)).toBe(body);
  expect(other.segmentsResponse()).toStrictEqual({ segments: [] });
  const original = store.segmentsResponse();
  expect(original.segments).toHaveLength(3);
  store.resetSharedViews();
  expect(store.withStoredSharedViews(body)).toBe(body);
  expect(store.segmentsResponse()).toStrictEqual({ segments: [] });
  store.declareSharedViews(body);
  expect(store.segmentsResponse()).toStrictEqual(original);
  expect(store.segmentsResponse().segments[0]).not.toBe(original.segments[0]);
});
