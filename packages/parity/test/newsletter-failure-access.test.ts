import { randomUUID } from "node:crypto";
import { chromium, type APIRequestContext, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { inviteAuthor, writerEmail } from "../author-helpers";
import { admin, openPage, worker } from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture, type BulkAttempt, type MailgunEvent } from "../staff-mail";

const secret = randomUUID();
const address = "temporary-ferry@example.test";
const marker = "Temporary delay " + randomUUID();
const mode = import.meta.env.MODE;

async function publication(cleanup: AsyncDisposableStack) {
  if (!worker) {
    const ghost = staffGhostPublication(
      28274,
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

async function subscribe(api: APIRequestContext) {
  const {
    newsletters: [newsletter],
  } = await checked(await api.get(admin + "newsletters/"));
  await checked(
    await api.post(admin + "members/", {
      data: { members: [{ email: address, newsletters: [{ id: newsletter.id }] }] },
    }),
    201,
  );
  return newsletter.slug as string;
}

async function send(api: APIRequestContext, slug: string, title: string) {
  const { lexical } = content("The ferry is on time.");
  const {
    posts: [draft],
  } = await checked(
    await api.post(admin + "posts/", {
      data: { posts: [{ title, lexical }] },
    }),
    201,
  );
  const {
    posts: [post],
  } = await checked(
    await api.put(admin + "posts/" + draft.id + "/", {
      params: { newsletter: slug, email_segment: "all" },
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

async function ingest(target: Publication, api: APIRequestContext, event: MailgunEvent) {
  if (target.pollNewsletterEvents) {
    const response = await fetch(new URL("/bulk-mail/events/", target.mailUrl), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([event]),
    });
    expect(response.status).toBe(204);
    expect(target.pollNewsletterEvents()).toEqual({
      deliveredAndFailed: 1,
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
  const full = await api.post(webhook, {
    headers,
    data: { ...data, id: event.id, "delivery-status": event["delivery-status"] },
  });
  expect(full.status(), "Provider detail rejected by the local adapter").toBe(400);
  expect((await api.post(webhook, { headers, data })).status(), "Ingest " + event.event).toBe(204);
}

test("Recipient failure access and isolation across two editions", async () => {
  await using cleanup = new AsyncDisposableStack();
  const target = await publication(cleanup);
  const { origin, mailUrl, db } = target;
  const browser = await chromium.launch({ channel: "chrome" });
  cleanup.defer(() => browser.close());
  const owner = await openPage(browser, origin);
  const staff = await openPage(browser, origin);
  const guest = await openPage(browser, origin);
  const api = owner.request;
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
  const writer = await inviteAuthor(owner, staff, mailUrl, origin);
  const slug = await subscribe(api);
  const initial = { status: "submitted", sent: 1, failed: 0, delivered: 0 };
  const editions: { id: string; path: string }[] = [];
  for (const title of ["The morning crossing", "The evening crossing"]) {
    const id = await send(api, slug, title);
    const path = admin + "emails/" + id + "/";
    await expect.poll(() => counts(api, path), { timeout: 15000 }).toEqual(initial);
    editions.push({ id, path });
  }
  expect(editions[0].id !== editions[1].id).toBe(true);
  const mailbox = await fetch(new URL("/bulk-mail/attempts/", mailUrl));
  expect(mailbox.status).toBe(200);
  const { attempts }: { attempts: BulkAttempt[] } = await mailbox.json();
  expect(attempts.length).toBe(2);
  for (const [i, attempt] of attempts.entries()) {
    expect(attempt.to === address && attempt.outcome === "accepted" && !!attempt.messageId).toBe(
      true,
    );
    if (!db) expect(attempt.emailId === editions[i].id).toBe(true);
    else {
      const row = await db
        .prepare(
          "SELECT id FROM newsletter_recipients WHERE email_id = ? AND address = ? AND status = 'submitted'",
        )
        .bind(editions[i].id, address)
        .first();
      expect(row?.id === attempt.messageId).toBe(true);
    }
  }
  expect(attempts[0].messageId !== attempts[1].messageId).toBe(true);
  const emailId = editions[0].id;
  const [attempt] = attempts;
  assert(attempt.messageId, "Expected a captured message ID");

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

  await ingest(target, api, failure);
  for (const { path } of editions) expect(await counts(api, path)).toEqual(initial);

  async function inspect(actor: string, viewer: APIRequestContext, identity?: string) {
    const profile = await viewer.get(admin + "users/me/?include=roles", { maxRedirects: 0 });
    if (identity) {
      const { users } = await checked(profile);
      expect(users.length === 1 && users[0].email === identity).toBe(true);
      expect(users[0].roles.map((role: { name: string }) => role.name)).toEqual([actor]);
    } else expect(profile.status()).toBe(403);
    for (const [index, { path }] of editions.entries()) {
      const label = actor + " edition " + (index + 1);
      const response = await viewer.get(path + "recipient-failures/?include=email_recipient", {
        maxRedirects: 0,
      });
      const headers = response.headers();
      const body = await response.text();
      const parsed = body ? JSON.parse(body) : {};
      // The Worker has no detail route. Its empty staff response provides
      // no evidence about which staff roles would have permission.
      if (response.status() === 403) {
        expect(Object.keys(parsed), label + " denial only").toEqual(["errors"]);
        expect(parsed.errors?.length, label + " one refusal").toBe(1);
      }
      const records = parsed.failures;
      const allText = body + JSON.stringify(headers);
      const observed = {
        status: response.status(),
        type: headers["content-type"],
        cache: headers["cache-control"],
        denial: parsed.errors?.map((error: { type: string }) => error.type),
        disclosed: [
          address,
          marker,
          failure.id,
          "member_email",
          "event_id",
          "email_recipient",
          "failed_at",
        ].some((value) => allText.includes(value)),
        failures: records?.map(
          (record: {
            event_id: string;
            message: string;
            code: number;
            severity: string;
            failed_at: string;
            email_recipient?: { member_email: string };
          }) => ({
            event: record.event_id === failure.id,
            diagnostic:
              record.message === marker && record.code === 450 && record.severity === "temporary",
            recipient: record.email_recipient?.member_email === address,
            time: Date.parse(record.failed_at) === timestamp * 1000,
          }),
        ),
      };
      const guestRead = actor === "Guest";
      const missing = worker && !guestRead;
      const allowed = actor === "Owner" || actor === "Editor";
      const member = allowed && index === 0;
      const expected = {
        status: allowed ? 200 : 403,
        type: "application/json; charset=utf-8",
        cache:
          "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0",
        denial: allowed ? undefined : ["NoPermissionError"],
        disclosed: member,
        failures: allowed
          ? member
            ? [{ event: true, diagnostic: true, recipient: true, time: true }]
            : []
          : undefined,
      };
      if (missing) expect(body.length, label + " empty omission").toBe(0);
      const omission = {
        status: 404,
        type: undefined,
        cache: undefined,
        denial: undefined,
        disclosed: false,
        failures: undefined,
      };
      const copy = { ...observed };
      if (mode === "changed" && actor === "Editor" && index === 1)
        copy.failures = [{ event: true, diagnostic: true, recipient: true, time: true }];
      if (mode === "changed-guest" && guestRead && index === 0) copy.status = 200;
      expect.soft(copy, label).toEqual(missing && mode !== "strict" ? omission : expected);
    }
  }
  await inspect("Owner", api, fixture.email);
  await inspect("Author", staff.request, writerEmail);
  const { roles }: { roles: { name: string; id: string }[] } = await checked(
    await api.get(admin + "roles/"),
  );
  const editor = roles.find(({ name }) => name === "Editor");
  assert(editor);
  await checked(
    await api.put(admin + "users/" + writer.id + "/", {
      data: { users: [{ roles: [{ id: editor.id }] }] },
    }),
  );
  await inspect("Editor", staff.request, writerEmail);
  await inspect("Guest", guest.request);
  await inspect("Owner", api, fixture.email);
});
