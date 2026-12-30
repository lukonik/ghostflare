import { randomUUID } from "node:crypto";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture, type BulkAttempt, type MailgunEvent } from "../staff-mail";

const secret = randomUUID();
const address = "temporary-ferry@example.test";
const marker = "Temporary delay " + randomUUID();
const mode = import.meta.env.MODE;

async function publication(cleanup: AsyncDisposableStack) {
  if (!worker) {
    const ghost = staffGhostPublication(
      28547,
      false,
      false,
      false,
      undefined,
      false,
      true,
      false,
      true,
    );
    cleanup.defer(ghost.stop);
    ghost.start();
    return { ...ghost, db: undefined };
  }
  const { workerPublication } = await import("../worker-target");
  const mail = await startMailCapture({ acceptBulk: true });
  cleanup.defer(mail.stop);
  const target = await workerPublication({
    STAFF_MAIL_URL: mail.url,
    DEFAULT_EMAIL_ADDRESS: "test@example.com",
    BULK_MAIL_URL: new URL("/bulk-mail/", mail.url).href,
    NEWSLETTER_EVENT_SECRET: secret,
  });
  cleanup.defer(target.stop);
  return {
    origin: target.origin,
    mailUrl: mail.url,
    db: target.db,
    pollNewsletterEvents: undefined,
  };
}

type Publication = Awaited<ReturnType<typeof publication>>;

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function send(api: APIRequestContext) {
  const {
    newsletters: [newsletter],
  } = await checked(await api.get(admin + "newsletters/"));
  await checked(
    await api.post(admin + "members/", {
      data: { members: [{ email: address, newsletters: [{ id: newsletter.id }] }] },
    }),
    201,
  );
  const { lexical } = content("The ferry is on time.");
  const {
    posts: [draft],
  } = await checked(
    await api.post(admin + "posts/", {
      data: { posts: [{ title: "The afternoon crossing", lexical }] },
    }),
    201,
  );
  const {
    posts: [post],
  } = await checked(
    await api.put(admin + "posts/" + draft.id + "/", {
      params: { newsletter: newsletter.slug, email_segment: "all" },
      data: { posts: [{ status: "published", updated_at: draft.updated_at }] },
    }),
  );
  assert(post.email?.id, "Expected a newsletter for the published post");
  return post.email.id as string;
}

async function counts(api: APIRequestContext, path: string) {
  const {
    emails: [email],
  } = await checked(await api.get(path));
  return {
    status: email.status,
    sent: email.email_count,
    failed: email.failed_count,
    delivered: email.delivered_count,
  };
}

async function ingest(
  target: Publication,
  api: APIRequestContext,
  event: MailgunEvent,
  replay: boolean,
) {
  if (target.pollNewsletterEvents) {
    const response = await fetch(new URL("/bulk-mail/events/", target.mailUrl), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([event]),
    });
    expect(response.status).toBe(204);
    // Ghost's latest-events cursor advances past the consumed second.
    expect(target.pollNewsletterEvents()).toEqual({
      deliveredAndFailed: replay ? 0 : 1,
      opened: 0,
    });
    return;
  }

  const data = {
    messageId: event.message.headers["message-id"],
    event: event.event,
    severity: event.severity,
    timestamp: new Date(event.timestamp * 1000).toISOString(),
  };
  const webhook = "/members/webhooks/newsletter/";
  const headers = { Authorization: "Bearer " + secret };
  // Send the original diagnostic first, then the subset supported by the
  // controlled Worker adapter. A 204 alone cannot prove detail was stored.
  if (event.event === "failed") {
    const full = await api.post(webhook, {
      headers,
      data: { ...data, id: event.id, "delivery-status": event["delivery-status"] },
    });
    expect(full.status(), "Provider detail rejected by the local adapter").toBe(400);
  }
  expect((await api.post(webhook, { headers, data })).status(), "Ingest " + event.event).toBe(204);
}

async function recipientState(db: NonNullable<Publication["db"]>, emailId: string) {
  const rows = await db
    .prepare(
      "SELECT status, failed_at, delivered_at FROM newsletter_recipients WHERE email_id = ? AND address = ?",
    )
    .bind(emailId, address)
    .all();
  expect(rows.results).toHaveLength(1);
  const [row] = rows.results;
  const tables = await db
    .prepare(
      `SELECT name FROM sqlite_schema WHERE type = 'table'
       AND (name LIKE '%fail%' OR name LIKE '%bounce%' OR
         (name LIKE '%recipient%' AND (sql LIKE '%severity%' OR sql LIKE '%event_id%' OR
          sql LIKE '%message%' OR sql LIKE '%code%' OR sql LIKE '%error%')))`,
    )
    .all();
  return {
    submitted: row.status === "submitted",
    failed: row.failed_at !== null,
    delivered: row.delivered_at !== null,
    failureTables: tables.results.map(({ name }) => name),
  };
}

test("Staff can still inspect a temporary failure after replay and delivery", async () => {
  await using cleanup = new AsyncDisposableStack();
  const target = await publication(cleanup);
  const { origin, mailUrl, db } = target;
  const api = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  cleanup.defer(() => api.dispose());
  const password = randomUUID();
  await checked(
    await api.post(admin + "authentication/setup/", {
      data: {
        setup: [{ name: fixture.name, email: fixture.email, password, blogTitle: fixture.site }],
      },
    }),
    201,
  );
  expect(
    (await api.post(admin + "session/", { data: { username: fixture.email, password } })).status(),
  ).toBe(201);
  const emailId = await send(api);
  const path = admin + "emails/" + emailId + "/";
  const details = path + "recipient-failures/?include=email_recipient";
  const initial = { status: "submitted", sent: 1, failed: 0, delivered: 0 };
  await expect.poll(() => counts(api, path), { timeout: 15_000 }).toEqual(initial);
  const mailbox = await fetch(new URL("/bulk-mail/attempts/", mailUrl));
  expect(mailbox.status).toBe(200);
  const { attempts }: { attempts: BulkAttempt[] } = await mailbox.json();
  expect(attempts.map(({ to, outcome }) => [to, outcome])).toEqual([[address, "accepted"]]);
  const [attempt] = attempts;
  assert(attempt.messageId, "Expected a captured message ID");
  if (!db) expect(attempt.emailId === emailId).toBe(true);

  const timestamp = Math.floor(Date.now() / 1000) - 180;
  const failure: MailgunEvent = {
    id: randomUUID(),
    event: "failed",
    timestamp,
    recipient: address,
    severity: "temporary",
    "delivery-status": { code: 450, message: marker },
    "user-variables": { "email-id": emailId },
    message: { headers: { "message-id": attempt.messageId } },
  };
  const delivery: MailgunEvent = {
    id: randomUUID(),
    event: "delivered",
    timestamp: timestamp + 5,
    recipient: address,
    "user-variables": failure["user-variables"],
    message: failure.message,
  };
  for (const [stage, event] of [
    ["failure", failure],
    ["replay", failure],
    ["delivery", delivery],
  ] as const) {
    await ingest(target, api, event, stage === "replay");
    const delivered = stage === "delivery" ? 1 : 0;
    const observed = await counts(api, path);
    const copy =
      mode === "changed-delivery" && delivered ? { ...observed, delivered: 0 } : observed;
    expect.soft(copy, stage + " staff delivery counts").toEqual({ ...initial, delivered });

    const response = await api.get(details);
    if (db) {
      // Read the same D1 row and schema. An unavailable Admin route by itself
      // cannot establish whether the recipient still has a diagnostic.
      const state = await recipientState(db, emailId);
      expect(state).toEqual({
        submitted: true,
        failed: false,
        delivered: !!delivered,
        failureTables: [],
      });
    }
    // G08d: the authenticated Worker has no recipient-failures route.
    // Keep the strict Ghost comparison running through all three snapshots.
    const expectedStatus = db && mode !== "strict" ? 404 : 200;
    expect.soft(response.status(), stage + " staff failure endpoint").toBe(expectedStatus);
    if (response.status() !== 200) {
      const omission = { status: response.status() };
      expect(
        mode === "changed" && stage === "replay" ? { status: 200 } : omission,
        stage + " measured failure omission",
      ).toEqual({ status: 404 });
      continue;
    }
    const { failures } = await response.json();
    expect(failures).toHaveLength(1);
    const [record] = failures;
    const detail = {
      code: record.code,
      severity: record.severity,
      markerMatches: record.message === marker,
      eventMatches: record.event_id === failure.id,
      failedAt: Date.parse(record.failed_at),
      recipientMatches: record.email_recipient?.member_email === address,
      recipientFailed: record.email_recipient?.failed_at !== null,
      deliveredAt:
        record.email_recipient?.delivered_at && Date.parse(record.email_recipient.delivered_at),
    };
    const measured = mode === "changed" && stage === "replay" ? { ...detail, code: 451 } : detail;
    expect(measured, stage + " retained temporary failure").toEqual({
      code: 450,
      severity: "temporary",
      markerMatches: true,
      eventMatches: true,
      failedAt: timestamp * 1000,
      recipientMatches: true,
      recipientFailed: false,
      deliveredAt: delivered ? delivery.timestamp * 1000 : null,
    });
  }
});
