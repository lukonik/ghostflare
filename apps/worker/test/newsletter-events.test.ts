import { expect, test } from "vitest";
import { createPostRepository } from "@ghostflare/database";
import { addAdminMember, listNewsletters } from "@ghostflare/database/members";
import {
  claimDelivery,
  finishDelivery,
  getEmail,
  getPostEmail,
  registerNewsletterLinks,
} from "@ghostflare/database/newsletters";
import { databaseRuntime, migratePosts } from "../../../packages/database/test/d1";
import { content } from "../../../packages/database/test/content";
import type { StaffEnv } from "../src/auth/staff";
import { newsletterEvent, newsletterRedirect } from "../src/analytics/newsletters";

const origin = "http://127.0.0.1:3000";
const secret = crypto.randomUUID();
const provider = {
  ADMIN_ORIGIN: origin,
  BETTER_AUTH_SECRET: crypto.randomUUID(),
  NEWSLETTER_QUEUE: {},
  BULK_MAIL_URL: "http://127.0.0.1:3001/bulk-mail/",
  NEWSLETTER_EVENT_SECRET: secret,
} as StaffEnv;

function callback(data: object, env = provider, token = secret) {
  return newsletterEvent(
    new Request(origin + "/members/webhooks/newsletter/", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
    env,
  );
}

test("authenticate local provider events and reject malformed, oversized or ambiguous input", async () => {
  const open = { messageId: "a".repeat(24), timestamp: new Date().toISOString(), event: "opened" };
  for (const settings of [
    { NEWSLETTER_EVENT_SECRET: undefined },
    { NEWSLETTER_EVENT_SECRET: "short" },
    { BULK_MAIL_URL: "https://bulk.example.test/bulk-mail/" },
  ])
    expect((await callback(open, { ...provider, ...settings })).status).toBe(404);
  expect((await callback(open, provider, crypto.randomUUID())).status).toBe(403);
  expect((await callback({ ...open, extra: "x".repeat(4096) })).status).toBe(413);
  for (const fields of [
    { messageId: "unknown" },
    { timestamp: "yesterday" },
    { event: "clicked" },
    { event: "failed" },
    { severity: "permanent" },
    { email: "reader@example.test" },
  ])
    expect((await callback({ ...open, ...fields })).status).toBe(400);
});

test("retry callbacks racing acceptance and never forward a tracking identity to a destination", async () => {
  const runtime = databaseRuntime();
  try {
    const DB = await runtime.getD1Database("DB");
    const env = { ...provider, DB };
    await migratePosts(DB);
    const [list] = await listNewsletters(DB);
    await addAdminMember(
      DB,
      { email: "reader@example.test", name: null, tiers: [], newsletters: [list.id] },
      "owner",
    );
    const posts = createPostRepository(DB);
    const draft = await posts.create({
      id: "letter",
      slug: "letter",
      title: "Letter",
      authorId: "owner",
      ...content("Letter"),
    });
    await posts.edit(draft.id, draft.updatedAt, {
      status: "published",
      newsletter: { id: list.id, filter: "all", audience: { newsletterSlug: list.slug } },
    });
    const email = (await getPostEmail(DB, draft.id))!;
    const job = (await claimDelivery(DB, email.id))!;
    const url = "https://guide.example.test/day?tour=1#port";
    const links = await registerNewsletterLinks(DB, job, [url]);
    const id = links.get(0)!;
    const open = { messageId: job.id, timestamp: new Date().toISOString(), event: "opened" };
    const early = await callback(open, env);
    expect(early.status).toBe(503);
    expect(early.headers.get("Retry-After")).toBe("5");
    await finishDelivery(DB, job, "submitted");
    expect((await callback({ ...open, messageId: "0".repeat(24) }, env)).status).toBe(204);
    expect((await getEmail(DB, email.id))?.opened_count).toBe(0);
    for (let i = 0; i < 2; i++) expect((await callback(open, env)).status).toBe(204);
    const visit = (query: string, method = "GET") =>
      newsletterRedirect(new Request(origin + "/r/" + id + query, { method }), env, id);
    const query = "?m=" + job.member.uuid + "&to=https://untrusted.example.test";
    expect((await visit(query, "POST")).status).toBe(405);
    for (const response of [
      await visit(query, "HEAD"),
      await visit(""),
      await visit("?m=" + crypto.randomUUID()),
    ]) {
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(url);
    }
    expect((await getEmail(DB, email.id))?.clicked_count).toBe(0);
    const clicked = await visit(query);
    expect(clicked.headers.get("Location")).toBe(url);
    expect(clicked.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(clicked.headers.get("Cache-Control")).toContain("no-store");
    expect(await getEmail(DB, email.id)).toMatchObject({ opened_count: 1, clicked_count: 1 });
  } finally {
    await runtime.dispose();
  }
});
