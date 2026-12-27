import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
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
const choices = [
  { segment: "Free member", status: "free", access: false, scene: "free" },
  { segment: "Public visitor", status: "anonymous", access: false, scene: "visitor" },
  { segment: "Paid member", status: "paid", access: true, scene: "paid" },
  { segment: "Specific tier", status: "paid", tier: tiers[0], access: true, scene: "harbor" },
  { segment: "Specific tier", status: "paid", tier: tiers[1], access: false, scene: "channel" },
  { segment: "Free member", status: "free", access: false, scene: "return" },
];

async function focused(control: Locator) {
  await expect.poll(() => control.evaluate((node) => node === document.activeElement)).toBe(true);
}

async function clipboard(page: Page) {
  const attempts: string[] = [];
  await page.exposeFunction("copyPreview", (value: string) => {
    attempts.push(value);
    return attempts.length > 1;
  });
  await page.addInitScript(() => {
    const stub = window as unknown as Window & {
      copyPreview: (value: string) => Promise<boolean>;
    };

    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(value: string) {
          if (!(await stub.copyPreview(value))) {
            throw new DOMException("Clipboard refused", "NotAllowedError");
          }
        },
      },
    });
  });
  return attempts;
}

async function webFrame(modal: Locator, expected: URL, access: boolean) {
  const frame = modal.getByTestId("post-preview-browser-frame");
  await frame.waitFor();
  expect((await frame.getAttribute("src")) === expected.href, "Web frame audience URL").toBe(true);
  // A new src can precede navigation. Read the article only after the frame has switched.
  const article = frame.contentFrame().locator(".gh-content");
  await expect
    .poll(async () => (await article.evaluate(() => location.href)) === expected.href, {
      message: "Web frame reached the selected audience",
      timeout: 10000,
    })
    .toBe(true);
  await article.getByText(body, { exact: true }).waitFor();
  const text = await article.innerText();
  expect(text.includes(gated), "Gated paragraph in Web preview").toBe(access);
}

async function switchToEmail(
  page: Page,
  modal: Locator,
  path: string,
  web: URL,
  output: string,
  scene: string,
) {
  const [read] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === path && response.request().method() === "GET",
    ),
    modal.getByRole("tab", { name: "Email", exact: true }).click(),
  ]);
  const after = new URL(web);
  if (scene === "visitor") after.searchParams.set("member_status", "free");
  const query = new URL(read.url()).searchParams;
  if (import.meta.env.MODE === "changed" && scene === "visitor")
    query.set("member_status", "anonymous");
  expect(read.status()).toBe(200);
  for (const key of ["member_status", "member_tier"]) {
    expect(query.getAll(key), "Email audience after Web preview").toEqual(
      after.searchParams.getAll(key),
    );
  }
  const access = scene === "harbor";
  const frame = modal.getByTestId("post-preview-email-frame").contentFrame();
  await frame.getByText(body, { exact: true }).filter({ visible: true }).waitFor();
  expect(
    (await frame.locator("body").innerText()).includes(gated),
    "Gated paragraph after switching to Email",
  ).toBe(access);
  await capture(page, output, "email-" + scene);
  await modal.getByRole("tab", { name: "Web", exact: true }).click();
  await webFrame(modal, after, access);
}

async function shareDraft(format: "Email" | "Web") {
  const isWeb = format === "Web";
  const output = isWeb
    ? "test-results/newsletter-editor-web-share"
    : "test-results/newsletter-editor-share";
  await withMemberPublication(
    async (site) => {
      const { page, password, origin } = site;
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const [tierId] = await createPreviewTiers(api);
      const { draft, path, checkState, checkMail } = await proofDraft(site, title, [page], {
        restriction: { tierId, gated },
      });
      await enablePaidPreview(api);
      await checkState();
      await checkMail([]);
      const attempts = await clipboard(page);
      for (const size of viewports) {
        attempts.length = 0;
        await page.setViewportSize(viewports[0]);
        const modal = page.getByTestId("post-preview-modal");
        if (isWeb) {
          await page.goto(`/ghost/#/editor/post/${draft.id}`);
          await page.getByRole("button", { name: "Preview", exact: true }).click();
          await modal.getByTestId("post-preview-browser-frame").waitFor();
        } else {
          await preview(page, draft.id);
        }

        const share = modal.getByRole("button", { name: "Share", exact: true });
        expect(await share.isVisible(), "Share in " + format + " preview").toBe(true);

        const copy = page.getByRole("menuitem", { name: "Copy preview link" });
        const open = page.getByRole("menuitem", { name: "Open in new tab" });
        const pick = async (name: string, label: string) => {
          const control = modal.getByRole("combobox", { name, exact: true });
          // Native selectOption alone can leave focus on the previous Share trigger.
          await control.focus();
          await select(page, control, label);
          await focused(control);
        };
        const enterMenu = async () => {
          await share.focus();
          await focused(share);
          await page.keyboard.press("Enter");
          await copy.waitFor();
          await focused(copy);
        };
        const dismissed = async () => {
          await copy.waitFor({ state: "hidden" });
          await focused(share);
          expect(
            await modal
              .getByRole("tab", { name: format, exact: true })
              .getAttribute("aria-selected"),
          ).toBe("true");
        };
        let selected = "Free member";
        for (const { segment, status, tier, access, scene } of choices) {
          if (!isWeb && status === "anonymous") continue;
          // Ghost hides the audience selectors on phones. Choose before resizing.
          await page.setViewportSize(viewports[0]);
          if (selected !== segment) await pick("Preview as", segment);
          selected = segment;
          if (tier) await pick("Tier", tier.name);
          await page.setViewportSize(size);
          const expected = new URL("/p/" + draft.uuid + "/", origin);
          expected.searchParams.set("member_status", status);
          if (tier) expected.searchParams.set("member_tier", tier.slug);
          if (isWeb) {
            await webFrame(modal, expected, access);
            await capture(page, output, "web-" + scene);
          } else {
            await modal
              .getByTestId("post-preview-email-frame")
              .contentFrame()
              .getByText(body, { exact: true })
              .filter({ visible: true })
              .waitFor();
          }
          if (scene === "free") {
            await modal.getByRole("button", { name: /^Close/ }).press("Shift+Tab");
            await focused(share);
            await enterMenu();
            await page.keyboard.press("Escape");
            await dismissed();
            expect(attempts.length).toBe(0);
          }
          if (!isWeb && scene === "paid") {
            // The old Test alert must not cover the next copy result.
            await modal.getByRole("button", { name: "Test", exact: true }).click();
            const address = page.getByLabel("Send test email", { exact: true });
            await address.fill("bad-address");
            await address.press("Enter");
            const invalid = page.getByText("Please enter a valid email", { exact: true });
            await invalid.waitFor();
            await address.press("Escape");
            await address.waitFor({ state: "hidden" });
            expect(await invalid.isVisible()).toBe(true);
          }
          for (const refuse of scene === "free" ? [true, false] : [false]) {
            await enterMenu();
            const count = attempts.length;
            await page.keyboard.press("Enter");
            await dismissed();
            const message = refuse ? "Could not copy the preview link" : "Preview link copied";
            const feedback = page.getByText(message, { exact: true });
            await feedback.waitFor();
            if (scene === "free") {
              // A visually hidden label alone does not identify the refocused icon.
              await expect
                .poll(
                  () =>
                    page
                      .getByText("Share", { exact: true })
                      .evaluateAll((labels) =>
                        labels.some((node) => node.getBoundingClientRect().width > 20),
                      ),
                  { message: "Share tooltip on keyboard return" },
                )
                .toBe(true);
            }
            if (!isWeb && scene === "paid") {
              // Hover pauses Ghost's timer. Hit-test without moving the pointer.
              await expect
                .poll(
                  () =>
                    feedback.evaluate((node) => {
                      const { x, y, width, height } = node.getBoundingClientRect();
                      return node.contains(
                        document.elementFromPoint(x + width / 2, y + height / 2),
                      );
                    }),
                  { timeout: 1800, message: "Copy result above the earlier Test alert" },
                )
                .toBe(true);
              await capture(page, output, "after-invalid");
            }
            expect(attempts.length).toBe(count + 1);
            expect(attempts[count] === expected.href, "Clipboard matches the draft audience").toBe(
              true,
            );
            if (scene === "free" || scene === "harbor")
              await capture(page, output, refuse ? "refused" : "copied-" + scene);
            await feedback.waitFor({ state: "hidden" });
          }
          await enterMenu();
          if (scene === "free" || scene === "harbor") await capture(page, output, "copy-" + scene);
          await page.keyboard.press("ArrowDown");
          await focused(open);
          if (scene === "free" || scene === "harbor") await capture(page, output, "open-" + scene);
          expect(
            (await open.getAttribute("href")) === expected.href,
            "Local preview destination",
          ).toBe(true);
          expect(await open.getAttribute("target")).toBe("_blank");
          expect((await open.getAttribute("rel"))?.split(/\s+/)).toEqual(
            expect.arrayContaining(["noopener", "noreferrer"]),
          );
          const [response, article] = await Promise.all([
            page.context().waitForEvent("response", {
              predicate: (res) =>
                res.url() === expected.href && res.request().isNavigationRequest(),
              timeout: 10000,
            }),
            page.context().waitForEvent("page", { timeout: 10000 }),
            page.keyboard.press("Enter"),
          ]);
          await article.setViewportSize(size);
          await article.waitForLoadState();
          const observed = new URL(article.url());
          if (
            !isWeb &&
            import.meta.env.MODE === "changed" &&
            scene === "return" &&
            size.width === 390
          )
            observed.searchParams.set("member_tier", tiers[1].slug);
          expect(
            observed.href === expected.href,
            "Opened preview follows the selected audience",
          ).toBe(true);
          expect(await article.evaluate(() => window.opener === null)).toBe(true);
          expect(response.status()).toBe(200);
          expect((await response.text()).includes(gated), "Gated paragraph in HTML").toBe(access);
          expect(await article.getByRole("heading", { name: title, exact: true }).isVisible()).toBe(
            true,
          );
          const text = await article.locator(".gh-content").innerText();
          expect(text.includes(body), "Intro in article content").toBe(true);
          expect(text.includes(gated), "Gated paragraph in the opened article").toBe(access);
          await capture(article, output, "article-" + scene);
          await article.close();
          await dismissed();
          if (isWeb && (scene === "visitor" || tier)) {
            await switchToEmail(page, modal, path, expected, output, scene);
            if (scene === "visitor") selected = "Free member";
          }
          await checkState();
          await checkMail([]);
        }
        await modal.getByRole("button", { name: /^Close/ }).click();
        await modal.waitFor({ state: "hidden" });
      }
    },
    {
      port: 37590,
      controlClock: true,
      bulkMail: true,
      acceptBulk: true,
      complimentaryTiers: true,
      stripeSecret: "parity-fixture",
    },
  );
}

test.each(["Email", "Web"] as const)(
  "Owner shares the selected %s audience by keyboard",
  { timeout: 150_000 },
  shareDraft,
);
