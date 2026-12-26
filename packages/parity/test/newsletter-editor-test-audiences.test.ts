import type { Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import {
  body,
  capture,
  createPreviewTiers,
  enablePaidPreview,
  preview,
  proofDraft,
  select,
  tiers,
  viewports,
} from "../newsletter-editor-helpers";

const title = "Late ferry connections";
const gated = "The last boat leaves the harbor at midnight.";
const output = "test-results/newsletter-editor-test-audiences";
const readers = [
  { segment: "Paid member", status: "paid", tier: undefined, access: true },
  { segment: "Specific tier", status: "paid", tier: tiers[0], access: true },
  { segment: "Specific tier", status: "paid", tier: tiers[1], access: false },
  { segment: "Free member", status: "free", tier: undefined, access: false },
];

function checkContent(html: string, plaintext: string, access: boolean) {
  // A paid preheader can include both sentences. Check the article itself as well.
  const paragraphs = Array.from(html.matchAll(/<p\b[^>]*>([^<]+)<\/p>/gi), (m) => m[1].trim());
  expect(paragraphs.includes(body), "Introductory paragraph").toBe(true);
  expect(paragraphs.includes(gated), "Gated paragraph in the article").toBe(access);
  for (const part of [html, plaintext]) {
    expect(part.includes(body), "Public introduction").toBe(true);
    expect(part.includes(gated), "Harbor-only paragraph").toBe(access);
  }
}

test(
  "Owner previews and sends the second newsletter as paid, two tiers and free",
  { timeout: 150_000 },
  async () => {
    await withMemberPublication(
      async (site) => {
        const { page, password } = site;
        const api = page.request;
        const session = await api.post(admin + "session/", {
          data: { username: fixture.email, password },
        });
        expect(session.status()).toBe(201);
        const [tierId] = await createPreviewTiers(api);
        const { draft, path, secondary, checkState, checkMail } = await proofDraft(
          site,
          title,
          [page],
          { restriction: { tierId, gated } },
        );
        await enablePaidPreview(api);

        const recipients: string[] = [];
        await checkState();
        await checkMail(recipients);
        for (const size of viewports) {
          await page.setViewportSize(viewports[0]);
          const modal = await preview(page, draft.id);
          const combo = (name: string) => modal.getByRole("combobox", { name, exact: true });
          const frame = modal.getByTestId("post-preview-email-frame").contentFrame();
          const trigger = modal.getByRole("button", { name: "Test", exact: true });
          const isProof = (response: Response) => new URL(response.url()).pathname === path;
          await select(page, combo("Newsletter"), /^Dockside Dispatch(?:\s|$)/);
          let selected = "Free member";
          for (const { segment, status, tier, access } of readers) {
            // Ghost hides both audience controls on phones. Keep the selection across resize.
            await page.setViewportSize(viewports[0]);
            const chooseAudience = async () => {
              if (selected !== segment) await select(page, combo("Preview as"), segment);
              selected = segment;
              if (tier) await select(page, combo("Tier"), tier.name);
            };
            const [read] = await Promise.all([
              page.waitForResponse((response) => {
                if (!isProof(response) || response.request().method() !== "GET") return false;
                const query = new URL(response.url()).searchParams;
                return (
                  query.get("member_status") === status &&
                  query.get("member_tier") === (tier?.slug ?? null)
                );
              }),
              chooseAudience(),
            ]);
            const params = {
              newsletter: secondary.slug,
              member_status: status,
              ...(tier && { member_tier: tier.slug }),
            };
            const query = new URL(read.url()).searchParams;
            expect(query.size).toBe(Object.keys(params).length);
            expect(Object.fromEntries(query)).toEqual(params);
            expect(read.status()).toBe(200);
            const [email] = (await read.json()).email_previews;
            checkContent(email.html, email.plaintext, access);
            await page.setViewportSize(size);
            if (size.width === 390) {
              expect(await combo("Preview as").isVisible()).toBe(false);
              expect(await combo("Tier").isVisible()).toBe(false);
            }
            await frame
              .getByText(access ? gated : /^Become a paid member of /, { exact: true })
              .waitFor();
            expect(await combo("Newsletter").getAttribute("title")).toMatch(/^Dockside Dispatch </);
            const text = await frame.locator("body").innerText();
            expect(text).toContain(body);
            expect(text.includes(gated)).toBe(access);
            expect(text.includes("Become a paid member")).toBe(!access);
            await trigger.click();
            const label = tier ? tier.name + " tier member" : status + " member";
            const description = page.getByText("You’ll receive this as a " + label + ".", {
              exact: true,
            });
            await description.waitFor();
            const address = page.getByLabel("Send test email", { exact: true });
            const scene = tier?.slug ?? status;
            const recipient = scene + "-" + size.width + "@example.test";
            await address.fill(recipient);
            await capture(page, output, scene);
            const lines = await description.evaluate((node) =>
              Math.round(
                node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight),
              ),
            );
            expect(lines, "Test description lines for " + label).toBe(tier ? 2 : 1);
            const sent = page.waitForResponse(
              (response) => isProof(response) && response.request().method() === "POST",
            );
            await page.getByRole("button", { name: "Send", exact: true }).click();
            const response = await sent;
            expect(response.status()).toBe(204);
            const payload = { ...response.request().postDataJSON() };
            if (import.meta.env.MODE === "changed" && status === "free" && size.width === 390)
              payload.member_tier = tiers[1].slug;
            expect(payload, "Test follows the selected preview audience").toEqual({
              emails: [recipient],
              ...params,
            });
            recipients.push(recipient);
            const success = page.getByText("Test email sent to " + recipient, { exact: true });
            await success.waitFor();
            await address.press("Escape");
            await address.waitFor({ state: "hidden" });
            const proof = (await checkMail(recipients)).at(-1);
            assert(proof);
            checkContent(proof.html, proof.plaintext, access);
            await checkState();
            await success.waitFor({ state: "hidden" });
          }
          await modal.getByRole("button", { name: /^Close/ }).click();
          await modal.waitFor({ state: "hidden" });
        }
      },
      {
        port: 37570,
        controlClock: true,
        bulkMail: true,
        acceptBulk: true,
        complimentaryTiers: true,
        stripeSecret: "parity-fixture",
      },
    );
  },
);
