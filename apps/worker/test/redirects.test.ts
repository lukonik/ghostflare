import type { R2Bucket } from "@cloudflare/workers-types";
import { expect, test, vi } from "vitest";
import { handleRedirects, publicRedirect } from "../src/redirects";

const site = "https://example.test";
const uploadUrl = site + "/ghost/api/admin/redirects/upload/";
const yaml = "302:\n  ^/old/([a-z]+)$: /archive/$1/\n";

function multipart(source: BlobPart, name = "redirects.yaml") {
  const form = new FormData();
  form.append("redirects", new File([source], name, { type: "application/yaml" }));
  return form;
}

function publication() {
  let active: string | undefined;
  const put = vi.fn(async (_key: string, value: string) => {
    active = value;
    return { key: _key };
  });
  const get = vi.fn(async () => (active === undefined ? null : { text: async () => active }));
  const bucket = { put, get } as unknown as R2Bucket;
  return {
    put,
    get,
    upload: (body: FormData) =>
      handleRedirects(new Request(uploadUrl, { method: "POST", body }), bucket, "Owner"),
    match: (path: string) => publicRedirect(new Request(site + path), bucket),
  };
}

test("Reject the entire file if any rule is unsupported, preserving the live rule", async () => {
  const { upload, match, put } = publication();
  expect((await upload(multipart(yaml)))?.status).toBe(200);
  for (const input of [
    "",
    "# comment only\n",
    "302:\n",
    "301:\n  ^/old$: /new/\n",
    "302:\n  /bad: [\n",
    "302:\n  ^/old$: //example.test/\n",
    yaml + "  ^/open$: https://example.test/\n",
    yaml + "  ^/open$: /\\example.test/\n",
    yaml + "  ^/open$: /%2Fexample.test/\n",
    yaml + "  ^/open$: /../outside/\n",
    yaml + "  ^/open$: /members/\n",
    yaml + "  ^/open$: /" + "x".repeat(129) + "/\n",
    yaml + "  ^/open$: /a/\n    ^/nested$: /b/\n",
    yaml + "  ^/open$: /a/ \u0000\n",
    yaml + "  ^/open$: *alias\n",
    yaml + "  ^/old/([a-z]+)$: /different/$1/\n",
    yaml + "  ^/another/(.*)$: /archive/$1/\n",
    yaml + "  ^/another/([a-z]+)$: /archive/$2/\n",
    yaml + "  ^/another$: /archive/$1/\n",
    yaml + "  ^/another$: 123\n",
    yaml + "302:\n  ^/another$: /changed/\n",
    yaml + "---\n",
  ]) {
    const response = await upload(multipart(input));
    expect(response?.status, input).toBe(400);
  }
  expect((await upload(multipart(new Uint8Array([255]))))?.status).toBe(400);
  expect(put).toHaveBeenCalledTimes(1);
  expect((await match("/old/blue"))?.headers.get("location")).toBe("/archive/blue/");
});

test("Bound the multipart stream, YAML bytes and number of rules before writing", async () => {
  const { upload, put } = publication();
  const rules =
    "302:\n" + Array.from({ length: 64 }, (_, n) => "  ^/section" + n + "$: /next/\n").join("");
  expect((await upload(multipart(rules)))?.status).toBe(200);
  expect((await upload(multipart(rules + "  ^/extra$: /next/\n")))?.status).toBe(400);
  const comment = yaml + "#";
  const exact = comment.padEnd(16 * 1024, "x");
  expect((await upload(multipart(exact)))?.status).toBe(200);
  expect((await upload(multipart(exact + "x")))?.status).toBe(413);
  const envelope = multipart(yaml);
  envelope.append("other", "x".repeat(32 * 1024));
  expect((await upload(envelope))?.status).toBe(413);
  expect(put).toHaveBeenCalledTimes(2);
});

test("Reject extra files in the redirects field or any other field", async () => {
  const { upload, match, put } = publication();
  expect((await upload(multipart(yaml)))?.status).toBe(200);
  const next = yaml.replace("archive", "next");
  for (const field of ["other", "redirects"]) {
    const form = multipart(next);
    form.append(field, new File([next], "another.yaml", { type: "application/yaml" }));
    const response = await upload(form);
    expect(response?.status, field).toBe(400);
    expect(await response?.json()).toMatchObject({
      errors: [{ type: "BadRequestError", code: "LIMIT_UNEXPECTED_FILE" }],
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect((await match("/old/blue"))?.headers.get("location")).toBe("/archive/blue/");
  }
});

test("Require a filename with a case-insensitive YAML extension", async () => {
  const { upload, match, put } = publication();
  expect((await upload(multipart(yaml)))?.status).toBe(200);
  const next = yaml.replace("archive", "next");
  for (const name of [".yaml", "redirects.json"]) {
    const refused = await upload(multipart(next, name));
    expect(refused?.status, name).toBe(415);
    expect(await refused?.json()).toMatchObject({
      errors: [{ type: "UnsupportedMediaTypeError" }],
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect((await match("/old/blue"))?.headers.get("location")).toBe("/archive/blue/");
  }
  const replacement = multipart(next, "redirects.YAML");
  replacement.append("note", "ignored");
  expect((await upload(replacement))?.status).toBe(200);
  expect(put).toHaveBeenCalledTimes(2);
  expect((await match("/old/blue"))?.headers.get("location")).toBe("/next/blue/");
});

test("Keep publication endpoints outside custom routing", async () => {
  const { upload, match, put, get } = publication();
  for (const name of [
    "ghost",
    "content",
    "members",
    "p",
    "r",
    "private",
    "unsubscribe",
    "public",
  ]) {
    const rule = yaml.replace("/old/", "/" + name + "/");
    expect((await upload(multipart(rule)))?.status, name).toBe(400);
    expect(await match("/" + name + "/blue")).toBeUndefined();
  }
  expect(put).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
});

test("A failed replacement leaves the previous object active", async () => {
  const { upload, match, put } = publication();
  expect((await upload(multipart(yaml)))?.status).toBe(200);
  put.mockRejectedValueOnce(new Error("R2 unavailable"));
  await expect(upload(multipart(yaml.replace("archive", "new")))).rejects.toThrow("R2 unavailable");
  expect((await match("/old/blue"))?.headers.get("location")).toBe("/archive/blue/");
  expect((await upload(multipart("302:\n  ^/porch$: /yard/\n")))?.status).toBe(200);
  expect(await match("/old/blue")).toBeUndefined();
  expect((await match("/porch"))?.headers.get("location")).toBe("/yard/");
});
