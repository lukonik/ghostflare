import type { R2Bucket, R2Conditional } from "@cloudflare/workers-types";
import { expect, test, vi } from "vitest";
import { customThemeSettings, sourceSettings } from "../src/themes/settings-api";
import type { SourceSettings } from "../src/themes/settings";

const url = "https://example.test/ghost/api/admin/custom_theme_settings/";

function edit(bucket: R2Bucket, patch: Partial<SourceSettings>) {
  const request = new Request(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      custom_theme_settings: Object.entries(patch).map(([key, value]) => ({ key, value })),
    }),
  });
  return customThemeSettings(request, bucket, "Owner");
}

function storage() {
  let row: { etag: string; json: () => Promise<SourceSettings> } | null = null;
  const put = vi.fn(async (_key: string, body: string, { onlyIf }: { onlyIf: R2Conditional }) => {
    if (row ? onlyIf.etagMatches !== row.etag : onlyIf.etagDoesNotMatch !== "*") return null;
    row = { etag: crypto.randomUUID(), json: async () => JSON.parse(body) };
    return row;
  });
  const bucket = { head: async () => null, get: async () => row, put } as unknown as R2Bucket;
  return { bucket, put };
}

test("overlapping partial edits retry against the winning Source snapshot", async () => {
  const { bucket, put } = storage();
  const initial = await sourceSettings(bucket);
  const saves = await Promise.all([
    edit(bucket, { header_text: "Sunrise", header_style: "Off" }),
    edit(bucket, { post_feed_style: "Grid", show_author: false }),
  ]);
  expect(saves.map((response) => response.status)).toEqual([200, 200]);
  expect(put).toHaveBeenCalledTimes(3);
  const grid = await sourceSettings(bucket);
  expect(grid.version).not.toBe(initial.version);
  expect(grid.values).toMatchObject({
    header_text: null,
    background_image: null,
    show_images_in_feed: null,
    show_author: false,
  });
  expect((await edit(bucket, { header_style: "Search", post_feed_style: "List" })).status).toBe(
    200,
  );
  const list = await sourceSettings(bucket);
  expect(list.version).not.toBe(grid.version);
  expect(list.values).toMatchObject({
    header_text: "Sunrise",
    background_image: true,
    show_images_in_feed: true,
    show_author: false,
  });
});

test("a failed or repeatedly conflicting write leaves the old version and settings intact", async () => {
  const { bucket, put } = storage();
  expect((await edit(bucket, { header_text: "Sunrise" })).status).toBe(200);
  const before = await sourceSettings(bucket);
  put.mockRejectedValueOnce(new Error("storage failure")).mockResolvedValue(null);
  for (const status of [503, 409]) {
    const response = await edit(bucket, { header_text: null, show_author: false });
    expect(response.status).toBe(status);
    expect(response.headers.has("X-Cache-Invalidate")).toBe(false);
    expect(await sourceSettings(bucket)).toEqual(before);
  }
});
