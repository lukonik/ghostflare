import { randomUUID } from "node:crypto";
import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const sites = worker ? (["worker"] as const) : (["default", "memory"] as const);
type Probe = { enabled: boolean; events: string[]; revisions?: string[] };

async function bounded<T>(operation: Promise<T>, ms = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Cache fixture timed out")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

for (const site of sites) {
  test("Content list fill across withdrawal / " + site, async () => {
    const target =
      site === "worker"
        ? await (await import("../worker-target")).workerPublication({}, "cache-probe")
        : disposableGhost(28182, site);
    const { origin } = target;
    const reader = "reader" in target ? target.reader : undefined;
    const enabled = site !== "default";
    const marker = "withdraw-" + randomUUID();
    async function control(command: string): Promise<Probe> {
      if ("cacheControl" in target) return target.cacheControl(command);
      assert(reader);
      const result = await bounded(reader.fetch("http://cache.invalid/" + command));
      expect(result.status).toBe(200);
      return bounded(result.json() as Promise<Probe>);
    }
    async function revision() {
      assert("db" in target);
      const current = await bounded(
        target.db.prepare("SELECT value FROM public_revision WHERE id=1").first<string>("value"),
      );
      assert(current);
      return current;
    }
    async function read(path: string) {
      const response = reader
        ? await bounded(reader.fetch(origin + path, { redirect: "manual" }), 22000)
        : await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(22000) });
      const raw = await bounded(response.text());
      return { status: response.status, raw, cache: response.headers.get("x-ghostflare-cache") };
    }
    let staff: Awaited<ReturnType<typeof request.newContext>> | undefined;
    let pending: ReturnType<typeof read> | undefined;
    let armed = false;
    let released = false;
    try {
      if ("start" in target) target.start();
      if (worker) assert(reader, "The instrumented second reader must be running");
      staff = await request.newContext({
        baseURL: origin + "/ghost/api/admin/",
        extraHTTPHeaders: { Origin: origin },
        timeout: 6000,
      });
      const password = randomUUID();
      const { site: blogTitle, name, email, body } = fixture;
      const setup = await staff.post("authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      });
      expect(setup.status()).toBe(201);
      expect((await staff.post("session/", { data: { username: email, password } })).status()).toBe(
        201,
      );
      const key = (await read("/")).raw.match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Missing Content key");
      const draft = await staff.post("posts/", {
        data: {
          posts: [
            { title: marker, slug: fixture.slug, lexical: content(body).lexical, status: "draft" },
          ],
        },
      });
      expect(draft.status()).toBe(201);
      const [created] = (await draft.json()).posts;
      expect(created.status).toBe("draft");
      const path = "posts/" + created.id + "/";
      const publish = await staff.put(path, {
        data: {
          posts: [{ status: "published", visibility: "public", updated_at: created.updated_at }],
        },
      });
      expect(publish.status()).toBe(200);
      const [post] = (await publish.json()).posts;
      expect(post).toMatchObject({ status: "published", visibility: "public", title: marker });
      const before = worker ? await revision() : undefined;
      const api = "/ghost/api/content/posts/";
      const list = api + "?key=" + key + "&limit=all&fields=id,title";
      const initial = await control("arm/" + marker);
      armed = true;
      expect(initial).toMatchObject({ enabled, events: [] });
      pending = read(list);
      // The request must still be drainable if an assertion fails before release.
      void pending.catch(() => {});
      if (enabled) {
        await expect
          .poll(async () => (await control("state")).events, { timeout: 6000 })
          .toEqual(["miss", "entered"]);
      } else {
        await pending;
        expect(await control("state")).toMatchObject({ enabled: false, events: [] });
      }
      const withdrawal = await staff.put(path, {
        data: { posts: [{ status: "draft", updated_at: post.updated_at }] },
      });
      expect(withdrawal.status()).toBe(200);
      const [saved] = (await withdrawal.json()).posts;
      expect(saved).toMatchObject({ id: post.id, status: "draft", title: marker });
      const check = await staff.get(path);
      expect(check.status()).toBe(200);
      expect((await check.json()).posts[0]).toMatchObject({
        id: post.id,
        title: marker,
        status: "draft",
        updated_at: saved.updated_at,
      });
      const after = worker ? await revision() : undefined;
      if (worker) expect(after).not.toBe(before);
      const held = await control("state");
      const prefix = worker ? ["miss", "entered"] : ["miss", "entered", "reset"];
      expect(held.events).toEqual(enabled ? prefix : []);
      if (worker) expect(held.revisions).toEqual([before]);
      if (enabled) {
        released = true;
        await control("release");
      }
      const first = await pending;
      expect(first.status).toBe(200);
      expect(JSON.parse(first.raw).posts).toContainEqual({ id: post.id, title: marker });
      if (worker) expect(first.cache).toBe("MISS");
      // Keep any stale result from the configured pin distinct from the default control.
      const stale = site === "memory";
      for (const index of [0, 1]) {
        const repeat = await read(list);
        expect(repeat.status).toBe(200);
        if (worker) expect(repeat.cache).toBe(index ? "HIT" : "MISS");
        const observed = repeat.raw.includes(marker);
        expect.soft(changed && !index ? !observed : observed, "Repeated list " + index).toBe(stale);
        expect(
          JSON.parse(repeat.raw).posts.some((item: { id: string }) => item.id === post.id),
        ).toBe(stale);
      }
      const final = await control("state");
      const repeats = worker ? ["miss", "stored", "hit"] : ["hit", "hit"];
      expect(final.events).toEqual(enabled ? [...prefix, "released", "stored", ...repeats] : []);
      if (worker) expect(final.revisions).toEqual([before, after, after]);
      for (const url of ["/" + post.slug + "/", api + "slug/" + post.slug + "/?key=" + key]) {
        const slug = await read(url);
        expect(slug.status).toBe(404);
        expect(slug.raw.includes(marker)).toBe(false);
      }
    } finally {
      try {
        if (armed && pending && enabled && !released) {
          const state = await control("state");
          if (state.events.includes("entered")) await control("release");
        }
      } finally {
        try {
          await pending?.catch(() => {});
          if (armed) await control("restore");
        } finally {
          try {
            if (staff) await bounded(staff.dispose());
          } finally {
            // Compose has its own process timeout. Bound the asynchronous
            // Miniflare shutdown even when draining the read or staff failed.
            if ("start" in target) target.stop();
            else await bounded(target.stop(), 15000);
          }
        }
      }
    }
  });
}
