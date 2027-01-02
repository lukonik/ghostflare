import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import * as staff from "@ghostflare/database/staff";
import { unzipSync } from "fflate";
import { afterEach, assert, expect, test, vi } from "vitest";
import { handleRouteExport } from "../src/route-export";

const base = "https://example.test/ghost/api/admin/";
const download = "exports/download/";
const routes = download + "?components=routes";
const yaml = "302:\n  ^/old$: /new/\n";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function publication() {
  const title = vi.spyOn(staff, "siteTitle").mockResolvedValue("Café Münchën");
  const text = vi.fn(async () => yaml);
  const get = vi.fn(async () => ({ text }));
  const env = { DB: {} as D1Database, THEMES: { get } as unknown as R2Bucket };
  function run(
    path: string,
    role: Parameters<typeof handleRouteExport>[2] = "Owner",
    method = "GET",
  ) {
    return handleRouteExport(new Request(base + path, { method }), env, role);
  }
  return { run, title, get, text };
}

test("Leave unrelated methods and omitted or mixed selections to the other handlers", async () => {
  const { run, get, title } = publication();
  for (const path of [
    download,
    download + "?other=routes",
    download + "?components=content",
    routes + ",themes",
    routes + "&components=members",
    routes + "&components=analytics",
    download + "?components=content&components=routes",
    "settings/",
    "exports/",
    "exports/download/other/?components=routes",
  ]) {
    expect(await run(path), path).toBeUndefined();
  }
  for (const path of [routes, "settings/routes/yaml/"])
    expect(await run(path, "Owner", "POST")).toBeUndefined();
  for (const path of [
    routes + ",media",
    routes + "&components=unknown",
    routes + "&components%5B0%5D=content",
    routes + "&components=",
    download + "?components=",
  ]) {
    const response = await run(path);
    expect(response?.status, path).toBe(422);
    expect(response?.headers.has("Content-Disposition")).toBe(false);
  }
  expect(title).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
});

test("An authenticated settings reader cannot use export to read the redirect object", async () => {
  const { run, get, title } = publication();
  for (const role of [
    "Editor",
    "Super Editor",
    "Author",
    "Contributor",
    "Admin Integration",
  ] as const) {
    expect((await run("settings/routes/yaml/", role))?.status).toBe(200);
    for (const path of [routes, download + "?components="]) {
      const denied = await run(path, role);
      expect(denied?.status).toBe(403);
      expect(denied?.headers.has("Content-Disposition")).toBe(false);
      expect(await denied?.json()).toMatchObject({ errors: [{ type: "NoPermissionError" }] });
    }
  }
  expect(title).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
});

test("A failed title, object or body read never issues a partial attachment and retry reads the active file", async () => {
  const { run, get, text, title } = publication();
  for (const dependency of [title, get, text]) {
    dependency.mockRejectedValueOnce(new Error("private detail"));
    const failed = await run(routes);
    expect(failed?.status).toBe(500);
    expect(failed?.headers.has("Content-Disposition")).toBe(false);
    expect(failed?.headers.get("Cache-Control")).toContain("no-store");
    const body = await failed?.text();
    expect(body).not.toContain("PK\x03\x04");
    expect(body).not.toMatch(/private detail|permalink:|\^\/old/);
  }
  const retried = await run(routes);
  assert(retried);
  expect(retried.status).toBe(200);
  expect(get).toHaveBeenLastCalledWith("settings/redirects.yaml");
  expect(retried.headers.get("Content-Disposition")).toMatch(
    /^Attachment; filename="cafe-munchen\.ghost\.export\.\d{4}-\d{2}-\d{2}\.zip"$/,
  );
  const files = unzipSync(new Uint8Array(await retried.arrayBuffer()));
  expect(Buffer.from(files["redirects.yaml"]).toString()).toBe(yaml);
});

test("The attachment uses the current title and UTC date without post-slug suffixes", async () => {
  const { run, title } = publication();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T23:30:00-02:00"));
  for (const [name, prefix] of [
    ["A.B+C&D, m-s", "a-b-c-d-m-s."],
    ["thé / no.", "the-no."],
    ["00_a", "00_a."],
    ["Ghost", "ghost."],
    ["", ""],
    ["!!!", ""],
  ]) {
    title.mockResolvedValueOnce(name);
    const response = await run(routes);
    expect(response?.headers.get("Content-Disposition"), name).toBe(
      'Attachment; filename="' + prefix + 'ghost.export.2027-01-01.zip"',
    );
  }
});
