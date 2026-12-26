import type { Locator, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import {
  body,
  capture,
  createPreviewTiers,
  enablePaidPreview,
  json,
  preview,
  proofDraft,
  select,
  tiers,
  viewports,
} from "../newsletter-editor-helpers";

const title = "Late ferry connections";
const gated = "The last boat leaves the harbor at midnight.";
const output = "test-results/newsletter-editor-test-audiences";
const free = { segment: "Free member", status: "free", tier: undefined, access: false };
const readers = [
  { segment: "Paid member", status: "paid", tier: undefined, access: true },
  { segment: "Specific tier", status: "paid", tier: tiers[0], access: true },
  { segment: "Specific tier", status: "paid", tier: tiers[1], access: false },
  free,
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

async function checkFreeOnly(modal: Locator) {
  const options = modal.getByRole("button", { name: "Preview options" });
  const hasMenu = await options.isVisible();
  if (hasMenu) {
    await options.click();
    await modal.getByRole("button", { name: "Desktop", exact: true }).waitFor();
  }
  for (const name of ["Preview as", "Tier"]) {
    expect(await modal.getByRole("combobox", { name, exact: true }).count(), name).toBe(0);
  }
  if (hasMenu) await options.click();
}

test.each([
  { paid: true, choices: readers, audience: "paid, two tiers and free" },
  { paid: false, choices: [free], audience: "free with paid memberships disabled" },
])(
  "Owner previews and sends the second newsletter as $audience",
  { timeout: 150_000 },
  async ({ paid, choices }) => {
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
        if (paid) await enablePaidPreview(api);
        const { settings } = await json(await api.get(admin + "settings/"));
        expect(settings).toContainEqual(
          expect.objectContaining({ key: "paid_members_enabled", value: paid }),
        );

        const recipients: string[] = [];
        await checkState();
        await checkMail(recipients);
        for (const size of viewports) {
          await page.setViewportSize(paid ? viewports[0] : size);
          const modal = await preview(page, draft.id);
          const combo = (name: string) => modal.getByRole("combobox", { name, exact: true });
          const frame = modal.getByTestId("post-preview-email-frame").contentFrame();
          const trigger = modal.getByRole("button", { name: "Test", exact: true });
          const isProof = (response: Response) => new URL(response.url()).pathname === path;
          const newsletter = combo("Newsletter");
          await newsletter.waitFor();
          const pickDispatch = () => select(page, newsletter, /^Dockside Dispatch(?:\s|$)/);
          if (paid) {
            await pickDispatch();
          } else if ((await newsletter.getAttribute("title"))?.startsWith("Dockside Dispatch ")) {
            // A reopened draft can remember the last list. Make the next GET observable.
            await select(page, newsletter, /^(?!Dockside Dispatch\b).+/);
          }
          let selected = "Free member";
          for (const { segment, status, tier, access } of choices) {
            // Ghost hides both audience controls on phones. Keep the selection across resize.
            if (paid) await page.setViewportSize(viewports[0]);
            const chooseAudience = async () => {
              if (!paid) return pickDispatch();
              if (selected !== segment) await select(page, combo("Preview as"), segment);
              selected = segment;
              if (tier) await select(page, combo("Tier"), tier.name);
            };
            const [read] = await Promise.all([
              page.waitForResponse((response) => {
                if (!isProof(response) || response.request().method() !== "GET") return false;
                const query = new URL(response.url()).searchParams;
                return (
                  query.get("newsletter") === secondary.slug &&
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
            if (!paid) {
              await capture(page, output, "disabled");
              await checkFreeOnly(modal);
            }
            await trigger.click();
            const label = tier ? tier.name + " tier member" : status + " member";
            const description = page.getByText("You’ll receive this as a " + label + ".", {
              exact: true,
            });
            await description.waitFor();
            const address = page.getByLabel("Send test email", { exact: true });
            const scene = paid ? (tier?.slug ?? status) : "disabled-free";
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
        port: paid ? 37570 : 37580,
        controlClock: true,
        bulkMail: true,
        acceptBulk: true,
        complimentaryTiers: paid,
        stripeSecret: paid ? "parity-fixture" : undefined,
      },
    );
  },
);
