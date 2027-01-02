import type { R2Bucket } from "@cloudflare/workers-types";
import * as database from "@ghostflare/database";
import * as staff from "@ghostflare/database/staff";
import { crc32 } from "node:zlib";
import { afterEach, expect, test, vi } from "vitest";
import type { StaffEnv } from "../src/auth";
import { featureSize } from "../src/media/feature-size";
import { cachedPublic } from "../src/posts/cache";
import { publicPage } from "../src/posts/public";

const origin = "https://example.test";
const path = "/content/images/2026/01/pier.png";
const src = origin + path;
const resized = origin + "/content/images/size/w1200/2026/01/pier.png";

function png(width = 1800, height = 700, version = "one", format = "0806000000") {
  const prefix = Buffer.alloc(64);
  prefix.write("89504e470d0a1a0a0000000d49484452", "hex");
  prefix.writeUInt32BE(width, 16);
  prefix.writeUInt32BE(height, 20);
  prefix.write(format, 24, "hex");
  prefix.writeUInt32BE(crc32(prefix.subarray(12, 29)), 29);
  return {
    size: 1024,
    httpMetadata: { contentType: "image/png" },
    customMetadata: { original: "images/2026/01/pier_o.png" },
    version,
    arrayBuffer: async () => prefix.buffer,
  };
}

function stubCaches() {
  const entries = new Map<string, Response>();
  vi.stubGlobal("caches", {
    open: async (name: string) => ({
      match: async (key: Request) => entries.get(name + key.url)?.clone(),
      put: async (key: Request, response: Response) => {
        entries.set(name + key.url, response);
      },
    }),
  });
  return entries;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("Read the base prefix only, isolating wide PNGs by origin, URL and version", async () => {
  const entries = stubCaches();
  const get = vi.fn().mockResolvedValue(png());
  const media = { get } as unknown as R2Bucket;
  const cover = { width: 1200, height: 467, url: resized };
  expect(await featureSize(media, origin, src)).toEqual({ cover, socialUrl: src });
  expect(get).toHaveBeenCalledExactlyOnceWith("images/2026/01/pier.png", {
    range: { offset: 0, length: 64 },
  });
  expect(await featureSize(media, origin, src)).toEqual({ cover, socialUrl: resized });
  const other = "https://another.test";
  expect((await featureSize(media, other, other + path))?.socialUrl).toBe(other + path);
  const twin = src.replace("pier", "twin");
  expect((await featureSize(media, origin, twin))?.socialUrl).toBe(twin);
  get.mockResolvedValue(png(1800, 700, "two"));
  expect(await featureSize(media, origin, src)).toEqual({ cover, socialUrl: src });
  expect(entries.size).toBe(4);
});

test("Skip unknown formats, noncanonical paths and other origins without a lookup", async () => {
  const get = vi.fn();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const url of [
    path,
    src + "?v=1",
    src + "#part",
    src + ".jpg",
    resized,
    src.replace("pier", "../01/pier"),
    "https://other.test" + path,
    "https://staff@example.test" + path,
  ]) {
    expect(await featureSize({ get } as unknown as R2Bucket, origin, url)).toBeUndefined();
  }
  expect(get).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("Missing, unreadable and invalid PNGs leave the next lookup cold", async () => {
  const entries = stubCaches();
  const get = vi.fn().mockRejectedValueOnce(new Error("Unavailable"));
  const media = { get } as unknown as R2Bucket;
  expect(await featureSize(media, origin, src)).toBeNull();
  const corrupt = png();
  new Uint8Array(await corrupt.arrayBuffer())[11] = 12;
  const stale = png();
  new Uint8Array(await stale.arrayBuffer())[19] ^= 0x80;
  for (const invalid of [
    null,
    png(0),
    png(1200, 0),
    png(10001, 10000),
    png(3000, 1),
    corrupt,
    stale,
    // These illegal IHDR fields have correct checksums.
    ...["0406000000", "1003000000", "0801000000", "0806010000", "0806000100", "0806000002"].map(
      (format) => png(1800, 700, "one", format),
    ),
    { ...png(), size: 33, arrayBuffer: async () => (await png().arrayBuffer()).slice(0, 33) },
    { ...png(), httpMetadata: { contentType: "image/jpeg" } },
    { ...png(), arrayBuffer: async () => new ArrayBuffer(64) },
    { ...png(), arrayBuffer: async () => (await png().arrayBuffer()).slice(0, 24) },
  ]) {
    get.mockResolvedValueOnce(invalid);
    expect(await featureSize(media, origin, src)).toBeNull();
  }
  expect(entries.size).toBe(0);
  get.mockResolvedValue(png());
  expect((await featureSize(media, origin, src))?.socialUrl).toBe(src);
  expect((await featureSize(media, origin, src))?.socialUrl).toBe(resized);
});

test("Source bypasses missing or malformed images until a good read at the same URL", async () => {
  const entries = stubCaches();
  const corrupt = png();
  // A plausible 1928×700 in place of 1800×700, with the old checksum.
  new Uint8Array(await corrupt.arrayBuffer())[19] ^= 0x80;
  const get = vi
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(corrupt)
    .mockResolvedValueOnce(png(1800, 700, "one", "0406000000"))
    .mockResolvedValue(png());
  let revision = 1;
  const env = {
    DB: { prepare: () => ({ first: async () => String(revision) }) },
    THEMES: { get: async () => null },
    MEDIA: { get },
    USE_STRUCTURED_DATA: "true",
  } as unknown as Parameters<typeof publicPage>[1];
  let overrides: object = {};
  vi.spyOn(database, "createPostRepository").mockReturnValue({
    findPublicBySlug: async () => ({
      type: "page",
      title: "Pier",
      slug: "pier",
      featureImage: src,
      visibility: "public",
      html: "",
      access: true,
      tags: [],
      authors: [],
      updatedAt: "2026-01-01T00:00:00Z",
      ...overrides,
    }),
  } as unknown as ReturnType<typeof database.createPostRepository>);
  vi.spyOn(staff, "sourceLanguage").mockResolvedValue("en");
  vi.spyOn(staff, "publicationSettings").mockResolvedValue({
    title: "Harbor",
    navigation: [],
    secondary_navigation: [],
    members_signup_access: "all",
    members_support_address: "noreply",
  } as unknown as staff.PublicationSettings);
  const request = new Request(origin + "/pier/");
  async function read(state: string, url: string, privateSite = false) {
    const response = await publicPage(request, env, privateSite);
    expect(response.headers.get("X-Ghostflare-Cache")).toBe(state);
    const html = await response.text();
    expect(html).toContain('property="og:image" content="' + url + '"');
    expect(html.includes('property="og:image:width"')).toBe(state !== "BYPASS");
  }
  await read("BYPASS", src, true);
  expect(get).not.toHaveBeenCalled();
  await read("BYPASS", src);
  await read("BYPASS", src);
  await read("BYPASS", src);
  expect(entries.size).toBe(0);
  await read("MISS", src);
  await read("HIT", resized);
  await read("BYPASS", src, true);
  for (overrides of [
    { visibility: "members", access: false },
    { og_image: src },
    { twitter_image: src },
  ]) {
    revision++;
    const response = await publicPage(request, env, false);
    expect(response.headers.get("X-Ghostflare-Cache")).toBe("MISS");
    expect(await response.text()).not.toContain('property="og:image:width"');
  }
  overrides = {};
  const disabled = await publicPage(request, { ...env, USE_STRUCTURED_DATA: "false" }, false);
  expect(await disabled.text()).not.toContain('property="og:image"');
  expect(get).toHaveBeenCalledTimes(4);
});

test("A repeat body respects bypasses, cookies, status, revision and retry", async () => {
  const entries = stubCaches();
  let revision = "one";
  const env = { DB: { prepare: () => ({ first: async () => revision }) } } as unknown as StaffEnv;
  const url = origin + "/pier/";
  const request = new Request(url);
  for (const bypass of [
    new Request(url, { method: "HEAD" }),
    new Request(url, { headers: { cookie: "member=1" } }),
    new Request(url, { headers: { authorization: "Bearer test" } }),
    new Request(url, { headers: { range: "bytes=0-5" } }),
    new Request(url + "?action=signin"),
  ]) {
    await cachedPublic(bypass, env, async (fill) => {
      expect(fill).toBeUndefined();
      return new Response(null);
    });
  }
  for (const init of [{ status: 404 }, { headers: { "Set-Cookie": "test=1" } }]) {
    const response = await cachedPublic(request, env, async (fill) => {
      fill!.body = "later";
      return new Response("first", init);
    });
    expect(response.headers.get("X-Ghostflare-Cache")).toBe("BYPASS");
    expect(response.status).toBe(init.status ?? 200);
  }
  async function read(body: string | null, state: string, expected: string) {
    const response = await cachedPublic(request, env, async (fill) => {
      fill!.body = body;
      return new Response("first");
    });
    expect(response.headers.get("X-Ghostflare-Cache")).toBe(state);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Vary")).toBe("Cookie, Authorization, Origin, Accept-Encoding");
    expect(await response.text()).toBe(expected);
  }
  await read(null, "BYPASS", "first");
  expect(entries.size).toBe(0);
  await read("later", "MISS", "first");
  await read("unused", "HIT", "later");
  revision = "two";
  await read("updated", "MISS", "first");
  await read("unused", "HIT", "updated");
});
