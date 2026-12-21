import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { request, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, adminVersion, type ApiKey } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { publication } from "../target";

const receiver = "http://127.0.0.1:24567";
const signToken: (key: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);

type Webhook = {
  id: string;
  event: string;
  name: string | null;
  target_url: string;
  secret: string | null;
  integration_id: string;
};

type Integration = { id: string; name: string; api_keys?: ApiKey[]; webhooks?: Webhook[] };

async function checked<T>(response: APIResponse, status: number, label: string): Promise<T> {
  expect(response.status(), label).toBe(status);
  expect(response.headers()["content-type"], label).toContain("application/json");
  return adminClientCall(label + " JSON response", () => response.json());
}

async function webhook(response: APIResponse, status: number, label: string) {
  const { webhooks } = await checked<{ webhooks: Webhook[] }>(response, status, label);
  expect(webhooks, label).toHaveLength(1);
  const [row] = webhooks;
  expect(row.id, label).toMatch(/^[a-f0-9]{24}$/);
  expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
  if (status === 201) expect(response.headers().location, label).toBeUndefined();
  return row;
}

async function denied(response: APIResponse, status: number, type: string, label: string) {
  const { errors } = await checked<{ errors: { type: string }[] }>(response, status, label);
  expect(
    errors.map((error) => error.type),
    label,
  ).toEqual([type]);
}

async function deleted(response: APIResponse, label: string) {
  expect(response.status(), label).toBe(204);
  expect(await response.text(), label).toBe("");
}

function tokenHeaders(integration: Integration) {
  const key = integration.api_keys?.find(({ type }) => type === "admin");
  assert(
    key && /^[a-f0-9]{24}:[a-f0-9]{64}$/.test(key.secret),
    "Expected an Admin integration key",
  );
  return { Authorization: "Ghost " + signToken(key.secret, "/admin/") };
}

test("Publication webhooks belong to their integration and only its key or a staff session can manage them", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication({ WEBHOOK_ORIGINS: receiver })
    : publication(undefined, 2538);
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
        data: { setup: [{ blogTitle: site, name, email, password }] },
      }),
    );
    expect(setup.status(), "Set up owner").toBe(201);
    const session = await adminClientCall("Sign in owner", () =>
      staff.post("session/", { data: { username: email, password } }),
    );
    expect(session.status(), "Sign in owner").toBe(201);

    async function createIntegration(name: string) {
      const { integrations } = await checked<{ integrations: Integration[] }>(
        await staff.post("integrations/", { data: { integrations: [{ name }] } }),
        201,
        "Create integration",
      );
      assert(integrations.length === 1 && integrations[0].id, "Expected one integration");
      return integrations[0];
    }

    const owner = await createIntegration("Departures feed");
    const other = await createIntegration("Arrivals feed");
    const ownerPath = `integrations/${owner.id}/`;
    const otherPath = `integrations/${other.id}/`;
    const include = "?include=webhooks";
    const read = async (path: string) => {
      const { integrations } = await checked<{ integrations: Integration[] }>(
        await staff.get(path),
        200,
        "Read integration",
      );
      assert(integrations.length === 1, "Expected one integration");
      return integrations[0];
    };
    const send = (integration: Integration, method: string, path: string, input?: object) =>
      adminClientCall(`${method} as integration`, () =>
        tokens.fetch(path, {
          method,
          headers: tokenHeaders(integration),
          data: input && { webhooks: [input] },
        }),
      );
    const input = {
      name: "Departure board",
      event: "post.published",
      target_url: receiver + "/departures",
      secret: "synthetic-webhook-secret",
    };
    const data = (input: object) => ({ data: { webhooks: [input] } });

    const created = await webhook(
      await send(owner, "POST", "webhooks/", { ...input, integration_id: other.id }),
      201,
      "Create webhook using integration key",
    );
    expect(created).toMatchObject(input);
    const integrationId = import.meta.env.MODE === "changed" ? other.id : created.integration_id;
    expect(integrationId, "The key's integration owns the webhook").toBe(owner.id);
    const path = `webhooks/${created.id}/`;
    expect((await read(ownerPath)).webhooks).toBeUndefined();
    expect((await read(ownerPath + include)).webhooks).toEqual([created]);
    expect((await read(otherPath + include)).webhooks).toEqual([]);

    await denied(
      await staff.post("webhooks/", data(input)),
      422,
      "ValidationError",
      "Session needs an integration ID to create a webhook",
    );
    await denied(
      await send(other, "POST", "webhooks/", { ...input, target_url: receiver + "/DEPARTURES" }),
      422,
      "ValidationError",
      "A different integration cannot duplicate an event and target",
    );
    await denied(
      await send(other, "PUT", path, { name: "Wrong integration" }),
      403,
      "NoPermissionError",
      "A different integration cannot edit the webhook",
    );
    await denied(
      await send(other, "DELETE", path),
      403,
      "NoPermissionError",
      "A different integration cannot delete the webhook",
    );
    expect((await read(ownerPath + include)).webhooks).toEqual([created]);

    const edit = { name: "Removed departure", event: "post.unpublished" };
    const edited = await webhook(
      await send(owner, "PUT", path, { ...edit, integration_id: other.id }),
      200,
      "Edit webhook using the owning integration key",
    );
    expect(edited).toMatchObject({ ...input, ...edit, id: created.id, integration_id: owner.id });
    expect((await read(ownerPath + include)).webhooks).toEqual([edited]);

    const fullPath = ownerPath + "?include=api_keys,webhooks";
    const full = await read(fullPath);
    const keys = full.api_keys;
    assert(keys?.length === 2, "Expected both integration keys in the populated response");
    expect(full.webhooks).toEqual([edited]);
    const renamed = "Updated departures feed";
    const { integrations } = await checked<{ integrations: Integration[] }>(
      await adminClientCall("Save populated integration", () =>
        staff.put(fullPath, { data: { integrations: [{ ...full, name: renamed }] } }),
      ),
      200,
      "Save populated integration",
    );
    assert(integrations.length === 1, "Expected one integration after saving");
    const saved = await read(fullPath);
    for (const integration of [integrations[0], saved]) {
      expect(integration.name).toBe(renamed);
      expect(integration.webhooks).toMatchObject([
        { ...input, ...edit, id: edited.id, integration_id: owner.id },
      ]);
      const secrets = new Map(integration.api_keys?.map(({ id, secret }) => [id, secret]));
      expect(
        secrets.size === keys.length && keys.every(({ id, secret }) => secrets.get(id) === secret),
        "Integration key IDs and secrets survive a name change",
      ).toBe(true);
    }

    const second = await webhook(
      await staff.post("webhooks/", data({ ...input, integration_id: other.id })),
      201,
      "Create webhook using a session and the same URL for a different event",
    );
    expect(second).toMatchObject({ ...input, integration_id: other.id });
    expect((await read(otherPath + include)).webhooks).toEqual([second]);
    await deleted(await staff.delete(otherPath), "Delete the second integration with its webhook");
    await denied(
      await staff.get(otherPath + include),
      404,
      "NotFoundError",
      "Deleted integration is missing",
    );
    await denied(
      await send(owner, "DELETE", `webhooks/${second.id}/`),
      404,
      "NotFoundError",
      "Deleting an integration also removes its webhook",
    );
    expect((await read(ownerPath + include)).webhooks).toEqual(saved.webhooks);
    await deleted(await send(owner, "DELETE", path), "Delete webhook using its own key");
    expect((await read(ownerPath + include)).webhooks).toEqual([]);
    await denied(
      await send(owner, "PUT", path, edit),
      404,
      "NotFoundError",
      "Editing a deleted webhook returns not found",
    );
  } finally {
    try {
      await Promise.all([staff.dispose(), tokens.dispose()]);
    } finally {
      await target.stop?.();
    }
  }
});
