import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { webhookGhostPublication } from "../webhook-ghost-target";
import { webhookReceiver, type Delivery } from "../webhook-receiver";

const worker = process.env.PARITY_WORKER === "1";
const body = "The café opens at seven.";
const revisedBody = "The café opens at eight.";
const document = content(body);
const revisedDocument = content(revisedBody);
const events = {
  publish: "post.published",
  update: "post.published.edited",
  withdraw: "post.unpublished",
} as const;
const title = "Harbor café";
const slug = "harbor-cafe";
const revised = "Harbor café hours";
const responseError = "Request failed: ERR_NON_2XX_3XX_RESPONSE";

const createdPostKeys = [
  "authors",
  "canonical_url",
  "codeinjection_foot",
  "codeinjection_head",
  "comment_id",
  "created_at",
  "custom_excerpt",
  "custom_template",
  "email_only",
  "email_segment",
  "email_subject",
  "excerpt",
  "feature_image",
  "feature_image_alt",
  "feature_image_caption",
  "featured",
  "frontmatter",
  "html",
  "id",
  "meta_description",
  "meta_title",
  "og_description",
  "og_image",
  "og_title",
  "plaintext",
  "post_revisions",
  "primary_author",
  "primary_tag",
  "published_at",
  "reading_time",
  "slug",
  "status",
  "tags",
  "tiers",
  "title",
  "twitter_description",
  "twitter_image",
  "twitter_title",
  "updated_at",
  "url",
  "uuid",
  "visibility",
];
const editedPostKeys = [...createdPostKeys, "count"].sort();

type Post = {
  id: string;
  uuid: string;
  title: string;
  slug: string;
  status: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};
type Hook = {
  id: string;
  event: string;
  target_url: string;
  integration_id: string;
  last_triggered_at: string | null;
  last_triggered_status: string | null;
  last_triggered_error: string | null;
};

async function json<T>(response: APIResponse, status: number, step: string): Promise<T> {
  expect(response.status(), step).toBe(status);
  try {
    return await response.json();
  } catch {
    throw new Error(step + " returned invalid JSON");
  }
}

async function withPublication(
  allowInternal: boolean,
  exercise: (
    staff: APIRequestContext,
    origin: string,
    destination: string,
    read: () => Promise<Delivery[]>,
    fixtureSql: (sql: string) => Promise<void>,
  ) => Promise<void>,
) {
  const receiver = worker ? await webhookReceiver() : undefined;
  try {
    const target = receiver
      ? await (
          await import("../worker-target")
        ).workerPublication({
          WEBHOOK_ORIGINS: receiver.origin,
          ...(allowInternal ? { WEBHOOK_ALLOW_INTERNAL: "true" } : {}),
        })
      : webhookGhostPublication(allowInternal);
    try {
      if ("start" in target) target.start();
      const receiverOrigin = receiver?.origin ?? ("receiver" in target && target.receiver);
      const destination = receiver?.origin ?? ("destination" in target && target.destination);
      assert(receiverOrigin && destination, "Expected a loopback-only test receiver");
      const staff = await request.newContext({
        baseURL: target.origin + "/ghost/api/admin/",
        extraHTTPHeaders: { Origin: target.origin },
        maxRedirects: 0,
      });
      try {
        const password = randomUUID();
        const { name, email, site } = fixture;
        expect(
          (
            await staff.post("authentication/setup/", {
              data: { setup: [{ blogTitle: site, name, email, password }] },
            })
          ).status(),
        ).toBe(201);
        expect(
          (await staff.post("session/", { data: { username: email, password } })).status(),
        ).toBe(201);
        const read = async () => {
          const response = await fetch(receiverOrigin + "/deliveries", {
            redirect: "error",
            signal: AbortSignal.timeout(3000),
          });
          expect(response.status, "Read captured deliveries").toBe(200);
          return response.json();
        };
        const fixtureSql = async (sql: string) => {
          if ("db" in target) await target.db.prepare(sql).run();
          else target.fixtureSql(sql);
        };
        await exercise(staff, target.origin, destination, read, fixtureSql);
      } finally {
        await staff.dispose();
      }
    } finally {
      await target.stop();
    }
  } finally {
    await receiver?.stop();
  }
}

async function configure(staff: APIRequestContext, destination: string, name = "Harbor receiver") {
  const [{ id }] = (
    await json<{ integrations: { id: string }[] }>(
      await staff.post("integrations/", {
        data: { integrations: [{ name }] },
      }),
      201,
      "Create custom integration",
    )
  ).integrations;
  return {
    id,
    async add(event: string, path: string, secret?: string) {
      const data = {
        event,
        name: path.slice(1),
        target_url: destination + path,
        integration_id: id,
        secret,
      };
      const [hook] = (
        await json<{ webhooks: Hook[] }>(
          await staff.post("webhooks/", { data: { webhooks: [data] } }),
          201,
          "Register " + path,
        )
      ).webhooks;
      expect(hook).toMatchObject({
        event,
        target_url: data.target_url,
        integration_id: id,
        last_triggered_at: null,
        last_triggered_status: null,
        last_triggered_error: null,
      });
      return hook;
    },
    async list() {
      return (
        await json<{ integrations: { webhooks: Hook[] }[] }>(
          await staff.get(`integrations/${id}/?include=webhooks`),
          200,
          "Read integration delivery outcomes",
        )
      ).integrations[0].webhooks;
    },
  };
}

async function createPost(staff: APIRequestContext, status = "draft") {
  const { posts } = await json<{ posts: Post[] }>(
    await staff.post("posts/", {
      data: { posts: [{ title, slug, lexical: document.lexical, status }] },
    }),
    201,
    "Create " + status + " post",
  );
  return posts[0];
}

async function editPost(staff: APIRequestContext, post: Post, patch: object) {
  const { posts } = await json<{ posts: Post[] }>(
    await staff.put(`posts/${post.id}/`, {
      data: { posts: [{ updated_at: post.updated_at, ...patch }] },
    }),
    200,
    "Save post change",
  );
  return posts[0];
}

async function pollDelivery(read: () => Promise<Delivery[]>, path: string, count = 1) {
  const matching = async () => (await read()).filter((delivery) => delivery.path === path);
  await expect.poll(async () => (await matching()).length, { timeout: 10_000 }).toBe(count);
  return (await matching())[count - 1];
}

function verifyRevisions(
  delivery: Delivery,
  history: readonly { post: Post; lexical: string; reason: string }[],
  latest: "appended" | "existing" = "appended",
) {
  const { current } = JSON.parse(delivery.body).post;
  const revisions = current.post_revisions;
  expect(revisions, delivery.path + " revision count").toHaveLength(history.length);
  let priorTime = 0;
  for (const [index, { post, lexical, reason }] of history.entries()) {
    const revision = revisions[index];
    expect(revision).toMatchObject({
      id: expect.any(String),
      post_id: post.id,
      post_status: post.status,
      reason,
      title: post.title,
      created_at: expect.any(String),
      created_at_ts: expect.any(Number),
      custom_excerpt: null,
      feature_image: null,
      feature_image_alt: null,
      feature_image_caption: null,
    });
    expect(JSON.parse(revision.lexical)).toEqual(JSON.parse(lexical));
    expect(revision.created_at_ts).toBeGreaterThan(priorTime);
    expect(Math.abs(Date.parse(revision.created_at) - Date.parse(post.updated_at))).toBeLessThan(
      2000,
    );
    expect(Math.abs(revision.created_at_ts - Date.parse(revision.created_at))).toBeLessThan(1000);
    priorTime = revision.created_at_ts;
    // Only a new snapshot appended by this save omits the author relation.
    if (latest === "appended" && index === history.length - 1) {
      expect(revision).not.toHaveProperty("author");
    } else {
      expect(revision.author).toMatchObject({
        id: current.primary_author.id,
        name: fixture.name,
      });
      expect(revision.author).not.toHaveProperty("roles");
      expect(revision.author).not.toHaveProperty("url");
    }
  }
}

function verifyDelivery(delivery: Delivery, status: number, secret?: string) {
  expect(delivery.status, delivery.path + " configured receiver response").toBe(status);
  expect(delivery.headers["content-type"]).toBe("application/json");
  expect(delivery.headers["content-version"]).toBe("v6.85");
  expect(Number(delivery.headers["content-length"])).toBe(Buffer.byteLength(delivery.body));
  expect(delivery.headers.authorization).toBeUndefined();
  expect(delivery.headers.cookie).toBeUndefined();
  const signature = delivery.headers["x-ghost-signature"];
  if (secret) {
    const match =
      typeof signature === "string" && /^sha256=([a-f0-9]{64}), t=(\d{13})$/.exec(signature);
    assert(match, "Signed delivery has the Ghost signature header");
    const [, digest, timestamp] = match;
    const expected = createHmac("sha256", secret)
      .update(delivery.body + timestamp)
      .digest("hex");
    expect(digest === expected, "Signature covers the raw UTF-8 body and timestamp").toBe(true);
    expect(Math.abs(delivery.receivedAt - Number(timestamp))).toBeLessThan(10_000);
  } else {
    expect(signature, "An unsigned destination omits the signature header").toBeUndefined();
  }
}

function verifyPost(
  delivery: Delivery,
  event: string,
  saved: Post,
  previous: object,
  url: string,
  text = body,
) {
  const payload = JSON.parse(delivery.body);
  expect(Object.keys(payload).sort()).toEqual(["event", "post"]);
  expect(Object.keys(payload.post).sort()).toEqual(["current", "previous"]);
  const { current, previous: before } = payload.post;
  // Exercise the comparison with the wrong event name after validating the signature.
  const deliveredEvent =
    import.meta.env.MODE === "changed" && event === events.withdraw
      ? events.publish
      : payload.event;
  expect(deliveredEvent, "Delivery event for " + delivery.path).toBe(event);
  const directCreate = Object.keys(previous).length === 0;
  expect(Object.keys(current).sort(), "Current post payload keys").toEqual(
    directCreate ? createdPostKeys : editedPostKeys,
  );
  expect(current).toMatchObject({
    created_at: saved.created_at,
    primary_tag: null,
    post_revisions: expect.any(Array),
    primary_author: { name: fixture.name },
    authors: [expect.objectContaining({ name: fixture.name })],
    id: saved.id,
    uuid: saved.uuid,
    title: saved.title,
    slug,
    status: saved.status,
    updated_at: saved.updated_at,
    published_at: saved.published_at,
    url,
    html: content(text).html,
    plaintext: text,
    excerpt: text,
    visibility: "public",
    tags: [],
  });
  expect(before).toEqual(previous);
}

test("An unchanged draft sends no edit webhook before the next real change", async () => {
  await withPublication(true, async (staff, origin, destination, read, fixtureSql) => {
    const integration = await configure(staff, destination);
    await integration.add("post.edited", "/update");
    const draft = await createPost(staff);
    await pause(1100);
    const repeated = await editPost(staff, draft, {
      title,
      status: "draft",
      lexical: document.lexical,
    });
    await pause(1100);
    const captured = await read();
    const count = import.meta.env.MODE === "changed" ? captured.length + 1 : captured.length;
    expect.soft(count, "No delivery for unchanged draft").toBe(0);
    expect.soft(repeated.updated_at).toBe(draft.updated_at);

    const saved = await editPost(staff, repeated, { title: revised, lexical: document.lexical });
    const delivery = await pollDelivery(read, "/update");
    verifyDelivery(delivery, 204);
    verifyPost(
      delivery,
      "post.edited",
      saved,
      { title, updated_at: draft.updated_at },
      `${origin}/p/${draft.uuid}/`,
    );
    verifyRevisions(
      delivery,
      [{ post: draft, lexical: document.lexical, reason: "initial_revision" }],
      "existing",
    );
    expect(await read()).toHaveLength(1);

    // The rename has not been backed up yet. A repeated save can create a
    // recovery snapshot without changing the version used by other editors.
    expect(draft.id).toMatch(/^[a-f0-9]{24}$/);
    const age = worker
      ? "created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '-11 minutes')"
      : "created_at_ts = created_at_ts - 660000";
    await fixtureSql(`UPDATE post_revisions SET ${age} WHERE post_id = '${draft.id}'`);
    await pause(1100);
    const repeat = { title: revised, lexical: document.lexical };
    const path = `posts/${draft.id}/`;
    await fixtureSql(`CREATE TRIGGER reject_snapshot AFTER INSERT ON post_revisions
      WHEN NEW.reason = 'background_save' BEGIN SELECT RAISE(ABORT, 'Fixture rollback'); END`);
    const failed = await staff.put(path, {
      data: { posts: [{ updated_at: saved.updated_at, ...repeat }] },
    });
    expect(failed.status(), "Recovery snapshot failed").toBe(500);
    await fixtureSql("DROP TRIGGER reject_snapshot");
    const reopened = await json<{ posts: Post[] }>(
      await staff.get(path),
      200,
      "Read after rollback",
    );
    expect(reopened.posts[0]).toMatchObject({ ...repeat, updated_at: saved.updated_at });
    const backedUp = await editPost(staff, saved, repeat);
    expect.soft(backedUp.updated_at).toBe(saved.updated_at);
    await pause(1100);
    expect(await read()).toHaveLength(1);
    const last = await editPost(staff, backedUp, { title: "Winter hours" });
    const next = await pollDelivery(read, "/update", 2);
    verifyPost(
      next,
      "post.edited",
      last,
      { title: revised, updated_at: saved.updated_at },
      `${origin}/p/${draft.uuid}/`,
    );
    const snapshots = JSON.parse(next.body).post.current.post_revisions;
    const observed = import.meta.env.MODE === "changed" ? snapshots.slice(0, 1) : snapshots;
    expect(
      observed.map(({ reason, title }: { reason: string; title: string }) => [reason, title]),
      "One recovery snapshot for the renamed draft",
    ).toEqual([
      ["initial_revision", title],
      ["background_save", revised],
    ]);
  });
});

test("Signed webhook deliveries follow publication, published edits and withdrawal", async () => {
  await withPublication(true, async (staff, origin, destination, read) => {
    const integration = await configure(staff, destination);
    const secret = randomBytes(32).toString("hex");
    const publish = await integration.add(events.publish, "/publish", secret);
    const slow = await integration.add(events.publish, "/slow");
    const slowBody = await integration.add(events.publish, "/slow-body");
    const edit = await integration.add(events.update, "/update", secret);
    const withdraw = await integration.add(events.withdraw, "/withdraw", secret);
    const failing = await integration.add(events.update, "/unavailable");
    const retired = await integration.add(events.update, "/gone");
    const removed = await integration.add(events.update, "/removed");
    expect((await staff.delete(`webhooks/${removed.id}/`)).status()).toBe(204);
    expect((await integration.list()).map(({ id }) => id)).not.toContain(removed.id);
    const draft = await createPost(staff);
    await pause(1100);
    expect(await read()).toHaveLength(0);

    const published = await editPost(staff, draft, { status: "published" });
    const publication = await pollDelivery(read, "/publish");
    const permalink = `${origin}/${slug}/`;
    verifyDelivery(publication, 204, secret);
    expect(publication.headers["user-agent"]).toBe(
      "Ghost/6.85 (https://github.com/TryGhost/Ghost)",
    );
    verifyPost(
      publication,
      events.publish,
      published,
      { status: "draft", updated_at: draft.updated_at, published_at: null },
      permalink,
    );
    const initialHistory = [
      { post: draft, lexical: document.lexical, reason: "initial_revision" },
      { post: published, lexical: document.lexical, reason: "published" },
    ];
    verifyRevisions(publication, initialHistory);
    expect((await fetch(permalink)).status).toBe(200);
    verifyDelivery(await pollDelivery(read, "/slow"), 204);
    verifyDelivery(await pollDelivery(read, "/slow-body"), 200);
    await expect
      .poll(
        async () => {
          const hooks = await integration.list();
          return [slow, slowBody].map((hook) => hooks.find(({ id }) => id === hook.id));
        },
        { timeout: 10_000 },
      )
      .toEqual(
        [
          { id: slow.id, status: null },
          { id: slowBody.id, status: "200" },
        ].map(({ id, status }) =>
          expect.objectContaining({
            id,
            last_triggered_at: expect.any(String),
            last_triggered_status: status,
            last_triggered_error: "Request failed: ETIMEDOUT",
          }),
        ),
      );

    await pause(1100);
    const updated = await editPost(staff, published, { title: revised });
    const edited = await pollDelivery(read, "/update");
    verifyDelivery(edited, 204, secret);
    verifyPost(
      edited,
      events.update,
      updated,
      { title, updated_at: published.updated_at },
      permalink,
    );
    const unavailable = await pollDelivery(read, "/unavailable");
    const gone = await pollDelivery(read, "/gone");
    verifyDelivery(unavailable, 503);
    verifyDelivery(gone, 410);
    expect(
      unavailable.body === edited.body && gone.body === edited.body,
      "The same event goes to all destinations",
    ).toBe(true);
    await expect
      .poll(
        async () => {
          const hooks = await integration.list();
          return {
            failed: hooks.find(({ id }) => id === failing.id),
            hasRetired: hooks.some(({ id }) => id === retired.id),
          };
        },
        { timeout: 10_000 },
      )
      .toMatchObject({
        failed: {
          last_triggered_at: expect.any(String),
          last_triggered_status: "503",
          last_triggered_error: responseError,
        },
        hasRetired: false,
      });
    expect((await fetch(permalink)).status, "Post remains public after destination errors").toBe(
      200,
    );

    const changedTarget = await staff.put(`webhooks/${failing.id}/`, {
      data: { webhooks: [{ target_url: destination + "/recover" }] },
    });
    expect(changedTarget.status(), "Point retained webhook at a working destination").toBe(200);
    await pause(1100);
    const recovered = await editPost(staff, updated, { title, lexical: revisedDocument.lexical });
    const recovery = await pollDelivery(read, "/recover");
    verifyDelivery(recovery, 204);
    verifyPost(
      recovery,
      events.update,
      recovered,
      {
        title: revised,
        updated_at: updated.updated_at,
        html: document.html,
        plaintext: revisedBody,
      },
      permalink,
      revisedBody,
    );
    await expect
      .poll(async () => (await integration.list()).find(({ id }) => id === failing.id), {
        timeout: 10_000,
      })
      .toMatchObject({ last_triggered_status: "204", last_triggered_error: null });
    expect((await read()).filter(({ path }) => path === "/update")).toHaveLength(2);

    await pause(1100);
    const withdrawn = await editPost(staff, recovered, { status: "draft" });
    const withdrawal = await pollDelivery(read, "/withdraw");
    verifyDelivery(withdrawal, 204, secret);
    verifyPost(
      withdrawal,
      events.withdraw,
      withdrawn,
      { status: "published", updated_at: recovered.updated_at },
      `${origin}/p/${withdrawn.uuid}/`,
      revisedBody,
    );
    verifyRevisions(withdrawal, [
      ...initialHistory,
      { post: updated, lexical: document.lexical, reason: "published" },
      { post: recovered, lexical: revisedDocument.lexical, reason: "published" },
      { post: withdrawn, lexical: revisedDocument.lexical, reason: "unpublished" },
    ]);
    expect((await fetch(permalink)).status).toBe(404);
    await expect
      .poll(
        async () => {
          const hooks = await integration.list();
          return [publish, edit, withdraw, failing].map(
            ({ id }) => hooks.find((hook) => hook.id === id)?.last_triggered_status,
          );
        },
        { timeout: 10_000 },
      )
      .toEqual(["204", "204", "204", "204"]);
    expect((await read()).map(({ path }) => path).sort()).toEqual(
      [
        "/publish",
        "/slow",
        "/slow-body",
        "/update",
        "/unavailable",
        "/gone",
        "/update",
        "/recover",
        "/withdraw",
      ].sort(),
    );
  });
});

test("Default transport keeps a destination that replied with HTTP 410", async () => {
  await withPublication(false, async (staff, origin, destination, read) => {
    const integration = await configure(staff, destination);
    const retired = await integration.add(events.publish, "/gone");
    const first = await createPost(staff, "published");
    const rejected = await pollDelivery(read, "/gone");
    verifyDelivery(rejected, 410);
    expect(rejected.headers["user-agent"]).toBe("Ghost(https://github.com/TryGhost/Ghost)");
    verifyPost(rejected, events.publish, first, {}, `${origin}/${slug}/`);
    const firstRevision = { post: first, lexical: document.lexical, reason: "initial_revision" };
    verifyRevisions(rejected, [firstRevision]);
    await expect
      .poll(async () => (await integration.list()).find(({ id }) => id === retired.id), {
        timeout: 10_000,
      })
      .toMatchObject({
        last_triggered_at: expect.any(String),
        last_triggered_status: null,
        last_triggered_error: responseError,
      });
    await pause(1100);
    const draft = await editPost(staff, first, { status: "draft" });
    await pause(1100);
    const republished = await editPost(staff, draft, { status: "published" });
    const second = await pollDelivery(read, "/gone", 2);
    verifyDelivery(second, 410);
    verifyPost(
      second,
      events.publish,
      republished,
      { status: "draft", updated_at: draft.updated_at },
      `${origin}/${slug}/`,
    );
    verifyRevisions(second, [
      firstRevision,
      { post: draft, lexical: document.lexical, reason: "unpublished" },
      { post: republished, lexical: document.lexical, reason: "published" },
    ]);
    expect((await fetch(`${origin}/${slug}/`)).status).toBe(200);
  });
});

test("A full Admin update followed by deletion reports the last live post", async () => {
  await withPublication(true, async (staff, origin, destination, read) => {
    const disabled = await configure(staff, destination, "Temporary receiver");
    await disabled.add(events.publish, "/publish");
    await disabled.add(events.update, "/removed");
    const active = await configure(staff, destination);
    await active.add(events.update, "/update");
    await active.add(events.withdraw, "/withdraw");
    await active.add("post.deleted", "/delete");
    const post = await createPost(staff, "published");
    verifyDelivery(await pollDelivery(read, "/publish"), 204);
    const removed = await staff.put(`integrations/${disabled.id}/?include=webhooks`, {
      data: { integrations: [{ webhooks: [] }] },
    });
    expect(removed.status(), "Clear the temporary integration's destinations").toBe(200);
    expect(await disabled.list()).toEqual([]);

    await pause(1100);
    const path = `posts/${post.id}/`;
    const {
      posts: [record],
    } = await json<{ posts: Post[] }>(await staff.get(path), 200, "Read full Admin post");
    const canonicalUrl = `${origin}/updated/`;
    const saved = await editPost(staff, record, {
      ...record,
      title: revised,
      canonical_url: canonicalUrl,
    });
    const edited = await pollDelivery(read, "/update");
    verifyDelivery(edited, 204);
    const { current } = JSON.parse(edited.body).post;
    expect(current.canonical_url).toBe(canonicalUrl);
    expect(current.tiers).toHaveLength(2);
    const permalink = `${origin}/${slug}/`;
    verifyPost(
      edited,
      events.update,
      saved,
      { title, updated_at: record.updated_at, canonical_url: null, tiers: current.tiers },
      permalink,
    );
    const deletedKeys = [
      "authors",
      "canonical_url",
      "codeinjection_foot",
      "codeinjection_head",
      "comment_id",
      "created_at",
      "custom_excerpt",
      "custom_template",
      "feature_image",
      "featured",
      "html",
      "id",
      "published_at",
      "reading_time",
      "slug",
      "status",
      "tiers",
      "title",
      "updated_at",
      "uuid",
      "visibility",
    ];
    const previous = Object.fromEntries(deletedKeys.map((key) => [key, current[key]]));
    expect((await fetch(permalink)).status).toBe(200);
    expect((await staff.delete(path)).status()).toBe(204);
    for (const [destination, event] of [
      ["/withdraw", events.withdraw],
      ["/delete", "post.deleted"],
    ]) {
      const delivery = await pollDelivery(read, destination);
      verifyDelivery(delivery, 204);
      expect(JSON.parse(delivery.body)).toEqual({
        event,
        post: { current: {}, previous },
      });
    }
    expect((await fetch(permalink)).status).toBe(404);
    expect((await read()).map(({ path }) => path).sort()).toEqual([
      "/delete",
      "/publish",
      "/update",
      "/withdraw",
    ]);
  });
});
