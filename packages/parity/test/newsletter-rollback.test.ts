import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture, type BulkAttempt } from "../staff-mail";

async function publication(cleanup: AsyncDisposableStack) {
  if (!worker) {
    const ghost = staffGhostPublication(2620, false, false, false, undefined, false, true);
    cleanup.defer(ghost.stop);
    ghost.start();
    return ghost;
  }
  const { workerPublication } = await import("../worker-target");
  const mail = await startMailCapture({ acceptBulk: true });
  cleanup.defer(mail.stop);
  const target = await workerPublication({
    STAFF_MAIL_URL: mail.url,
    BULK_MAIL_URL: new URL("/bulk-mail/", mail.url).href,
  });
  cleanup.defer(target.stop);
  return {
    origin: target.origin,
    mailUrl: mail.url,
    fixtureSql: (sql: string) => target.db.prepare(sql).run(),
  };
}

type Edition = AdminPost & { email: { id: string; status: string; email_count: number } | null };
type Editions = { posts: Edition[] };

test("A failed email insert rolls back publication and the same edit sends once on retry", async () => {
  await using cleanup = new AsyncDisposableStack();
  const { origin, mailUrl, fixtureSql } = await publication(cleanup);
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  cleanup.defer(() => staff.dispose());
  const password = randomUUID();
  const { name, email, site, title, slug, body } = fixture;
  await checkedAdminJson("Owner setup", 201, () =>
    staff.post(admin + "authentication/setup/", {
      data: { setup: [{ name, email, password, blogTitle: site }] },
    }),
  );
  const { posts } = await adminIntegration({ request: staff }, origin, password, "Dispatch");
  const {
    newsletters: [newsletter],
  } = await checkedAdminJson<{
    newsletters: { id: string; slug: string }[];
  }>("Read the default newsletter", 200, () => staff.get(admin + "newsletters/"));
  const recipient = "dispatch@example.test";
  await checkedAdminJson("Subscribe one reader", 201, () =>
    staff.post(admin + "members/", {
      data: { members: [{ email: recipient, newsletters: [{ id: newsletter.id }] }] },
    }),
  );
  async function attempts() {
    const response = await fetch(new URL("/bulk-mail/attempts/", mailUrl));
    expect(response.status).toBe(200);
    const result: { attempts: BulkAttempt[] } = await response.json();
    return result.attempts;
  }

  const original = content(body);
  const revised = "The afternoon ferry leaves at three.";
  const replacement = content(revised);
  const {
    posts: [draft],
  } = await checkedAdminJson<Editions>("Save newsletter draft", 201, () =>
    staff.post(admin + "posts/", {
      data: { posts: [{ title, slug, lexical: original.lexical }] },
    }),
  );
  expect(draft).toMatchObject({ title, slug, status: "draft", email: null });
  const { id, updated_at } = draft;
  const path = admin + "posts/" + id + "/";
  const article = () => fetch(origin + "/" + slug + "/", { redirect: "manual" });
  const publish = () =>
    staff.put(path, {
      params: { newsletter: newsletter.slug },
      data: { posts: [{ status: "published", updated_at, lexical: replacement.lexical }] },
    });

  // Fail only after the guarded update, inside the transaction creating the email.
  // Cross a Ghost revision boundary to make a partial update observable.
  await delay(1100);
  await fixtureSql(`CREATE TRIGGER fail_email BEFORE INSERT ON ${worker ? "post_emails" : "emails"}
    WHEN EXISTS (SELECT 1 FROM posts WHERE id = NEW.post_id AND status = 'published')
    BEGIN SELECT RAISE(ABORT, 'Email insert failed'); END`);
  expect((await publish()).status(), "Fail the email insert").toBe(500);
  await fixtureSql("DROP TRIGGER fail_email");
  const after = await adminClientCall("Integration reopens rolled-back draft", () =>
    posts.read({ id }, { formats: "lexical,html" }),
  );
  expect(after).toMatchObject({ id, updated_at, status: "draft", published_at: null, ...original });
  const observed = import.meta.env.MODE === "changed" ? { status: "pending" } : after.email;
  expect(observed, "A failed publication leaves no email").toBeNull();
  expect((await article()).status).toBe(404);
  expect((await attempts()).length).toBe(0);

  const {
    posts: [published],
  } = await checkedAdminJson<Editions>("Retry publication", 200, publish);
  expect(published).toMatchObject({ id, status: "published", lexical: replacement.lexical });
  expect(Date.parse(published.updated_at)).toBeGreaterThan(Date.parse(updated_at));
  assert(published.email?.id, "The successful edit returns an email ID");
  const read = async () =>
    (await checkedAdminJson<Editions>("Read edition", 200, () => staff.get(path))).posts[0];
  await expect
    .poll(async () => (await read()).email?.status, { timeout: 15_000 })
    .toBe("submitted");
  expect(await read()).toMatchObject({
    id,
    status: "published",
    updated_at: published.updated_at,
    lexical: replacement.lexical,
    email: { id: published.email.id, status: "submitted", email_count: 1 },
  });
  const live = await article();
  expect(live.status).toBe(200);
  expect(await live.text()).toContain(replacement.html);
  const log = await attempts();
  expect(log.map(({ to, outcome, subject }) => [to, outcome, subject])).toEqual([
    [recipient, "accepted", title],
  ]);
  for (const part of [log[0].html, log[0].plaintext]) {
    expect(part.includes(revised)).toBe(true);
    expect(part.includes(body)).toBe(false);
  }
});
