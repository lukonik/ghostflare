import { jwtVerify } from "jose";
import { afterEach, expect, test, vi } from "vitest";
import { analyticsPostId, analyticsUuid } from "../src/analytics/identity";
import { analyticsConfig, analyticsToken, reportRows } from "../src/analytics/provider";

const env = {
  ADMIN_ORIGIN: "https://publication.example.test",
  TINYBIRD_ENDPOINT: "https://reports.example.test",
  TINYBIRD_TRACKER_ENDPOINT: "https://events.example.test/api/v1/page_hit",
  TINYBIRD_SITE_UUID: crypto.randomUUID(),
  TINYBIRD_WORKSPACE_ID: crypto.randomUUID(),
  TINYBIRD_ADMIN_TOKEN: crypto.randomUUID(),
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("the public analytics identifier uses only the post ID and cannot be a v4 preview link", () => {
  const id = "111122223333444455556666";
  expect(analyticsUuid(id)).toBe("11112222-3333-8000-8000-444455556666");
  expect(analyticsPostId(analyticsUuid(id))).toBe(id);
  expect(analyticsPostId(crypto.randomUUID())).toBeUndefined();
  expect(analyticsPostId("11112222-3333-8000-8000-444455556666xyz")).toBeUndefined();
});

test("incomplete bindings and unsafe destinations do not activate a public tracker", () => {
  for (const key of Object.keys(env).filter((name) => name.startsWith("TINYBIRD_"))) {
    expect(analyticsConfig({ ...env, [key]: undefined })).toBeNull();
  }
  for (const url of [
    "http://remote.example.test",
    "https://user:pass@host.test",
    "javascript:void(0)",
    "https://host.test/?token=private",
    "http://127.0.0.1:4567",
  ]) {
    expect(analyticsConfig({ ...env, TINYBIRD_TRACKER_ENDPOINT: url })).toBeNull();
    expect(analyticsConfig({ ...env, TINYBIRD_ENDPOINT: url })).toBeNull();
  }
});

test("a fresh three-hour read credential fixes each report to one publication", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const now = Date.parse("2026-11-18T12:00:00Z");
  const config = analyticsConfig(env)!;
  for (const offset of [0, 60000]) {
    vi.setSystemTime(now + offset);
    const { token, exp } = await analyticsToken(config);
    const { payload } = await jwtVerify(token, new TextEncoder().encode(env.TINYBIRD_ADMIN_TOKEN), {
      algorithms: ["HS256"],
    });
    expect(payload.workspace_id).toBe(env.TINYBIRD_WORKSPACE_ID);
    expect(payload.exp).toBe((now + offset) / 1000 + 10800);
    expect(exp).toBe(new Date(payload.exp! * 1000).toISOString());
    expect(payload.scopes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ resource: "api_kpis" }),
        expect.objectContaining({ resource: "api_post_visitor_counts" }),
        expect.objectContaining({ resource: "api_top_pages_v2" }),
      ]),
    );
    for (const scope of payload.scopes as object[]) {
      expect(scope).toMatchObject({
        type: "PIPES:READ",
        fixed_params: { site_uuid: env.TINYBIRD_SITE_UUID },
      });
    }
  }
});

test("report queries use the configured origin and site, decline redirects and preserve filters", async () => {
  const config = analyticsConfig({ ...env, TINYBIRD_VERSION: "v2" })!;
  const get = vi.fn().mockResolvedValue(Response.json({ data: [{ pathname: "/", visits: "2" }] }));
  vi.stubGlobal("fetch", get);
  const filter = new URLSearchParams({
    site_uuid: "other",
    date_from: "2026-11-15",
    source: "",
    timezone: "Europe/London",
  });
  const rows = await reportRows(config, "api_top_pages", filter);
  expect(rows).toEqual([{ pathname: "/", visits: 2 }]);
  expect(get).toHaveBeenCalledTimes(1);
  const [url, options] = get.mock.calls[0];
  expect(url.origin).toBe(env.TINYBIRD_ENDPOINT);
  expect(url.pathname).toBe("/v0/pipes/api_top_pages_v2.json");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    ...Object.fromEntries(filter),
    ghost_client: "server",
    site_uuid: env.TINYBIRD_SITE_UUID,
  });
  expect(options.redirect).toBe("manual");
  expect(options.headers.Authorization).toMatch(/^Bearer /);
  expect(url.href).not.toContain(env.TINYBIRD_ADMIN_TOKEN);
});

test("a malformed provider count fails the report without logging signed URLs", async () => {
  const config = analyticsConfig(env)!;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    for (const visits of [null, -1, 2.5, "", "2.5", "9007199254740992"]) {
      vi.stubGlobal("fetch", async () => Response.json({ data: [{ pathname: "/", visits }] }));
      const params = new URLSearchParams({ source: "personal" });
      expect(await reportRows(config, "api_top_pages", params)).toEqual([]);
      expect(warn).toHaveBeenLastCalledWith("Analytics report unavailable", "api_top_pages");
    }
  } finally {
    warn.mockRestore();
  }
});
