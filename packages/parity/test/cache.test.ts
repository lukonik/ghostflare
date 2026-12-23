import { randomUUID } from "node:crypto";
import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";

test("A second reader loses old public bodies after an access change and withdrawal", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication({}, true)
    : publication(undefined, 2378);
  const { origin } = target;
  const staff = await request.newContext({
    baseURL: origin + "/ghost/api/admin/",
    extraHTTPHeaders: { Origin: origin },
  });
  try {
    if ("start" in target) target.start?.();
    const other = "reader" in target ? target.reader : null;
    if (worker) assert(other, "A separate reader Worker must be running");
    const read = (path: string, headers?: Record<string, string>) =>
      other
        ? other.fetch(origin + path, { headers })
        : fetch(origin + path, { redirect: "manual", headers });
    const password = randomUUID();
    const { name, email, site, title, body, slug } = fixture;
    const setup = await staff.post("authentication/setup/", {
      data: { setup: [{ blogTitle: site, name, email, password }] },
    });
    expect(setup.status()).toBe(201);
    expect((await staff.post("session/", { data: { username: email, password } })).status()).toBe(
      201,
    );
    const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Missing public key");
    const draft = await staff.post("posts/", {
      data: { posts: [{ title, lexical: content(body).lexical, status: "draft" }] },
    });
    expect(draft.status()).toBe(201);
    let [post] = (await draft.json()).posts;
    const paths = [
      "/",
      "/" + slug + "/",
      "/ghost/api/content/posts/?key=" + key,
      "/ghost/api/content/posts/slug/" + slug + "/?key=" + key,
      "/ghost/api/content/search-index/posts/?key=" + key,
    ];
    const publicTags = new Map<number, string>();
    for (const state of ["public", "members", "draft"]) {
      const next =
        state === "draft" ? { status: "draft" } : { status: "published", visibility: state };
      const write = await staff.put("posts/" + post.id + "/", {
        data: { posts: [{ ...next, updated_at: post.updated_at }] },
      });
      expect(write.status()).toBe(200);
      [post] = (await write.json()).posts;
      expect(post).toMatchObject(next);
      for (const warm of [false, true]) {
        for (const [index, path] of paths.entries()) {
          const response = await read(path);
          const status = state === "draft" && index % 2 === 1 ? 404 : 200;
          expect(response.status).toBe(status);
          if (worker && status === 200)
            expect(response.headers.get("x-ghostflare-cache")).toBe(warm ? "HIT" : "MISS");
          const raw = await response.text();
          if (warm && index >= 3) {
            if (state === "public") {
              const publicTag = response.headers.get("etag");
              assert(publicTag, "The public response has a validator");
              publicTags.set(index, publicTag);
            } else {
              // Revalidation must never tell the caller to reuse the former public body.
              const publicTag = publicTags.get(index);
              assert(publicTag);
              const rechecked = await read(path, {
                "If-None-Match": publicTag,
                "Cache-Control": "max-age=0",
              });
              expect(rechecked.status, state + " with a stale validator").toBe(status);
              expect(rechecked.headers.get("etag")).not.toBe(publicTag);
              expect((await rechecked.text()).includes(body)).toBe(false);
            }
          }
          expect(raw.includes(title), state + " title on surface " + index).toBe(state !== "draft");
          expect(raw.includes(body), state + " paragraph on surface " + index).toBe(
            state === "public",
          );
        }
      }
    }
  } finally {
    try {
      await staff.dispose();
    } finally {
      await target.stop?.();
    }
  }
});
