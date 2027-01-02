import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { webhookGhostPublication } from "../webhook-ghost-target";
import { webhookReceiver, type Delivery } from "../webhook-receiver";

type Hook = {
  id: string;
  event: string;
  integration_id: string;
  target_url: string;
  last_triggered_status: string | null;
  last_triggered_at: string | null;
  last_triggered_error: string | null;
};
type Tag = {
  id: string;
  name: string;
  slug: string;
  visibility: string;
  url: string;
  updated_at: string;
};
const edited = "tag.edited";

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  expect(response.headers()["content-type"]).toContain("application/json");
  return response.json();
}

async function exercise(
  staff: APIRequestContext,
  destination: string,
  monitor: string,
  origin: string,
) {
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
    await staff.post("integrations/", {
      data: { integrations: [{ name: "Harbor changes" }] },
    }),
    201,
  );
  expect(integration.id).toMatch(/^[a-f0-9]{24}$/);
  const secret = randomBytes(32).toString("hex");
  async function register(event: string, path: string) {
    const hook = { event, target_url: destination + path, integration_id: integration.id };
    const response = await staff.post("webhooks/", { data: { webhooks: [{ ...hook, secret }] } });
    expect(response.status(), "Register " + event).toBe(201);
    const { webhooks } = await checked(response, 201);
    expect(webhooks).toMatchObject([
      { ...hook, id: expect.stringMatching(/^[a-f0-9]{24}$/), last_triggered_status: null },
    ]);
    return { ...hook, id: webhooks[0].id as string };
  }
  async function list(): Promise<Hook[]> {
    const { integrations } = await checked(
      await staff.get(`integrations/${integration.id}/?include=webhooks`),
    );
    expect(integrations).toMatchObject([{ id: integration.id }]);
    return integrations[0].webhooks.map(
      ({
        id,
        event,
        integration_id,
        target_url,
        last_triggered_status,
        last_triggered_at,
        last_triggered_error,
      }: Hook) => ({
        id,
        event,
        integration_id,
        target_url,
        last_triggered_status,
        last_triggered_at,
        last_triggered_error,
      }),
    );
  }
  async function paths() {
    const response = await fetch(monitor + "/deliveries", {
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    expect(response.status).toBe(200);
    return (await response.json()) as Delivery[];
  }
  async function save(name: string, slug: string, id?: string): Promise<Tag> {
    const data = { tags: [{ name, slug }] };
    const result = id
      ? await staff.put(`tags/${id}/`, { data })
      : await staff.post("tags/", { data });
    const { tags } = await checked(result, id ? 200 : 201);
    expect(tags).toMatchObject([
      { id: id ?? expect.stringMatching(/^[a-f0-9]{24}$/), name, slug, visibility: "public" },
    ]);
    const saved = await checked(await staff.get(`tags/${tags[0].id}/`));
    expect(saved.tags).toMatchObject([{ id: tags[0].id, name, slug, visibility: "public" }]);
    return saved.tags[0];
  }
  async function remove(hook: Pick<Hook, "id">) {
    expect((await staff.delete(`webhooks/${hook.id}/`)).status()).toBe(204);
  }

  async function delivered(hook: Awaited<ReturnType<typeof register>>, expectedPaths: string[]) {
    await expect
      .poll(async () => (await paths()).map((d) => d.path), { timeout: 10000 })
      .toEqual(expectedPaths);
    const delivery = (await paths())[expectedPaths.length - 1];
    expect(delivery.status).toBe(204);
    expect(delivery.headers["content-type"]).toBe("application/json");
    expect(delivery.headers["content-version"]).toBe("v6.85");
    expect(Number(delivery.headers["content-length"])).toBe(Buffer.byteLength(delivery.body));
    expect(delivery.headers.authorization).toBeUndefined();
    const requestData = JSON.stringify([delivery.headers, delivery.body]);
    expect(
      [password, secret].some((value) => requestData.includes(value)),
      "No credentials in the callback",
    ).toBe(false);
    expect(delivery.headers.cookie).toBeUndefined();
    const signature = delivery.headers["x-ghost-signature"];
    const match =
      typeof signature === "string" && /^sha256=([a-f0-9]{64}), t=(\d{13})$/.exec(signature);
    assert(match, "Signed tag delivery");
    const [, digest, timestamp] = match;
    const expected = createHmac("sha256", secret)
      .update(delivery.body + timestamp)
      .digest("hex");
    expect(digest === expected, "Tag body and timestamp signature").toBe(true);
    expect(Math.abs(delivery.receivedAt - Number(timestamp))).toBeLessThan(10000);

    await expect
      .poll(async () => (await list()).find((h) => h.id === hook.id), { timeout: 10000 })
      .toMatchObject({
        ...hook,
        last_triggered_status: "204",
        last_triggered_at: expect.any(String),
        last_triggered_error: null,
      });
    return JSON.parse(delivery.body);
  }
  const empty = {
    last_triggered_status: null,
    last_triggered_at: null,
    last_triggered_error: null,
  };
  const creation = await register("tag.added", "/publish");
  const edit = await register(edited, "/update");
  const hooks = await list();
  expect(hooks).toHaveLength(2);
  for (const hook of [creation, edit]) expect(hooks).toContainEqual({ ...hook, ...empty });
  const first = await save("Harbor café", "harbor-cafe");
  expect(first.url).toBe(origin + "/tag/harbor-cafe/");
  expect(first.updated_at).toEqual(expect.any(String));
  const created = await delivered(creation, ["/publish"]);
  expect(created).toEqual({ event: "tag.added", tag: { current: first, previous: {} } });
  const afterCreation = await list();
  expect(afterCreation).toContainEqual({ ...edit, ...empty });
  const rejected = await checked(
    await staff.put("tags/" + first.id + "/", { data: { tags: [{ name: "" }] } }),
    422,
  );
  expect(rejected.errors).toMatchObject([{ type: "ValidationError", property: "name" }]);
  await pause(1100);
  expect(
    (await paths()).map((d) => d.path),
    "No extra callback on creation or rejected edit",
  ).toEqual(["/publish"]);
  expect((await checked(await staff.get("tags/" + first.id + "/"))).tags).toEqual([first]);
  expect(await list()).toEqual(afterCreation);
  const renamed = await save("Evening café", first.slug, first.id);
  expect(renamed.url).toBe(first.url);
  expect(Date.parse(renamed.updated_at)).toBeGreaterThan(Date.parse(first.updated_at));
  const expectedPaths = ["/publish", "/update"];
  const payload = await delivered(edit, expectedPaths);
  const previous = { ...payload.tag.previous };
  if (import.meta.env.MODE === "changed") previous.name = "Wrong name";
  expect(previous.name, "Previous public tag name").toBe(first.name);
  expect(payload).toEqual({
    event: edited,
    tag: { current: renamed, previous: { name: first.name, updated_at: first.updated_at } },
  });
  await remove(edit);
  const remaining = afterCreation.filter((h) => h.id === creation.id);
  expect(await list()).toEqual(remaining);
  await save("Closing time", first.slug, first.id);
  await pause(1100);
  const received = (await paths()).map((d) => d.path);
  if (import.meta.env.MODE === "changed-count") received.push("/update");
  expect(received, "Callback count after hook removal").toHaveLength(expectedPaths.length);
  expect(received).toEqual(expectedPaths);
  expect(await list()).toEqual(remaining);
  await remove(creation);
  expect(await list()).toEqual([]);
}

test("A public rename delivers one signed tag.edited callback with only changed prior fields", async () => {
  const receiver = process.env.PARITY_WORKER === "1" ? await webhookReceiver() : undefined;
  try {
    const target = receiver
      ? await (
          await import("../worker-target")
        ).workerPublication({ WEBHOOK_ORIGINS: receiver.origin, WEBHOOK_ALLOW_INTERNAL: "true" })
      : webhookGhostPublication(true, false, 28573);
    try {
      if ("start" in target) target.start();
      const destination = receiver?.origin ?? ("destination" in target && target.destination);
      const monitor = receiver?.origin ?? ("receiver" in target && target.receiver);
      assert(destination && monitor);
      for (const address of [destination, monitor, target.origin])
        expect(new URL(address).hostname).toBe("127.0.0.1");
      const staff = await request.newContext({
        baseURL: target.origin + "/ghost/api/admin/",
        extraHTTPHeaders: { Origin: target.origin },
        maxRedirects: 0,
      });
      try {
        await exercise(staff, destination, monitor, target.origin);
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
