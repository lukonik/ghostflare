import { isDeepStrictEqual } from "node:util";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { startMailCapture, type BulkAttempt, type BulkRequestCounts } from "../staff-mail";

interface Edition {
  postId: string;
  emailId: string;
  subject: string;
  outcome: BulkAttempt["outcome"];
}

async function checkReceiver(receiver: URL, stage: string, editions: Edition[], to?: string) {
  const read = async (url: URL) => {
    const response = await fetch(url, { redirect: "error" });
    expect(response.status).toBe(200);
    return response;
  };
  const requests = await read(receiver);
  const counts: BulkRequestCounts = await (await read(new URL("request-counts/", receiver))).json();
  const {
    attempts,
    waiting,
    acceptances,
  }: {
    attempts: BulkAttempt[];
    waiting: string[];
    acceptances: { to: string; subject: string; receipt: boolean }[];
  } = await (await read(new URL("attempts/", receiver))).json();

  // The stand-alone probe has one refused event lookup and no edition.
  const total = editions.length;
  const expected = {
    worker: { POST: worker ? total : 0, GET: 0, other: 0 },
    mailgun: { POST: worker ? 0 : total, GET: 0, other: 0 },
    events: { POST: 0, GET: total ? 0 : 1, other: 0 },
    other: { POST: 0, GET: 0, other: 0 },
    parsed: total,
  };
  const copy = structuredClone(counts);
  let attemptCount = attempts.length;
  if (stage === "after restart") {
    if (import.meta.env.MODE === "changed-attempts") attemptCount++;
    if (import.meta.env.MODE === "changed-messages") copy[worker ? "worker" : "mailgun"].POST++;
    if (import.meta.env.MODE === "changed-other") copy.events.GET++;
  }
  for (const category of ["worker", "mailgun", "events", "other"] as const) {
    expect
      .soft(copy[category], stage + " " + category + " request counts")
      .toEqual(expected[category]);
  }
  expect.soft(counts.parsed, stage + " parsed envelopes").toBe(total);
  expect.soft(attemptCount, stage + " provider attempt count").toBe(total);
  expect.soft(acceptances.length, stage + " accepted messages").toBe(total);
  expect.soft(waiting.length, stage + " pending submissions").toBe(0);
  const history = attempts.map(({ to, subject, outcome }) => ({ to, subject, outcome }));
  const exactAttempts = isDeepStrictEqual(
    history,
    editions.map(({ subject, outcome }) => ({ to, subject, outcome })),
  );
  const exactAcceptances = isDeepStrictEqual(
    acceptances,
    editions.map(({ subject, outcome }) => ({ to, subject, receipt: outcome === "accepted" })),
  );
  expect.soft(exactAttempts, stage + " attempt identities and outcomes").toBe(true);
  expect.soft(exactAcceptances, stage + " acceptance identities and receipts").toBe(true);
  // Keep the original raw assertion after all diagnostics. Stop before the
  // next publication, restart or tick if the real receiver differs in any way.
  if (total === 2) expect(await requests.json()).toBe(2);
  else expect(await requests.json()).toBe(1);
  expect(
    isDeepStrictEqual(counts, expected) && exactAttempts && exactAcceptances && !waiting.length,
    stage + " safe receiver state",
  ).toBe(true);
}

test("A refused provider lookup counts separately from a message submission", async () => {
  const mailbox = await startMailCapture({ acceptBulk: true });
  try {
    const receiver = new URL("/bulk-mail/", mailbox.url);
    const probe = await fetch(new URL("/v3/parity.example.test/events", receiver), {
      redirect: "error",
    });
    expect(probe.status).toBe(405);
    await checkReceiver(receiver, "separate lookup", []);
  } finally {
    await mailbox.stop();
  }
});

test("Newsletter acceptance without a receipt survives restart", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, restart, tick, editionIds }) => {
      assert(restart && tick && editionIds);
      const readEditions = editionIds;
      const api = page.request;
      expect(
        (
          await api.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);
      const newsletters = await api.get(admin + "newsletters/");
      expect(newsletters.status()).toBe(200);
      const [list] = (await newsletters.json()).newsletters;
      const to = "edition@example.test";
      const member = await api.post(admin + "members/", {
        data: { members: [{ email: to, newsletters: [{ id: list.id }] }] },
      });
      expect(member.status()).toBe(201);
      assert(/^http:\/\/127\.0\.0\.1:\d+\/mail\/$/.test(mailUrl));
      const receiver = new URL("/bulk-mail/", mailUrl);
      const editions: Edition[] = [];

      async function draft(title: string) {
        const response = await api.post(admin + "posts/", {
          data: { posts: [{ title, ...content("Evening service from pier four.") }] },
        });
        expect(response.status()).toBe(201);
        return (await response.json()).posts[0];
      }

      async function sending(id: string) {
        const response = await api.get(admin + "emails/" + id + "/status/");
        expect(response.status()).toBe(200);
        const { email_statuses } = await response.json();
        expect(email_statuses).toHaveLength(1);
        expect(email_statuses[0].id).toBe(id);
        return email_statuses[0].sending;
      }

      for (const outcome of ["accepted", "accepted-null-id"] as const) {
        const control = await fetch(new URL("control/", receiver), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to, outcome }),
        });
        expect(control.status).toBe(204);
        const subject = outcome === "accepted" ? "Morning departures" : "Evening departures";
        const post = await draft(subject);
        const response = await api.put(admin + "posts/" + post.id + "/", {
          params: { newsletter: list.slug },
          data: { posts: [{ status: "published", updated_at: post.updated_at }] },
        });
        expect(response.status()).toBe(200);
        const emailId = (await response.json()).posts[0].email.id;
        await expect
          .poll(() => sending(emailId), { timeout: 35000 })
          .toMatchObject({ status: expect.stringMatching(/^(submitted|failed)$/) });
        editions.push({ postId: post.id, emailId, subject, outcome });
        if (outcome === "accepted") await checkReceiver(receiver, "ordinary receipt", editions, to);
      }
      expect(new Set(editions.map(({ emailId }) => emailId)).size).toBe(2);

      async function check(stage: string) {
        for (const { postId, emailId, subject, outcome } of editions) {
          expect(await readEditions(postId)).toEqual([emailId]);
          const observed = structuredClone(await sending(emailId));
          if (
            import.meta.env.MODE === "changed-status" &&
            stage === "after restart" &&
            outcome === "accepted-null-id"
          ) {
            observed.status = "pending";
          }
          // The local Worker keeps an uncertain submission ineligible for retry.
          // Strict mode always applies Ghost's submitted result to both sites.
          const unknown =
            worker && import.meta.env.MODE !== "strict" && outcome === "accepted-null-id";
          const expected = unknown
            ? {
                status: "failed",
                failed_during: "submitting",
                retryable: false,
                progress: { completed: 0, total: 1, estimated_seconds_remaining: null },
              }
            : {
                status: "submitted",
                progress: { completed: 1, total: 1, estimated_seconds_remaining: 0 },
              };
          expect
            .soft(observed, stage + " " + outcome + " sending status and retry eligibility")
            .toEqual(expected);
          const post = await api.get(admin + "posts/" + postId + "/");
          expect(post.status()).toBe(200);
          expect
            .soft((await post.json()).posts[0], stage + " " + outcome + " persisted edition")
            .toMatchObject({
              status: "published",
              email: { id: emailId, status: expected.status, subject, email_count: 1 },
            });
        }
        await checkReceiver(receiver, stage, editions, to);
      }

      // Ghost's boot check requires one live job. Keep a separate publication
      // beyond every tick so neither accepted edition needs to be rescheduled.
      const sentinel = await draft("Tomorrow's timetable");
      const minute = 60000;
      const now = Math.ceil(Date.now() / minute) * minute;
      const deadline = now + 20 * minute;
      const scheduled = await api.put(admin + "posts/" + sentinel.id + "/", {
        params: { newsletter: list.slug },
        data: {
          posts: [
            {
              status: "scheduled",
              published_at: new Date(deadline).toISOString(),
              updated_at: sentinel.updated_at,
            },
          ],
        },
      });
      expect(scheduled.status()).toBe(200);
      expect((await scheduled.json()).posts[0]).toMatchObject({ status: "scheduled", email: null });
      await check("before restart");
      await restart(sentinel.id, deadline);
      await check("after restart");
      for (const offset of [1, 6]) {
        const time = now + offset * minute;
        const result = await tick(time, time, 1);
        if (result) expect(result).toEqual([]);
        const current = await api.get(admin + "posts/" + sentinel.id + "/");
        expect(current.status()).toBe(200);
        expect((await current.json()).posts[0]).toMatchObject({ status: "scheduled", email: null });
        expect(await readEditions(sentinel.id)).toEqual([]);
        await check("after tick " + offset);
      }
    },
    { port: 28640, acceptBulk: true, controlClock: true, restartable: true },
  );
});
