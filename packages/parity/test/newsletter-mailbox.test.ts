import { isDeepStrictEqual } from "node:util";
import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import type { BulkAttempt } from "../staff-mail";

async function json(response: APIResponse, status = 200) {
  expect(response.status()).toBe(status);
  return response.json();
}

async function observe(receiver: URL) {
  const raw = await fetch(receiver, { redirect: "error" });
  expect(raw.status).toBe(200);
  const capture = await fetch(new URL("attempts/", receiver), { redirect: "error" });
  expect(capture.status).toBe(200);
  const {
    attempts,
    acceptances,
    waiting,
    emptyEnvelopes,
  }: {
    attempts: BulkAttempt[];
    acceptances: { to: string; receipt: boolean }[];
    waiting: string[];
    emptyEnvelopes: number;
  } = await capture.json();
  expect(waiting.length).toBe(0);
  return { requests: (await raw.json()) as number, attempts, acceptances, emptyEnvelopes };
}

async function checkResponse(response: APIResponse, label: string, expectLocalValidation: boolean) {
  if (response.status() === 204) {
    expect((await response.body()).length, label + " empty response").toBe(0);
  } else {
    // Only the provider path includes private error details. Compare their
    // presence without printing the payload, message or input on a mismatch.
    const result = await response.json();
    const error = result.errors?.[0];
    const refusal = expectLocalValidation
      ? {
          type: "ValidationError",
          message: "Test delivery requires a local provider and an @example.test address.",
          context: null,
          help: null,
          code: null,
        }
      : {
          type: "EmailError",
          message: "Unprocessable Entity: Invalid synthetic mail request",
          context: "Mailgun Error 422: Invalid synthetic mail request",
          help: "https://docs.ghost.org/newsletters/#bulk-email-configuration",
          code: "BULK_EMAIL_SEND_FAILED",
        };
    expect.soft(result.errors?.length, label + " error count").toBe(1);
    expect
      .soft(
        error?.type === refusal.type &&
          error?.message === refusal.message &&
          error?.context === refusal.context &&
          error?.code === refusal.code &&
          error?.help === refusal.help &&
          error?.property === null &&
          (expectLocalValidation ? error?.details === null : Boolean(error?.details)) &&
          error?.ghostErrorCode === null &&
          /^[0-9a-f-]{36}$/.test(error?.id),
        label + " typed refusal",
      )
      .toBe(true);
  }
}

const proof = "proof@example.test";
const dots = "proof..reader@example.test";
const subscriber = "passenger@example.test";

function redact(to: string) {
  return to === proof ? "control" : to === dots ? "consecutive dots" : "unexpected";
}

const mode = import.meta.env.MODE;

test("Owner sends individual newsletter proofs to different mailbox forms", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, editionIds, owner }) => {
      assert(editionIds);
      const editions = editionIds;
      assert(/^http:\/\/127\.0\.0\.1:\d+\/mail\/$/.test(mailUrl));
      const receiver = new URL("/bulk-mail/", mailUrl);
      const api = page.request;
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const [profile] = (await json(await api.get(admin + "users/me/?include=roles"))).users;
      expect(profile.id === owner.id && profile.roles[0].name === "Owner").toBe(true);
      const [newsletter] = (await json(await api.get(admin + "newsletters/"))).newsletters;
      const [member] = (
        await json(
          await api.post(admin + "members/", {
            data: { members: [{ email: subscriber, newsletters: [{ id: newsletter.id }] }] },
          }),
          201,
        )
      ).members;
      const lexical = content("Sunday crossings.").lexical;
      const [draft] = (
        await json(
          await api.post(admin + "posts/", {
            data: { posts: [{ title: "Harbor report", lexical }] },
          }),
          201,
        )
      ).posts;
      const postPath = admin + "posts/" + draft.id + "/?include=email,newsletter&formats=lexical";
      const path = admin + "email_previews/posts/" + draft.id + "/";
      async function checkState() {
        const [saved] = (await json(await api.get(postPath))).posts;
        expect(
          saved.id === draft.id &&
            saved.slug === draft.slug &&
            saved.title === draft.title &&
            saved.updated_at === draft.updated_at &&
            saved.visibility === "public",
        ).toBe(true);
        expect(saved.status).toBe("draft");
        expect(saved.published_at).toBeNull();
        expect(Boolean(saved.email || saved.newsletter)).toBe(false);
        expect(
          isDeepStrictEqual(JSON.parse(saved.lexical), JSON.parse(lexical)),
          "Draft content preserved",
        ).toBe(true);
        expect((await editions(draft.id)).length).toBe(0);
        const { members, meta } = await json(await api.get(admin + "members/?limit=all"));
        expect(meta.pagination.total).toBe(1);
        expect(members.length).toBe(1);
        const [reader] = members;
        expect(
          reader.id === member.id && reader.email === subscriber && reader.status === "free",
        ).toBe(true);
        expect(reader.updated_at === member.updated_at).toBe(true);
        expect(reader.newsletters.length === 1 && reader.newsletters[0].id === newsletter.id).toBe(
          true,
        );
        const [list] = (
          await json(await api.get(admin + "newsletters/?include=count.active_members,count.posts"))
        ).newsletters;
        expect(list.id === newsletter.id).toBe(true);
        expect(list.count).toMatchObject({ active_members: 1, posts: 0 });
      }
      await checkState();
      const baseline = await observe(receiver);
      expect([
        baseline.requests,
        baseline.attempts.length,
        baseline.acceptances.length,
        baseline.emptyEnvelopes,
      ]).toEqual([0, 0, 0, 0]);

      const cases = [
        ["control", proof],
        ["consecutive dots", dots],
        ["display name", "Reader <" + proof + ">"],
        ["group", "Readers: " + proof + ";"],
      ] as const;
      // Ghost contacts the receiver for each input. The local Worker submits
      // the first two and refuses the rest before any provider request.
      // Strict mode keeps the pinned receiver observations on both publications.
      const local = worker && mode !== "strict";
      for (const [index, [label, input]] of cases.entries()) {
        const response = await api.post(path, { data: { emails: [input] } });
        const sent = index === 0 || (local && index === 1);
        // Require a successful control before trying any nonstandard mailbox.
        const compare = index === 0 ? expect : expect.soft;
        compare(response.status(), label + " HTTP status").toBe(sent ? 204 : 422);
        await checkResponse(response, label, local);
        const expectedRequests = local ? Math.min(index + 1, 2) : index + 1;
        const expectedEmpty = local ? 0 : index;
        const recipients = local && index > 0 ? ["control", "consecutive dots"] : ["control"];
        const { requests, attempts, acceptances, emptyEnvelopes } = await observe(receiver);
        const observed = {
          requests,
          emptyEnvelopes,
          attempts: attempts.map(({ to, outcome, testDelivery }) => ({
            recipient: redact(to),
            outcome,
            testDelivery,
          })),
          acceptances: acceptances.map(({ to, receipt }) => ({
            recipient: redact(to),
            receipt,
          })),
        };
        // Change one copied observation only. The receiver and subsequent snapshots are intact.
        if (mode === "changed-requests" && label === "consecutive dots") observed.requests++;
        if (mode === "changed-recipient" && label === "control" && observed.attempts.length)
          observed.attempts[0].recipient = "unexpected";
        compare(observed.requests, label + " raw provider requests").toBe(expectedRequests);
        compare(observed.emptyEnvelopes, label + " refusals without recipients").toBe(
          expectedEmpty,
        );
        compare(observed.attempts, label + " parsed proof recipients").toEqual(
          recipients.map((recipient) => ({
            recipient,
            outcome: "accepted",
            testDelivery: { openTracking: false, clickTracking: false },
          })),
        );
        compare(observed.acceptances, label + " accepted proof recipients").toEqual(
          recipients.map((recipient) => ({ recipient, receipt: true })),
        );
        await checkState();
      }
    },
    { port: 28592, controlClock: true, bulkMail: true, acceptBulk: true },
  );
});
