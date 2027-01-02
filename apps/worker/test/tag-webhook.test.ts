import { afterEach, assert, expect, test, vi } from "vitest";
import {
  addIntegration,
  addWebhook,
  createTagRepository,
  deleteWebhook,
  listWebhooks,
  type Tag,
} from "@ghostflare/database";
import { databaseRuntime, migratePosts } from "../../../packages/database/test/d1";
import { staffContext } from "../src/auth/staff";
import { manageWebhook } from "../src/webhooks/admin";
import { adminTags } from "../src/posts/tags";
import { notifyTagChange } from "../src/webhooks/delivery";

const origin = "http://127.0.0.1:3000";
const receiver = "http://127.0.0.1:3001";
const owner = { id: "owner", name: "Owner", email: "owner@example.test", role: "Owner" } as const;

afterEach(() => vi.unstubAllGlobals());

test("only a successful direct public tag creation notifies current destinations", async () => {
  const runtime = databaseRuntime();
  try {
    const DB = await runtime.getD1Database("DB");
    await migratePosts(DB);
    const env = {
      ADMIN_ORIGIN: origin,
      WEBHOOK_ORIGINS: receiver,
      BETTER_AUTH_SECRET: crypto.randomUUID(),
      DB,
    };
    const tags = createTagRepository(DB);
    const integration = await addIntegration(DB, owner.id, { name: "Harbor" });
    assert.isNotNull(integration);
    for (const [event, target_url, actor, status] of [
      ["tag.deleted", receiver + "/update", owner, 422],
      ["tag.edited", "http://127.0.0.1:3002/disabled", owner, 422],
      ["tag.edited", receiver + "/update", { ...owner, id: "writer", role: "Author" }, 403],
      ["tag.added", "http://127.0.0.1:3002/disabled", owner, 422],
      ["tag.added", receiver + "/update", { ...owner, id: "writer", role: "Author" }, 403],
    ] as const) {
      const request = new Request(origin + "/ghost/api/admin/webhooks/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhooks: [{ event, target_url, integration_id: integration.id }] }),
      });
      const refusal = await manageWebhook(staffContext(request, env), actor);
      expect(refusal?.status).toBe(status);
    }
    expect(await listWebhooks(DB, owner.id)).toEqual([]);
    const register = (target_url: string) =>
      addWebhook(DB, owner.id, {
        integration_id: integration.id,
        event: "tag.added",
        target_url,
      });
    await register(receiver + "/unavailable");
    const removed = await register(receiver + "/removed");
    await register("http://127.0.0.1:3002/disabled");
    await register(receiver + "/update");

    const sent = vi.fn(async (url: string, _init: RequestInit) => {
      if (url === receiver + "/unavailable") {
        await deleteWebhook(DB, owner.id, removed.id);
        return new Response(null, { status: 503 });
      }
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", sent);
    const pending: Promise<void>[] = [];
    const enqueue = (before: Tag | null, saved: Tag) =>
      pending.push(notifyTagChange(env, before, saved));
    async function create(tag: object, contributor = false) {
      const request = new Request(origin + "/ghost/api/admin/tags/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: [tag] }),
      });
      const result = await adminTags(
        request,
        env,
        contributor ? { ...owner, role: "Contributor", id: "guest" } : owner,
        enqueue,
      );
      await Promise.all(pending);
      return result;
    }
    expect((await create({ name: "Denied" }, true)).status).toBe(403);
    expect((await create({ name: "" })).status).toBe(422);
    await DB.prepare(
      "CREATE TRIGGER fail_tag BEFORE INSERT ON tags WHEN NEW.name = 'Rejected' BEGIN SELECT RAISE(ABORT, 'rejected'); END",
    ).run();
    expect((await create({ name: "Rejected" })).status).toBe(500);
    expect(await tags.findBySlug("rejected")).toBeNull();
    expect((await create({ name: "Private", visibility: "internal" })).status).toBe(201);
    expect((await create({ name: "#Proof", visibility: "public" })).status).toBe(201);
    expect((await tags.findBySlug("hash-proof"))?.visibility).toBe("internal");
    expect(sent).not.toHaveBeenCalled();
    const response = await create({ name: "Harbor", description: "Boats" });
    expect(response.status).toBe(201);
    const saved = await tags.findBySlug("harbor");
    assert.isNotNull(saved);
    expect(sent.mock.calls.map(([url, init]) => [url, init.redirect])).toEqual([
      [receiver + "/unavailable", "manual"],
      [receiver + "/update", "manual"],
    ]);
    const [first, last] = sent.mock.calls;
    expect(first[1].body).toBe(last[1].body);
    expect(JSON.parse(String(last[1].body))).toMatchObject({
      event: "tag.added",
      tag: {
        current: {
          id: saved.id,
          name: "Harbor",
          description: "Boats",
          url: origin + "/tag/harbor/",
        },
        previous: {},
      },
    });
    const [failed, disabled, success] = await listWebhooks(DB, owner.id);
    expect(failed.last_triggered_error).toBe("Request failed: ERR_NON_2XX_3XX_RESPONSE");
    expect(disabled.last_triggered_at).toBeNull();
    expect(success.last_triggered_status).toBe("204");
  } finally {
    await runtime.dispose();
  }
});

test("tag.edited requires a committed change between two public versions", async () => {
  const runtime = databaseRuntime();
  try {
    const DB = await runtime.getD1Database("DB");
    await migratePosts(DB);
    const env = {
      ADMIN_ORIGIN: origin,
      WEBHOOK_ORIGINS: receiver,
      BETTER_AUTH_SECRET: crypto.randomUUID(),
      DB,
    };
    const tags = createTagRepository(DB);
    const integration = await addIntegration(DB, owner.id, { name: "Harbor" });
    assert.isNotNull(integration);
    const target_url = receiver + "/update";
    await addWebhook(DB, owner.id, {
      integration_id: integration.id,
      event: "tag.edited",
      target_url,
    });
    const sent = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", sent);
    const first = await tags.create({ name: "Harbor", description: "Boats" });
    async function edit(tag: object, author = false) {
      const request = new Request(origin + "/ghost/api/admin/tags/" + first.id + "/", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: [tag] }),
      });
      const pending: Promise<void>[] = [];
      const response = await adminTags(
        request,
        env,
        author ? { ...owner, role: "Author", id: "writer" } : owner,
        (before, saved) => pending.push(notifyTagChange(env, before, saved)),
      );
      await Promise.all(pending);
      return response;
    }
    expect((await edit({ name: "Denied" }, true)).status).toBe(403);
    expect((await edit({ name: "" })).status).toBe(422);
    await DB.prepare(
      "CREATE TRIGGER abort_edit BEFORE UPDATE ON tags WHEN NEW.name = 'Rejected' BEGIN SELECT RAISE(ABORT, 'rejected'); END",
    ).run();
    expect((await edit({ name: "Rejected" })).status).toBe(500);
    // Simulate the zero-row result of an edit that lost its revision check.
    await DB.prepare(
      "CREATE TRIGGER skip_edit BEFORE UPDATE ON tags WHEN NEW.name = 'Stale' BEGIN SELECT RAISE(IGNORE); END",
    ).run();
    expect((await edit({ name: "Stale" })).status).toBe(409);
    expect(await tags.findById(first.id)).toMatchObject(first);
    expect((await edit({ name: "Harbor" })).status).toBe(200);
    expect((await edit({ name: "#Hidden", visibility: "public" })).status).toBe(200);
    expect((await tags.findById(first.id))?.visibility).toBe("internal");
    expect((await edit({ name: "Private", visibility: "internal" })).status).toBe(200);
    expect((await edit({ name: "Pier", visibility: "public" })).status).toBe(200);
    expect(sent).not.toHaveBeenCalled();
    expect((await listWebhooks(DB, owner.id))[0].last_triggered_at).toBeNull();
    const prior = await tags.findById(first.id);
    assert.isNotNull(prior);
    expect(prior.visibility).toBe("public");
    const response = await edit({ slug: "pier", description: null, meta_title: "Open" });
    expect(response.status).toBe(200);
    const {
      tags: [current],
    } = (await response.json()) as { tags: unknown[] };
    expect(sent).toHaveBeenCalledTimes(1);
    const [[url, init]] = sent.mock.calls;
    expect(url).toBe(target_url);
    expect(init.redirect).toBe("manual");
    expect(JSON.parse(String(init.body))).toEqual({
      event: "tag.edited",
      tag: {
        current,
        previous: {
          slug: "harbor",
          description: "Boats",
          meta_title: null,
          updated_at: prior.updatedAt,
        },
      },
    });
    expect((await listWebhooks(DB, owner.id))[0].last_triggered_status).toBe("204");
  } finally {
    await runtime.dispose();
  }
});
