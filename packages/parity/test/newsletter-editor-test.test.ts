import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import type { BulkAttempt } from "../staff-mail";

const changed = import.meta.env.MODE === "changed";
const title = "Autumn sailing dates";
const body = "The ferry will run on Sundays.";
const dispatch = "Dockside Dispatch";
const output = "test-results/newsletter-editor-test";
const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

async function json(response: APIResponse, status = 200) {
  expect(response.status()).toBe(status);
  return response.json();
}

async function capture(page: Page, scene: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `${output}/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function preview(page: Page, id: string) {
  await page.goto(`/ghost/#/editor/post/${id}`);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const modal = page.getByTestId("post-preview-modal");
  await modal.getByRole("tab", { name: "Email" }).click();
  await modal
    .getByTestId("post-preview-email-frame")
    .contentFrame()
    .getByText(body, { exact: true })
    .filter({ visible: true })
    .waitFor();
  return modal;
}

test("Owner sends a draft proof from Preview while the Author can only preview", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer, origin, editionIds, read }) => {
      const owner = page.request;
      expect(
        (
          await owner.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const staff = await openViewer();
      const writer = await inviteAuthor(page, staff, mailUrl, origin);
      const [primary] = (await json(await owner.get(admin + "newsletters/"))).newsletters;
      const [secondary] = (
        await json(
          await owner.post(admin + "newsletters/", {
            data: { newsletters: [{ name: dispatch, subscribe_on_signup: false }] },
          }),
          201,
        )
      ).newsletters;
      const [member] = (
        await json(
          await owner.post(admin + "members/", {
            data: {
              members: [{ email: "subscriber@example.test", newsletters: [{ id: secondary.id }] }],
            },
          }),
          201,
        )
      ).members;
      const { lexical } = content(body);
      const [draft] = (
        await json(
          await owner.post(admin + "posts/", {
            data: { posts: [{ title, lexical, authors: [{ id: writer.id }] }] },
          }),
          201,
        )
      ).posts;
      const postPath = admin + "posts/" + draft.id + "/?include=email,newsletter&formats=lexical";
      const path = admin + "email_previews/posts/" + draft.id + "/";
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      assert(editionIds);
      const editions = editionIds;
      async function checkState() {
        const [post] = (await json(await owner.get(postPath))).posts;
        expect(Boolean(post.email || post.newsletter)).toBe(false);
        expect([
          post.id,
          post.title,
          post.slug,
          post.status,
          post.visibility,
          post.updated_at,
          post.published_at,
          post.email_subject,
        ]).toEqual([
          draft.id,
          title,
          draft.slug,
          "draft",
          "public",
          draft.updated_at,
          null,
          draft.email_subject,
        ]);
        expect(JSON.parse(post.lexical)).toEqual(JSON.parse(lexical));
        expect(await editions(draft.id)).toEqual([]);
        const { meta } = await json(await owner.get(admin + "members/?limit=all"));
        expect(meta.pagination.total).toBe(1);
        const [saved] = (await json(await owner.get(admin + "members/" + member.id + "/"))).members;
        expect(saved.status).toBe("free");
        expect(saved.newsletters.map(({ id }: { id: string }) => id)).toEqual([secondary.id]);
        const { newsletters } = await json(
          await owner.get(admin + "newsletters/?include=count.active_members,count.posts"),
        );
        expect(newsletters.map(({ id }: { id: string }) => id).sort()).toEqual(
          [primary.id, secondary.id].sort(),
        );
        for (const list of newsletters) {
          expect(list.count).toMatchObject({
            active_members: list.id === secondary.id ? 1 : 0,
            posts: 0,
          });
        }
        const slug = "/" + draft.slug + "/";
        for (const url of [slug, "/ghost/api/content/posts/slug" + slug + "?key=" + key]) {
          const response = await read(url);
          expect(response.status).toBe(404);
          const text = await response.text();
          expect(text.includes(body) || text.includes(title)).toBe(false);
        }
      }
      const provider = new URL("/bulk-mail/", mailUrl);
      const recipients: string[] = [];
      let requests = 0;
      async function checkMail() {
        expect(requests, "Preview POST count").toBe(recipients.length);
        const raw = await fetch(provider);
        expect(raw.status).toBe(200);
        expect(await raw.json(), "Provider request count").toBe(recipients.length);
        const captured = await fetch(new URL("attempts/", provider));
        expect(captured.status).toBe(200);
        const { attempts, waiting }: { attempts: BulkAttempt[]; waiting: string[] } =
          await captured.json();
        expect(waiting.length).toBe(0);
        expect(attempts.length).toBe(recipients.length);
        for (const [index, message] of attempts.entries()) {
          expect(
            message.to === recipients[index] && message.outcome === "accepted",
            "Only the proofreader received the proof",
          ).toBe(true);
          expect(
            message.subject === "[TEST] " + title &&
              message.html.includes(body) &&
              message.plaintext.includes(body),
          ).toBe(true);
          expect(Boolean(message.emailId)).toBe(false);
          expect(message.testDelivery).toEqual({ openTracking: false, clickTracking: false });
        }
      }
      for (const viewer of [staff, page]) {
        viewer.on("request", (request) => {
          if (
            request.method() === "POST" &&
            new URL(request.url()).pathname.startsWith(admin + "email_previews/")
          )
            requests++;
        });
        await viewer.route("https://fonts.bunny.net/css?**", (route) =>
          route.fulfill({ contentType: "text/css", body: "" }),
        );
      }
      await checkState();
      const trigger = { name: "Test", exact: true };
      for (const size of viewports) {
        await staff.setViewportSize(size);
        const modal = await preview(staff, draft.id);
        expect(await modal.getByRole("button", trigger).count()).toBe(0);
        await capture(staff, "author");
        await modal.getByRole("button", { name: /^Close/ }).click();
        await modal.waitFor({ state: "hidden" });
      }
      await checkMail();
      for (const size of viewports) {
        await page.setViewportSize(size);
        const modal = await preview(page, draft.id);
        const select = modal.getByRole("combobox", { name: "Newsletter" });
        const option = /^Dockside Dispatch(?:\s|$)/;
        if (await select.evaluate((node) => node.tagName === "SELECT")) {
          const label = (await select.locator("option").allTextContents()).find((text) =>
            option.test(text),
          );
          assert(label);
          await select.selectOption({ label });
        } else {
          await select.click();
          await page.getByRole("option", { name: option }).click();
        }
        await modal
          .getByTestId("post-preview-email-frame")
          .contentFrame()
          .getByText(body, { exact: true })
          .filter({ visible: true })
          .waitFor();
        const button = modal.getByRole("button", trigger);
        await button.press("Enter");
        const address = page.getByLabel("Send test email", { exact: true });
        await address.waitFor();
        await expect
          .poll(() => address.evaluate((node) => node === document.activeElement))
          .toBe(true);
        expect((await address.inputValue()) === fixture.email, "Default staff address").toBe(true);
        await page.getByText("You’ll receive this as a free member.", { exact: true }).waitFor();
        await capture(page, "default");
        const invalid = page.getByText("Please enter a valid email", { exact: true });
        for (const value of ["bad-address", "a".repeat(65) + "@example.test"]) {
          await address.fill(value);
          await address.press("Enter");
          await invalid.waitFor();
          if (value === "bad-address") await capture(page, "invalid");
          await invalid.waitFor({ state: "hidden" });
          await checkMail();
        }
        const recipient = "proof-" + size.width + "@example.test";
        await address.fill("  " + recipient + "  ");
        // Hold the browser request so the second Enter lands while Send is disabled.
        let release!: () => void;
        const pending = new Promise<void>((resolve) => (release = resolve));
        await page.route(
          (url) => url.pathname === path,
          async (route) => {
            await pending;
            await route.continue();
          },
          { times: 1 },
        );
        const sent = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === path && response.request().method() === "POST",
        );
        try {
          await address.press("Enter");
          const sending = page.getByRole("button", { name: "Sending...", exact: true });
          await sending.waitFor();
          expect(await sending.isDisabled()).toBe(true);
          await address.press("Enter");
          await capture(page, "pending");
        } finally {
          release();
        }
        const response = await sent;
        expect(response.status()).toBe(204);

        const data = response.request().postDataJSON();
        if (changed && size.width === 390) data.newsletter = primary.slug;
        expect(data, "Selected newsletter and audience").toEqual({
          emails: [recipient],
          newsletter: secondary.slug,
          member_status: "free",
        });
        recipients.push(recipient);
        const success = page.getByText("Test email sent to " + recipient, { exact: true });
        await success.waitFor();
        expect((await address.inputValue()).trim() === recipient, "Proof address retained").toBe(
          true,
        );
        await capture(page, "sent");
        await success.waitFor({ state: "hidden" });
        await address.press("Escape");
        await address.waitFor({ state: "hidden" });
        await modal.waitFor();
        await expect
          .poll(() => button.evaluate((node) => node === document.activeElement))
          .toBe(true);
        await capture(page, "closed");
        await modal.getByRole("button", { name: /^Close/ }).click();
        await modal.waitFor({ state: "hidden" });
        await checkState();
        await checkMail();
      }
    },
    { port: 37530, controlClock: true, bulkMail: true, acceptBulk: true },
  );
});
