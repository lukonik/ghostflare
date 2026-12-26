import type { MessageBatch } from "@cloudflare/workers-types";
import { createPostRepository } from "@ghostflare/database";
import { addAdminMember, listNewsletters } from "@ghostflare/database/members";
import { getPostEmail } from "@ghostflare/database/newsletters";
import { afterEach, expect, test, vi } from "vitest";
import { databaseRuntime, migratePosts } from "../../../packages/database/test/d1";
import type { StaffEnv } from "../src/auth";
import {
  deliveryEnabled,
  deliverEmails,
  recoverEmails,
  submitTestEmail,
} from "../src/posts/delivery";
import { afterPublication, publicationEmail } from "../src/posts/newsletter";

const local = {
  ADMIN_ORIGIN: "http://127.0.0.1:3000",
  BULK_MAIL_URL: "http://127.0.0.1:3001/bulk-mail/",
  BETTER_AUTH_SECRET: crypto.randomUUID(),
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("only enable bulk mail for a configured local queue and a loopback test provider", () => {
  const env = { ...local, NEWSLETTER_QUEUE: {} } as StaffEnv;
  expect(deliveryEnabled(env)).toBe(true);
  for (const url of [
    "invalid",
    "https://mail.example.test/bulk-mail/",
    "http://127.0.0.1@example.test/bulk-mail/",
    "http://127.0.0.1:3001/bulk-mail/?redirect=1",
    "http://127.0.0.1:3001/mail/",
  ])
    expect(deliveryEnabled({ ...env, BULK_MAIL_URL: url })).toBe(false);
  expect(deliveryEnabled({ ...env, ADMIN_ORIGIN: "https://publication.example.test" })).toBe(false);
  expect(deliveryEnabled({ ...env, NEWSLETTER_QUEUE: undefined })).toBe(false);
});

test("test sends stay on loopback and never retry a refusal or a missing receipt", async () => {
  const env = { ...local, NEWSLETTER_QUEUE: {} } as StaffEnv;
  const proof = { subject: "Proof", html: "<p>Draft</p>", plaintext: "Draft" };
  const send = (settings: StaffEnv, to = "proof@example.test") =>
    submitTestEmail(settings, to, proof, local.ADMIN_ORIGIN + "/unsubscribe/");
  const submit = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", submit);
  for (const to of [
    "outside@example.org",
    "one@example.test,two@example.test",
    "a\nb@example.test",
  ])
    expect(await send(env, to)).toBe("unavailable");
  expect(await send({ ...env, BULK_MAIL_URL: "https://mail.example.test/bulk-mail/" })).toBe(
    "unavailable",
  );
  expect(await send({ ...env, ADMIN_ORIGIN: "https://publication.example.test" })).toBe(
    "unavailable",
  );
  expect(submit).not.toHaveBeenCalled();
  submit
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.redirect("https://mail.example.test/"))
    .mockResolvedValueOnce(Response.json({}))
    .mockRejectedValueOnce(new Error("Lost receipt"));
  for (const expected of ["failed", "retry", "unknown", "unknown", "unknown"])
    expect(await send(env)).toBe(expected);
  expect(submit).toHaveBeenCalledTimes(5);
  for (const [url, request] of submit.mock.calls) {
    expect(url).toBe(local.BULK_MAIL_URL);
    expect(request?.redirect).toBe("manual");
  }
});

test("recover a committed edition after enqueue failure, even with overlapping ticks", async () => {
  const runtime = databaseRuntime();
  try {
    const DB = await runtime.getD1Database("DB");
    await migratePosts(DB);
    const send = vi.fn().mockRejectedValue(new Error("Queue unavailable"));
    const messages: { body: { emailId: string } }[] = [];
    const sendBatch = vi.fn(async (batch) => messages.push(...batch));
    const env: StaffEnv = {
      ...local,
      DB,
      NEWSLETTER_QUEUE: { send, sendBatch } as unknown as StaffEnv["NEWSLETTER_QUEUE"],
    };
    const [list] = await listNewsletters(DB);
    for (const email of ["local@example.test", "outside@example.org"])
      await addAdminMember(DB, { email, name: null, tiers: [], newsletters: [list.id] }, "owner");
    const posts = createPostRepository(DB);
    const draft = await posts.create({
      id: "test",
      authorId: "owner",
      title: "Day one",
      slug: "day-one",
      lexical: JSON.stringify({ root: { type: "root", children: [] } }),
      html: "",
    });
    for (const query of [
      { newsletter: list.slug, email_segment: "status:free,unknown" },
      { newsletter: list.slug, email_segment: "" },
      { newsletter: "missing", email_segment: "all" },
    ]) {
      const result = await publicationEmail(env, new URLSearchParams(query), draft, "published");
      expect(result).toBeInstanceOf(Response);
    }
    const newsletter = await publicationEmail(
      env,
      new URLSearchParams({ newsletter: list.slug }),
      draft,
      "published",
    );
    if (!newsletter || newsletter instanceof Response) throw new Error("Expected an active list");
    await posts.edit(draft.id, draft.updatedAt, { status: "published", newsletter });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    await afterPublication(env, draft.id, true);
    expect(send).toHaveBeenCalledOnce();
    expect(warning).toHaveBeenCalledOnce();
    const pending = await getPostEmail(DB, draft.id);
    expect(pending).toMatchObject({ status: "pending", email_count: 2 });
    await Promise.all([recoverEmails(env), recoverEmails(env)]);
    expect(messages).toEqual(Array(2).fill({ body: { emailId: pending!.id } }));

    // An analytics outage must not prevent an otherwise valid submission.
    await DB.prepare(`create trigger link_outage before insert on newsletter_links
      begin select raise(abort, 'Links unavailable'); end`).run();
    const submit = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ id: "receipt" }),
    );
    vi.stubGlobal("fetch", submit);
    const run = () =>
      deliverEmails({ messages } as unknown as MessageBatch<{ emailId: string }>, env);
    await Promise.all([run(), run()]);
    // Replaying a settled job must finish without any more provider calls.
    await run();
    await recoverEmails(env);
    expect(sendBatch).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledOnce();
    const [url, request] = submit.mock.calls[0];
    expect(url).toBe(local.BULK_MAIL_URL);
    expect(request.redirect).toBe("manual");
    expect(JSON.parse(String(request.body))).toMatchObject({
      to: "local@example.test",
      subject: "Day one",
      html: expect.stringContaining('href="' + local.ADMIN_ORIGIN + '/day-one/"'),
      plaintext: expect.stringContaining(local.ADMIN_ORIGIN + "/day-one/"),
    });
    expect(String(request.body)).not.toContain("/r/");
    expect(await getPostEmail(DB, draft.id)).toMatchObject({
      status: "failed",
      submitted_count: 1,
      failed_count: 1,
    });
  } finally {
    await runtime.dispose();
  }
});
