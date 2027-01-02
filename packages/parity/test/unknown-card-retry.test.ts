import { setTimeout as delay } from "node:timers/promises";
import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const first = {
  type: "button",
  version: 1,
  buttonUrl: "https://example.test/pier",
  buttonText: "East pier",
};
const second = { ...first, buttonUrl: "https://example.test/boat", buttonText: "Morning boat" };
const revised = { ...second, buttonText: "Evening boat" };
const unknown = { type: "unknown-card", version: 1, label: "Harbor note" };

function documentWith(...children: object[]) {
  return JSON.stringify({
    root: { type: "root", direction: null, format: "", indent: 0, version: 1, children },
  });
}

function buttonHtml({ buttonUrl, buttonText }: typeof first) {
  return `<div class="kg-card kg-button-card kg-align-center"><a href="${buttonUrl}" class="kg-btn kg-btn-accent">${buttonText}</a></div>`;
}

test("A lost draft reply leaves both buttons recoverable after an unknown card retry", async () => {
  await withMemberPublication(
    async ({ page, password, read }) => {
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key);
      const posts = admin + "posts/";
      const params = { formats: "lexical,html" };
      const title = "Private harbor departures";
      const original = documentWith(first, second);
      const mixed = documentWith(first, unknown, revised);
      const supported = documentWith(first, revised);
      const created = await api.post(posts, {
        params,
        data: { posts: [{ title, status: "draft", lexical: original }] },
      });
      expect(created.status()).toBe(201);
      const [draft]: AdminPost[] = (await created.json()).posts;
      const path = posts + draft.id + "/";
      const write = (updated_at: string, lexical: string) =>
        api.put(path, { params, data: { posts: [{ updated_at, lexical }] } });
      async function reopen(): Promise<AdminPost> {
        const result = await api.get(path, { params });
        expect(result.status()).toBe(200);
        return (await result.json()).posts[0];
      }
      async function checkDraft(row: AdminPost, lexical: string, stage: string) {
        expect(row).toMatchObject({ id: draft.id, status: "draft", title, slug: draft.slug });
        assert(row.lexical);
        const copy = JSON.parse(row.lexical);
        if (import.meta.env.MODE === "changed-sibling" && stage === "before retry")
          copy.root.children.at(-1).buttonText = "Wrong boat";
        expect.soft(copy, stage + " ordered siblings").toEqual(JSON.parse(lexical));
        // Ghost retains the revised sibling in Lexical but stops rendering at the unknown node.
        const tail = lexical === mixed ? "" : buttonHtml(lexical === original ? second : revised);
        expect.soft(row.html, stage + " rendered buttons").toBe(buttonHtml(first) + tail);
        for (const url of [
          "/" + draft.slug + "/",
          "/ghost/api/content/posts/slug/" + draft.slug + "/?key=" + key,
        ]) {
          const response = await read(url);
          expect(response.status).toBe(404);
          const raw = await response.text();
          for (const value of [
            title,
            first.buttonText,
            second.buttonText,
            revised.buttonText,
            unknown.label,
            first.buttonUrl,
            second.buttonUrl,
          ])
            expect(raw.includes(value), stage + " private draft").toBe(false);
        }
      }
      const initial = await reopen();
      await checkDraft(draft, original, "create");
      await checkDraft(initial, original, "initial read");
      expect(Date.parse(initial.updated_at)).toBe(Date.parse(draft.updated_at));
      // Ghost stores whole seconds. A second write in the same second can mask a lost revision.
      await delay(1100);
      const attempt = () => write(initial.updated_at, mixed);
      const reference = !worker || import.meta.env.MODE === "strict";
      async function observe(reply: APIResponse, retry: boolean) {
        const body = await reply.json();
        const result = {
          status: reply.status(),
          type: body.errors?.[0].type,
          code: body.errors?.[0].code ?? null,
        };
        // Ghost treats the identical stale payload as a no-op. The Worker rejects both writes.
        const expected = reference
          ? { status: 200, type: undefined, code: null }
          : { status: 422, type: "ValidationError", code: null };
        const copy =
          import.meta.env.MODE === "changed-result" && retry ? { ...result, status: 204 } : result;
        expect.soft(copy, retry ? "retry result" : "lost reply result").toEqual(expected);
        await reply.dispose();
        if (reply.status() === 200) {
          const accepted: AdminPost = body.posts[0];
          await checkDraft(accepted, mixed, retry ? "accepted retry" : "accepted edit");
          expect(Date.parse(accepted.updated_at)).toBeGreaterThan(Date.parse(initial.updated_at));
          return accepted.updated_at;
        }
        return initial.updated_at;
      }
      // Only the fixture observes the completed response. The writer must recover by GET.
      const observedRevision = await observe(await attempt(), false);
      const saved = await reopen();
      expect(saved.updated_at).toBe(observedRevision);
      await checkDraft(saved, reference ? mixed : original, "before retry");
      expect
        .soft(
          Date.parse(saved.updated_at) > Date.parse(initial.updated_at),
          "first revision advanced",
        )
        .toBe(reference);
      await delay(1100);
      const retryRevision = await observe(await attempt(), true);
      expect(retryRevision).toBe(saved.updated_at);
      const latest = await reopen();
      await checkDraft(latest, reference ? mixed : original, "after retry");
      expect(latest.updated_at).toBe(saved.updated_at);
      await delay(1100);
      const recovery = await write(latest.updated_at, supported);
      expect(recovery.status()).toBe(200);
      const [recovered] = (await recovery.json()).posts;
      await checkDraft(recovered, supported, "manual save");
      expect(Date.parse(recovered.updated_at)).toBeGreaterThan(Date.parse(latest.updated_at));
      const final = await reopen();
      await checkDraft(final, supported, "recovered read");
      expect(final.updated_at).toBe(recovered.updated_at);
    },
    { port: 28454, secondReader: true },
  );
});
