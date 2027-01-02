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
import { notifyTagAdded } from "../src/webhooks/delivery";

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
      ["tag.edited", receiver + "/update", owner, 422],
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
    const enqueue = (tag: Tag) => pending.push(notifyTagAdded(env, tag));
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
