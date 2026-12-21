import { afterEach, assert, beforeEach, expect, test } from "vitest";
import {
  addIntegration,
  addWebhook,
  deleteIntegration,
  deleteWebhook,
  editIntegration,
  editWebhook,
  findWebhooksByEvent,
  isWebhookCurrent,
  listWebhooks,
  recordWebhookResult,
  type WebhookInput,
} from "../src";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let input: WebhookInput;
let actor: { integrationId: string; keyId: string };
let contentId: string;

async function integration(name: string) {
  const created = await addIntegration(db, "owner", { name });
  assert.isNotNull(created);
  return created;
}

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  const app = await integration("Dispatch");
  input = {
    integration_id: app.id,
    target_url: "https://example.test/News",
    event: "post.published",
  };
  actor = { integrationId: app.id, keyId: app.api_keys[1].id };
  contentId = app.api_keys[0].id;
});

afterEach(async () => runtime.dispose());

test("integration actors can manage only their own hooks with a current Admin key", async () => {
  const other = await integration("Second");
  const second = { integration_id: other.id, event: "post.edited", target_url: input.target_url };
  const hook = await addWebhook(db, actor, { ...input, integration_id: other.id });
  expect(hook).toMatchObject({
    ...input,
    id: expect.stringMatching(/^[a-f0-9]{24}$/),
    api_version: "v6.85",
    name: null,
    secret: null,
    last_triggered_at: null,
    last_triggered_status: null,
    last_triggered_error: null,
  });
  expect("revision" in hook || "target_key" in hook).toBe(false);
  const otherHook = await addWebhook(db, "owner", second);
  expect(await listWebhooks(db, "owner")).toEqual([hook, otherHook]);
  expect(await listWebhooks(db, "owner", other.id)).toEqual([otherHook]);
  for (const denied of [
    "writer",
    { ...actor, keyId: contentId },
    { ...actor, keyId: other.api_keys[1].id },
    { integrationId: other.id, keyId: other.api_keys[1].id },
  ]) {
    await expect(editWebhook(db, denied, hook.id, { name: "Denied" })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(deleteWebhook(db, denied, hook.id)).rejects.toMatchObject({ code: "forbidden" });
  }
  expect(await editWebhook(db, actor, "missing", { name: "None" })).toBeNull();
  expect(await deleteWebhook(db, actor, "missing")).toBe(false);
  expect(
    await editWebhook(db, actor, hook.id, { event: "post.unpublished", name: "Removed" }),
  ).toMatchObject({
    name: "Removed",
    event: "post.unpublished",
    integration_id: actor.integrationId,
  });
  expect(await findWebhooksByEvent(db, input.event)).toEqual([]);
  expect(await deleteWebhook(db, actor, hook.id)).toBe(true);
  await addWebhook(db, actor, input);
  expect(await deleteIntegration(db, "owner", actor.integrationId)).toBe(true);
  await expect(addWebhook(db, actor, input)).rejects.toMatchObject({ code: "forbidden" });
  expect(await listWebhooks(db, "owner")).toEqual([otherHook]);
});

test("an explicit empty hook list clears only the edited integration and rolls back with its metadata", async () => {
  const other = await integration("Second");
  const first = await addWebhook(db, actor, input);
  const second = await addWebhook(db, actor, { ...input, event: "post.edited" });
  const third = await addWebhook(db, "owner", {
    ...input,
    integration_id: other.id,
    event: "post.added",
  });
  const id = actor.integrationId;
  await editIntegration(db, "owner", id, { name: "Renamed" });
  await editIntegration(db, "writer", id, { webhooks: [] });
  expect(await listWebhooks(db, "owner")).toEqual([first, second, third]);
  await db
    .prepare(
      "create trigger fail_clear before delete on webhooks begin select raise(abort, 'failed clear'); end",
    )
    .run();
  await expect(
    editIntegration(db, "owner", id, { name: "Rejected", webhooks: [] }).then(Boolean),
  ).rejects.toThrow(/failed clear/);
  expect(await db.prepare("select name from integrations where id=?").bind(id).first("name")).toBe(
    "Renamed",
  );
  expect(await listWebhooks(db, "owner")).toEqual([first, second, third]);
  await db.prepare("drop trigger fail_clear").run();
  await editIntegration(db, "owner", id, { webhooks: [] });
  expect(await listWebhooks(db, "owner")).toEqual([third]);
});

test("only current active Owners and Administrators can read integration hooks", async () => {
  await db.prepare("update staff_user set role='Administrator' where id='writer'").run();
  const created = await addWebhook(db, "writer", input);
  expect(await listWebhooks(db, "writer")).toEqual([created]);
  await db.prepare("update staff_user set status='inactive' where id='writer'").run();
  expect(await listWebhooks(db, "writer")).toEqual([]);
  expect(await listWebhooks(db, "guest")).toEqual([]);
  await expect(addWebhook(db, "writer", input)).rejects.toMatchObject({ code: "forbidden" });
  await expect(deleteWebhook(db, "writer", created.id)).rejects.toMatchObject({
    code: "forbidden",
  });
  expect(await listWebhooks(db, "owner")).toEqual([created]);
});

test("racing case variants and failed edits preserve a single target per event across integrations", async () => {
  const other = await integration("Second");
  const first = { ...input, target_url: input.target_url + "/Šibenik" };
  const same = { ...first, integration_id: other.id, target_url: first.target_url.toLowerCase() };
  const raced = await Promise.allSettled([
    addWebhook(db, actor, first),
    addWebhook(db, "owner", same),
  ]);
  expect(raced.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
  expect(raced.find((outcome) => outcome.status === "rejected")?.reason).toMatchObject({
    code: "duplicate",
  });
  await expect(
    addWebhook(db, "owner", { ...input, integration_id: "missing" }),
  ).rejects.toMatchObject({ code: "integration" });
  const separate = await addWebhook(db, "owner", { ...same, event: "post.published.edited" });
  await expect(
    editWebhook(db, "owner", separate.id, { event: first.event, name: "Rejected" }),
  ).rejects.toMatchObject({ code: "duplicate" });
  expect(await findWebhooksByEvent(db, first.event)).toHaveLength(1);
  expect(await findWebhooksByEvent(db, separate.event)).toEqual([{ ...separate, revision: 1 }]);
});

test("maximum-length targets and signing keys round-trip, invalid replacements roll back", async () => {
  const target_url = input.target_url.padEnd(2000, "海");
  const name = "a".repeat(191);
  const secret = crypto.randomUUID().padEnd(191, "x");
  const hook = await addWebhook(db, actor, {
    ...input,
    event: "post.added",
    name,
    secret,
    target_url,
  });
  const [target] = await findWebhooksByEvent(db, "post.added");
  expect(target.target_url === target_url && target.secret === secret).toBe(true);
  await expect(
    editWebhook(db, actor, hook.id, { target_url: target_url + "x", secret: null }),
  ).rejects.toThrow(/CHECK constraint/);
  expect((await listWebhooks(db, "owner"))[0].secret === secret).toBe(true);
  expect((await editWebhook(db, actor, hook.id, { secret: null }))?.secret).toBeNull();
});

test("results replace earlier outcomes, 410 removes a hook, late callbacks cannot alter replacements", async () => {
  const hook = await addWebhook(db, actor, input);
  const [original] = await findWebhooksByEvent(db, input.event);
  expect(await recordWebhookResult(db, original, 503, "Request failed: HTTPError")).toBe(true);
  expect((await listWebhooks(db, "owner"))[0]).toMatchObject({
    last_triggered_status: "503",
    last_triggered_error: "Request failed: HTTPError",
    last_triggered_at: expect.stringMatching(/Z$/),
  });
  await recordWebhookResult(db, original, null, "Request failed: ETIMEDOUT");
  expect((await listWebhooks(db, "owner"))[0]).toMatchObject({
    last_triggered_status: null,
    last_triggered_error: "Request failed: ETIMEDOUT",
  });
  await recordWebhookResult(db, original, 204);
  expect(await isWebhookCurrent(db, original)).toBe(true);
  const edited = await editWebhook(db, actor, hook.id, { target_url: input.target_url + "/new" });
  expect(await isWebhookCurrent(db, original)).toBe(false);
  expect(edited).toMatchObject({ last_triggered_status: "204", last_triggered_error: null });
  expect(await recordWebhookResult(db, original, 500, "Request failed: unknown")).toBe(false);
  expect(await recordWebhookResult(db, original, 410)).toBe(false);
  expect(await listWebhooks(db, "owner")).toEqual([edited]);
  const [latest] = await findWebhooksByEvent(db, input.event);
  expect(await isWebhookCurrent(db, latest)).toBe(true);
  expect(await recordWebhookResult(db, latest, 410)).toBe(true);
  expect(await isWebhookCurrent(db, latest)).toBe(false);
  expect(await recordWebhookResult(db, latest, 200)).toBe(false);
  expect(await listWebhooks(db, "owner")).toEqual([]);
});
