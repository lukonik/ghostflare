import type { R2Bucket, R2PutOptions } from "@cloudflare/workers-types";
import { expect, test, vi } from "vitest";
import { uploadAsset } from "../src/media/uploads";

function upload(put: unknown, name = "Tide.txt") {
  const form = new FormData();
  form.set("file", new File(["new"], name, { type: "text/plain" }));
  return uploadAsset("files", form, { put } as R2Bucket, "https://example.test");
}

test("Reserve the first hole without overwriting a later suffix", async () => {
  const names = new Set(["Tide.txt", "Tide-1.txt", "Tide-3.txt"]);
  const put = vi.fn(async (key: string, _data: Blob, options: R2PutOptions) => {
    expect(options.onlyIf).toEqual({ etagDoesNotMatch: "*" });
    const name = key.split("/").pop()!;
    return names.has(name) ? null : { key };
  });
  const response = await upload(put);
  expect(response.status).toBe(201);
  expect(put.mock.calls.map(([key]) => key.split("/").pop())).toEqual([
    "Tide.txt",
    "Tide-1.txt",
    "Tide-2.txt",
  ]);
  expect(await response.json()).toEqual({
    files: [{ url: "https://example.test/content/" + put.mock.calls[2][0], ref: null }],
  });
});

test("Stop when the next suffix would exceed 255 bytes", async () => {
  const put = vi.fn(async () => null);
  const response = await upload(put, "a".repeat(251) + ".txt");
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ errors: [{ code: "ENAMETOOLONG" }] });
  expect(put).toHaveBeenCalledTimes(1);
});

test("Propagate a storage failure after an occupied name", async () => {
  const error = new Error("Storage unavailable");
  const put = vi.fn().mockResolvedValueOnce(null).mockRejectedValue(error);
  await expect(upload(put)).rejects.toBe(error);
  expect(put).toHaveBeenCalledTimes(2);
});

test("Bound occupied file names at three digits and retain the media limit", async () => {
  const put = vi.fn(async (_key: string) => null);
  const files = await upload(put);
  expect(files.status).toBe(409);
  expect(await files.json()).toMatchObject({ errors: [{ type: "ConflictError" }] });
  expect(put).toHaveBeenCalledTimes(1000);
  expect(put.mock.lastCall?.[0]).toMatch(/\/Tide-999\.txt$/);

  put.mockClear();
  const form = new FormData();
  form.set("file", new File(["new"], "Tide.mp3", { type: "audio/mpeg" }));
  const media = await uploadAsset(
    "media",
    form,
    { put } as unknown as R2Bucket,
    "https://example.test",
  );
  expect(media.status).toBe(409);
  expect(put).toHaveBeenCalledTimes(100);
  expect(put.mock.lastCall?.[0]).toMatch(/\/Tide-99\.mp3$/);
});
