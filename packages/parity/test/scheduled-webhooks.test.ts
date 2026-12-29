import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { webhookGhostPublication } from "../webhook-ghost-target";
import { webhookReceiver, type Delivery } from "../webhook-receiver";

const minute = 60_000;
const iso = (time: number) => new Date(time).toISOString();
const worker = process.env.PARITY_WORKER === "1";
const event = "post.published";
type Post = {
  id: string;
  title: string;
  slug: string;
  updated_at: string;
  published_at: string;
  status: string;
};

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function register(staff: APIRequestContext, destination: string) {
  const password = randomUUID();
  const { name, email, site } = fixture;
  await checked(
    await staff.post("authentication/setup/", {
      data: { setup: [{ blogTitle: site, name, email, password }] },
    }),
    201,
  );
  expect((await staff.post("session/", { data: { username: email, password } })).status()).toBe(
    201,
  );
  const {
    integrations: [integration],
  } = await checked(
    await staff.post("integrations/", { data: { integrations: [{ name: "Ferry notices" }] } }),
    201,
  );
  const hook = {
    name: "Timetable",
    event,
    integration_id: integration.id,
    target_url: destination + "/publish",
  };
  const { webhooks } = await checked(
    await staff.post("webhooks/", { data: { webhooks: [hook] } }),
    201,
  );
  expect(webhooks).toMatchObject([hook]);
}

test("Late publication and replay send one post.published per saved schedule", async () => {
  const receiver = worker ? await webhookReceiver() : undefined;
  try {
    const target = receiver
      ? await (
          await import("../worker-target")
        ).workerPublication(
          { WEBHOOK_ORIGINS: receiver.origin, WEBHOOK_ALLOW_INTERNAL: "true" },
          false,
          true,
        )
      : webhookGhostPublication(true, true, 28559);
    try {
      if ("start" in target) target.start();
      const destination = receiver?.origin ?? ("destination" in target && target.destination);
      const monitor = receiver?.origin ?? ("receiver" in target && target.receiver);
      assert(destination && monitor);
      const staff = await request.newContext({
        baseURL: target.origin + "/ghost/api/admin/",
        extraHTTPHeaders: { Origin: target.origin },
        maxRedirects: 0,
      });
      try {
        await register(staff, destination);
        const home = await fetch(target.origin + "/");
        const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
        assert(key, "Expected a public Content API key");
        const due = Math.ceil(Date.now() / minute) * minute + 20 * minute;
        const later = due + 30 * minute;
        const batch: Post[] = [];
        const markers = new Map<string, string>();
        for (let i = 1; i <= 13; i++) {
          const title = "Ferry departure " + String(i).padStart(2, "0");
          const marker = "Board at pier " + i + ".";
          const post = {
            title,
            lexical: content(marker).lexical,
            status: "scheduled",
            published_at: iso(due),
          };
          const { posts } = await checked(
            await staff.post("posts/", { data: { posts: [post] } }),
            201,
          );
          expect(posts[0]).toMatchObject({ title, status: "scheduled", published_at: iso(due) });
          markers.set(posts[0].id, marker);
          batch.push(posts[0]);
        }
        const original = batch.pop()!;
        // Ghost's frozen Date must advance for a distinct edit version.
        await target.tick(due - 15 * minute, due, 0);
        const edit = {
          title: "Revised departure",
          published_at: iso(later),
          updated_at: original.updated_at,
        };
        const {
          posts: [moved],
        } = await checked(
          await staff.put("posts/" + original.id + "/", { data: { posts: [edit] } }),
        );
        expect(moved).toMatchObject({
          id: original.id,
          title: edit.title,
          published_at: iso(later),
          status: "scheduled",
        });
        expect(moved.updated_at).not.toBe(original.updated_at);
        const all: Post[] = [...batch, moved];
        async function deliveries(): Promise<Delivery[]> {
          const response = await fetch(monitor + "/deliveries", {
            redirect: "error",
            signal: AbortSignal.timeout(3000),
          });
          expect(response.status).toBe(200);
          return response.json();
        }
        const versions = new Map<string, string>();
        async function check(live: Post[], time: number) {
          for (const post of all) {
            const visible = live.includes(post);
            const {
              posts: [saved],
            } = await checked(await staff.get("posts/" + post.id + "/?include=email,newsletter"));
            expect(saved).toMatchObject({
              id: post.id,
              slug: post.slug,
              title: post.title,
              status: visible ? "published" : "scheduled",
              published_at: post.published_at,
              email: null,
              newsletter: null,
            });
            const expectedVersion = visible
              ? (versions.get(post.id) ?? iso(time))
              : post.updated_at;
            expect(Date.parse(saved.updated_at)).toBe(Date.parse(expectedVersion));
            if (visible) versions.set(post.id, saved.updated_at);
            const slug = "/" + post.slug + "/";
            for (const path of [slug, "/ghost/api/content/posts/slug" + slug + "?key=" + key]) {
              const response = await fetch(target.origin + path, { redirect: "manual" });
              expect(response.status, slug).toBe(visible ? 200 : 404);
              const raw = await response.text();
              expect(raw.includes(post.title), slug).toBe(visible);
              expect(raw.includes(markers.get(post.id)!), slug).toBe(visible);
              if (post === moved) expect(raw).not.toContain(original.title);
              if (visible && path !== slug) {
                const {
                  posts: [item],
                } = JSON.parse(raw);
                expect(item).toMatchObject({
                  id: post.id,
                  title: post.title,
                  url: target.origin + slug,
                });
                expect(Date.parse(item.updated_at)).toBe(Date.parse(saved.updated_at));
                expect(Date.parse(item.published_at)).toBe(Date.parse(post.published_at));
              }
            }
          }
          await expect
            .poll(async () => (await deliveries()).length, { timeout: 10000 })
            .toBe(live.length);
          await pause(1100);
          const received = await deliveries();
          const count =
            import.meta.env.MODE === "changed" && live.length === 12
              ? received.length + 1
              : received.length;
          expect(count, "Exactly one delivery per due post").toBe(live.length);
          const ids: string[] = [];
          for (const delivery of received) {
            expect(delivery.path).toBe("/publish");
            expect(delivery.status).toBe(204);
            const payload = JSON.parse(delivery.body);
            expect(payload.event).toBe(event);
            const { current, previous } = payload.post;
            const post = live.find((p) => p.id === current.id);
            assert(post, "Only due posts may be delivered");
            ids.push(post.id);
            expect(current).toMatchObject({
              id: post.id,
              title: post.title,
              status: "published",
              updated_at: versions.get(post.id),
              published_at: post.published_at,
              url: target.origin + "/" + post.slug + "/",
            });
            expect(previous).toEqual({ status: "scheduled", updated_at: post.updated_at });
          }
          expect(ids.sort()).toEqual(live.map((p) => p.id).sort());
          return received;
        }
        await target.tick(due - minute, due, worker ? 1 : 0);
        await check([], due - minute);
        // Ghost replays every retained callback, including the moved post's stale job.
        // The Worker scans due rows once per Cron invocation.
        async function publish(slot: number, live: Post[], expected: number) {
          const time = slot + 9 * minute;
          for (const published of [expected, 0]) {
            const started = Date.now();
            const results = await target.tick(time, slot, 1);
            if (results) {
              expect(results).toHaveLength(slot === due ? 13 : 1);
              expect(results.reduce((sum, value) => sum + value, 0)).toBe(published);
            }
            const received = await check(live, time);
            if (published) {
              // The receiver uses wall time. Only the editorial timestamps
              // above follow the injected schedule. Report latency without a deadline.
              const offsets = received.slice(-published).map((item) => item.receivedAt - started);
              console.info(
                "Receipt offsets from tick start (ms)",
                published,
                Math.min(...offsets),
                Math.max(...offsets),
              );
            }
          }
        }
        await publish(due, batch, 12);
        await publish(later, all, 1);
      } finally {
        await staff.dispose();
      }
    } finally {
      await target.stop();
    }
  } finally {
    await receiver?.stop();
  }
});
