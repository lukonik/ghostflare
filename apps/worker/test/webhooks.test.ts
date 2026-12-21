import { afterEach, assert, expect, test, vi } from "vitest";
import {
  addIntegration,
  addWebhook,
  createPostRepository,
  deleteWebhook,
  listWebhooks,
  publishDue,
  type ScheduledPublication,
} from "@ghostflare/database";
import { content } from "../../../packages/database/test/content";
import { databaseRuntime, migratePosts } from "../../../packages/database/test/d1";
import { notifyPostChange, notifyScheduledPosts } from "../src/webhooks/delivery";
import { targetAllowed } from "../src/webhooks/target";

const local = {
  ADMIN_ORIGIN: "http://127.0.0.1:3000",
  WEBHOOK_ORIGINS: "https://receiver.example.test, http://127.0.0.1:3001",
  BETTER_AUTH_SECRET: crypto.randomUUID(),
};
const origin = "https://receiver.example.test";
const post = {
  id: "morning",
  title: "Morning",
  slug: "morning",
  authorId: "owner",
  ...content("Opening time"),
};

afterEach(() => vi.unstubAllGlobals());

test("only configured origins may receive a post, with HTTP confined to local fixtures", () => {
  expect(targetAllowed(local, origin + "/post?feed=news")).toBe(true);
  const loopback = "http://127.0.0.1:3001/receive";
  expect(targetAllowed(local, loopback)).toBe(true);
  expect(
    targetAllowed({ ...local, ADMIN_ORIGIN: "https://publication.example.test" }, loopback),
  ).toBe(false);
  expect(targetAllowed({}, origin)).toBe(false);
  for (const url of [
    origin + ":8443/",
    origin + ".other.test/",
    origin + "/post#fragment",
    "https://user@receiver.example.test/",
    "http://127.0.0.1:3002/",
    "file:///test",
    "invalid",
  ])
    expect(targetAllowed(local, url)).toBe(false);
});

test("overlapping ticks send one scheduled publication and never substitute a later edit", async () => {
  const runtime = databaseRuntime();
  try {
    const DB = await runtime.getD1Database("DB");
    await migratePosts(DB);
    const env = { ...local, DB };
    const integration = await addIntegration(DB, "owner", { name: "Morning news" });
    assert.isNotNull(integration);
    await addWebhook(DB, "owner", {
      integration_id: integration.id,
      target_url: origin + "/post",
      event: "post.published",
    });
    const tick = Date.now() + 60000;
    const scheduled = { status: "scheduled", publishedAt: new Date(tick).toISOString() } as const;
    const posts = createPostRepository(DB);
    const draft = await posts.create({ ...post, ...scheduled });
    await createPostRepository(DB, "page").create({
      ...post,
      ...scheduled,
      id: "page",
      slug: "page",
    });
    const captured: ScheduledPublication[] = [];
    const send = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", send);
    const run = () =>
      publishDue(DB, tick, async (rows) => {
        captured.push(...rows);
        await notifyScheduledPosts(env, rows);
      });
    await Promise.all([run(), run()]);
    expect(send).toHaveBeenCalledOnce();
    const [, request] = send.mock.calls[0];
    expect(JSON.parse(String(request.body))).toMatchObject({
      event: "post.published",
      post: {
        current: { id: post.id, title: post.title, status: "published" },
        previous: { status: "scheduled", updated_at: draft.updatedAt },
      },
    });
    const saved = await posts.findById(post.id);
    const changed = await posts.edit(post.id, saved!.updatedAt, { title: "Late edition" });
    expect(changed?.title).toBe("Late edition");
    await notifyScheduledPosts(env, captured);
    expect(send).toHaveBeenCalledOnce();
  } finally {
    await runtime.dispose();
  }
});

test("recheck every destination after a slow receiver and stop at redirects", async () => {
  const runtime = databaseRuntime();
  try {
    const DB = await runtime.getD1Database("DB");
    await migratePosts(DB);
    const env = { ...local, DB };
    const integration = await addIntegration(DB, "owner", { name: "Morning news" });
    assert.isNotNull(integration);
    const register = (target_url: string) =>
      addWebhook(DB, "owner", {
        integration_id: integration.id,
        target_url,
        event: "post.published",
      });
    await register(origin + "/redirect");
    const removed = await register(origin + "/removed");
    await register("https://removed.example.test/post");
    await register(origin + "/success");
    const send = vi.fn(async (url: string, _init: RequestInit) => {
      if (url.endsWith("/redirect")) {
        await deleteWebhook(DB, "owner", removed.id);
        return Response.redirect("https://other.example.test", 307);
      }
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", send);
    const saved = await createPostRepository(DB).create({ ...post, status: "published" }, "owner");
    await notifyPostChange(env, null, saved);
    expect(send.mock.calls.map(([url, init]) => [url, init.redirect])).toEqual([
      [origin + "/redirect", "manual"],
      [origin + "/success", "manual"],
    ]);
    const [redirect, disabled, active] = await listWebhooks(DB, "owner");
    expect(redirect.last_triggered_error).toBe("Request failed: ERR_NON_2XX_3XX_RESPONSE");
    expect(disabled.last_triggered_at).toBeNull();
    expect(active.last_triggered_status).toBe("204");
  } finally {
    await runtime.dispose();
  }
});
