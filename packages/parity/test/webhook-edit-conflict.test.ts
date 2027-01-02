import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { request, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, adminVersion, type ApiKey } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { publication } from "../target";

const receiver = "http://127.0.0.1:28371";
const signToken: (key: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);

type Webhook = {
  id: string;
  event: string;
  name: string | null;
  target_url: string;
  integration_id: string;
};

type Integration = { id: string; api_keys?: ApiKey[]; webhooks?: Webhook[] };

const mode = import.meta.env.MODE;
const destination = receiver + "/timetable";
const first = { name: "Departures", event: "post.published" };
const second = { name: "Changes", event: "post.edited" };
const collision = { name: "Combined", event: first.event };
const recovery = { name: "Withdrawals", event: "post.unpublished" };

async function json<T>(response: APIResponse, status: number, label: string) {
  expect(response.status(), label).toBe(status);
  expect(response.headers()["content-type"], label).toContain("application/json");
  return adminClientCall<T>(label, () => response.json());
}

function verify(row: Webhook, id: string, owner: string, input: typeof first, label: string) {
  expect(row.id === id, label + " identity").toBe(true);
  expect(row.integration_id === owner, label + " ownership").toBe(true);
  expect(row.target_url === destination, label + " destination").toBe(true);
  expect.soft(row.name, label + " name").toBe(input.name);
  expect.soft(row.event, label + " event").toBe(input.event);
}

test("edits a webhook into an existing event and destination, then recovers", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication({ WEBHOOK_ORIGINS: receiver })
    : publication(undefined, 28370);
  const { origin } = target;
  const baseURL = origin + admin;
  const staff = await request.newContext({
    baseURL,
    extraHTTPHeaders: { Origin: origin, "Accept-Version": adminVersion },
  });
  const tokens = await request.newContext({
    baseURL,
    extraHTTPHeaders: { "Accept-Version": adminVersion },
  });
  try {
    if ("start" in target) target.start?.();
    const password = randomUUID();
    const { name, email, site } = fixture;
    const setup = await adminClientCall("Set up owner", () =>
      staff.post("authentication/setup/", {
        maxRedirects: 0,
        data: { setup: [{ blogTitle: site, name, email, password }] },
      }),
    );
    expect(setup.status()).toBe(201);
    const session = await adminClientCall("Sign in owner", () =>
      staff.post("session/", { maxRedirects: 0, data: { username: email, password } }),
    );
    expect(session.status()).toBe(201);
    const { integrations } = await json<{ integrations: Integration[] }>(
      await staff.post("integrations/", {
        maxRedirects: 0,
        data: { integrations: [{ name: "Ferry updates" }] },
      }),
      201,
      "Create integration",
    );
    assert(integrations.length === 1 && /^[a-f0-9]{24}$/.test(integrations[0].id));
    const [integration] = integrations;
    const key = integration.api_keys?.find((k) => k.type === "admin");
    assert(
      key && key.user_id === null && /^[a-f0-9]{24}:[a-f0-9]{64}$/.test(key.secret),
      "Expected integration Admin key",
    );
    const send = (method: string, path: string, input?: object) =>
      adminClientCall(method + " webhook", () =>
        tokens.fetch(path, {
          method,
          maxRedirects: 0,
          headers: { Authorization: "Ghost " + signToken(key.secret, "/admin/") },
          data: input && { webhooks: [input] },
        }),
      );
    const read = async () => {
      const result = await json<{ integrations: Integration[] }>(
        await staff.get("integrations/" + integration.id + "/?include=webhooks", {
          maxRedirects: 0,
        }),
        200,
        "Staff reread",
      );
      assert(
        result.integrations.length === 1 &&
          result.integrations[0].id === integration.id &&
          result.integrations[0].webhooks,
        "Expected populated integration",
      );
      return result.integrations[0].webhooks;
    };
    async function single(response: APIResponse, status: number, label: string) {
      const { webhooks } = await json<{ webhooks: Webhook[] }>(response, status, label);
      assert(webhooks.length === 1 && /^[a-f0-9]{24}$/.test(webhooks[0].id), label);
      return webhooks[0];
    }
    const create = async (input: typeof first) => {
      const hook = await single(
        await send("POST", "webhooks/", { ...input, target_url: destination }),
        201,
        "Create webhook",
      );
      verify(hook, hook.id, integration.id, input, "Created");
      return hook.id;
    };
    const originalId = await create(first);
    const editedId = await create(second);
    assert(originalId !== editedId, "Distinct hooks");
    const path = (id: string) => "webhooks/" + id + "/";
    async function pair(label: string, expected: typeof first) {
      const rows = await read();
      expect(rows.length, label).toBe(2);
      const original = rows.find((row) => row.id === originalId);
      const edited = rows.find((row) => row.id === editedId);
      assert(original && edited, label);
      verify(original, originalId, integration.id, first, label + " first");
      const copy =
        mode === "changed-event" && label === "Persisted"
          ? { ...edited, event: "post.deleted" }
          : edited;
      verify(copy, editedId, integration.id, expected, label + " second");
    }
    await pair("Before", second);
    const response = await send("PUT", path(editedId), collision);
    // Ghost permits the duplicate edit. Keep its expectation in strict mode on both sites.
    const refused = worker && mode !== "strict";
    const status = mode === "changed-status" ? 409 : response.status();
    expect.soft(status, "Collision status").toBe(refused ? 422 : 200);
    if (response.status() === 200) {
      verify(
        await single(response, 200, "Collision response"),
        editedId,
        integration.id,
        collision,
        "Collision response",
      );
    } else {
      const { errors } = await json<{ errors: { type: string }[] }>(
        response,
        422,
        "Collision refusal",
      );
      expect(errors.map((error) => error.type)).toEqual(["ValidationError"]);
    }
    await pair("Persisted", refused ? second : collision);
    verify(
      await single(await send("PUT", path(editedId), recovery), 200, "Recovery"),
      editedId,
      integration.id,
      recovery,
      "Recovery",
    );
    await pair("Recovered", recovery);
    for (const id of [editedId, originalId]) {
      const deleted = await send("DELETE", path(id));
      expect(deleted.status()).toBe(204);
      expect(await deleted.text()).toBe("");
    }
    expect(await read()).toHaveLength(0);
    expect(
      (await staff.delete("integrations/" + integration.id + "/", { maxRedirects: 0 })).status(),
    ).toBe(204);
  } finally {
    try {
      await Promise.all([staff.dispose(), tokens.dispose()]);
    } finally {
      await target.stop?.();
    }
  }
});
