import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import type { BulkAttempt } from "../staff-mail";

const changed = import.meta.env.MODE === "changed";
const opening = "The pier opens at noon.";
const note = "Bring this message to the counter.";
const offer = "The cabin upgrade is available.";
const free = "walkup@example.test";
const comped = "cabin@example.test";

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

test("Newsletter delivery selects the preheader for the rendered audience", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl }) => {
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const {
        newsletters: [newsletter],
      } = await checked(await api.get(admin + "newsletters/"));
      const {
        tiers: [tier],
      } = await checked(
        await api.post(admin + "tiers/", {
          data: {
            tiers: [{ name: "Cabin", monthly_price: 800, yearly_price: 8000, currency: "usd" }],
          },
        }),
        201,
      );
      for (const email of [free, comped, "ashore@example.test"]) {
        const newsletters = email === "ashore@example.test" ? [] : [{ id: newsletter.id }];
        const {
          members: [member],
        } = await checked(
          await api.post(admin + "members/", { data: { members: [{ email, newsletters }] } }),
          201,
        );
        if (email === comped) {
          const {
            members: [updated],
          } = await checked(
            await api.put(admin + "members/" + member.id + "/", {
              data: { members: [{ email, tiers: [{ id: tier.id }] }] },
            }),
          );
          expect(updated.status).toBe("comped");
        }
      }

      // A shared send uses web text for both recipients. A paid CTA or a
      // paywall splits the send, so the free variant uses filtered email text.
      const editions = [
        { title: "Pier news", kind: "shared" },
        { title: "Cabin news", kind: "cta" },
        { title: "Boarding details", kind: "paywall" },
      ] as const;
      const mailbox = new URL("/bulk-mail/attempts/", mailUrl);
      let count = 0;
      for (const { title, kind } of editions) {
        const { root } = JSON.parse(content(opening).lexical);
        root.children.push({ type: "email", version: 1, html: `<p>${note}</p>` });
        if (kind === "paywall") {
          root.children.push(
            { type: "paywall", version: 1 },
            ...JSON.parse(content(offer).lexical).root.children,
          );
        } else if (kind === "cta") {
          root.children.push({
            type: "email-cta",
            version: 1,
            segment: "status:-free",
            html: `<p>${offer}</p>`,
            showButton: false,
            showDividers: false,
          });
        }
        const {
          posts: [draft],
        } = await checked(
          await api.post(admin + "posts/", {
            data: { posts: [{ title, lexical: JSON.stringify({ root }) }] },
          }),
          201,
        );
        const {
          posts: [published],
        } = await checked(
          await api.put(admin + "posts/" + draft.id + "/", {
            params: { newsletter: newsletter.slug, email_segment: "all" },
            data: {
              posts: [
                {
                  status: "published",
                  updated_at: draft.updated_at,
                  visibility: kind === "paywall" ? "paid" : "public",
                },
              ],
            },
          }),
        );
        assert(published.email?.id);
        await expect
          .poll(
            async () => {
              const { email_statuses } = await checked(
                await api.get(admin + "emails/" + published.email.id + "/status/"),
              );
              return email_statuses[0].sending;
            },
            { timeout: 15_000 },
          )
          .toMatchObject({ status: "submitted", progress: { completed: 2, total: 2 } });
        const response = await fetch(mailbox);
        expect(response.status).toBe(200);
        const { attempts }: { attempts: BulkAttempt[] } = await response.json();
        const sent = attempts.slice(count);
        count += 2;
        expect(attempts).toHaveLength(count);
        expect(sent.map(({ to }) => to).sort()).toEqual([comped, free]);
        for (const { to, subject, outcome, html, plaintext } of sent) {
          expect(outcome).toBe("accepted");
          expect(subject).toBe(title);
          const { preheader, article } = await page.evaluate((source) => {
            const document = new DOMParser().parseFromString(source, "text/html");
            return {
              preheader: document.querySelector(".preheader")?.textContent,
              article: document.querySelector('[data-testid="email-preview-content"]')?.textContent,
            };
          }, html);
          assert(article);
          const paid = to === comped;
          for (const text of [article, plaintext]) {
            expect(text.includes(opening)).toBe(true);
            expect(text.includes(note)).toBe(true);
            expect(text.includes(offer)).toBe(kind !== "shared" && paid);
          }
          if (!paid) expect(html).not.toContain(offer);
          const actual = changed && kind === "paywall" && !paid ? preheader + offer : preheader;
          const web = kind === "paywall" ? opening + "\n\n" + offer : opening;
          const expected = kind !== "shared" && !paid ? opening + "\n\n" + note : web;
          expect
            .soft(actual, title + (paid ? " paid preheader" : " free preheader"))
            .toBe(expected);
        }
      }
    },
    { port: 37300, acceptBulk: true, complimentaryTiers: true },
  );
});
