import type { APIRequestContext, APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import type { BulkAttempt } from "../staff-mail";

const changed = import.meta.env.MODE === "changed";
const postPath = admin + "posts/";
const emailPath = admin + "emails/";
const newsletterName = "Dockside Dispatch";
const title = "The evening ferry bulletin";
const paragraph = "The evening ferry departs from pier four.";
const recipients = {
  first: "first-ferry@example.test",
  retry: "second-ferry+dispatch@example.test",
  wrongList: "other-ferry@example.test",
  unsubscribed: "no-ferry@example.test",
  comped: "pass-holder@example.test",
};

interface Newsletter {
  id: string;
  uuid: string;
  slug: string;
}

interface Post {
  id: string;
  slug: string;
  status: string;
  updated_at: string;
  email: null | { id: string; status: string; email_count: number };
}

async function json(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  return response.json();
}

async function signIn(api: APIRequestContext, password: string) {
  expect(
    (await api.post(admin + "session/", { data: { username: fixture.email, password } })).status(),
  ).toBe(201);
}

async function seed(api: APIRequestContext) {
  const path = admin + "newsletters/";
  const {
    newsletters: [primary],
  }: { newsletters: Newsletter[] } = await json(
    await api.get(path),
    200,
    "Read the default newsletter",
  );
  const {
    newsletters: [dispatch],
  }: { newsletters: Newsletter[] } = await json(
    await api.post(path, {
      data: { newsletters: [{ name: newsletterName, subscribe_on_signup: false }] },
    }),
    201,
    "Create another newsletter",
  );
  return { primary, dispatch };
}

async function addMember(api: APIRequestContext, email: string, newsletters: Newsletter[]) {
  const subscriptions = newsletters.map(({ id }) => ({ id }));
  const {
    members: [member],
  } = await json(
    await api.post(admin + "members/", {
      data: { members: [{ email, newsletters: subscriptions }] },
    }),
    201,
    "Create a synthetic member",
  );
  expect(member.newsletters.map(({ id }: Newsletter) => id).sort()).toEqual(
    subscriptions.map(({ id }) => id).sort(),
  );
  return member as { id: string; uuid: string };
}

async function addComplimentaryMember(api: APIRequestContext, dispatch: Newsletter) {
  const {
    tiers: [tier],
  } = await json(
    await api.post(admin + "tiers/", {
      data: {
        tiers: [{ name: "Harbor Pass", monthly_price: 800, yearly_price: 8000, currency: "usd" }],
      },
    }),
    201,
    "Create a complimentary tier",
  );
  const comped = await addMember(api, recipients.comped, [dispatch]);
  const {
    members: [saved],
  } = await json(
    await api.put(admin + "members/" + comped.id + "/", {
      data: { members: [{ email: recipients.comped, tiers: [{ id: tier.id }] }] },
    }),
    200,
    "Assign a complimentary subscription",
  );
  expect(saved.status).toBe("comped");
  return { comped, tier };
}

async function addDraft(api: APIRequestContext, name: string, body = paragraph): Promise<Post> {
  const {
    posts: [post],
  } = await json(
    await api.post(postPath, { data: { posts: [{ title: name, ...content(body) }] } }),
    201,
    "Save a newsletter draft",
  );
  expect(post).toMatchObject({ status: "draft", email: null });
  return post;
}

function mailbox(mailUrl: string) {
  const path = new URL("/bulk-mail/", mailUrl);
  return {
    async requestCount(): Promise<number> {
      // The receiver counts provider requests even when it cannot parse the envelope.
      const response = await fetch(path);
      expect(response.status).toBe(200);
      return response.json();
    },
    async read(): Promise<{ attempts: BulkAttempt[]; waiting: string[] }> {
      const response = await fetch(new URL("attempts/", path));
      expect(response.status).toBe(200);
      return response.json();
    },
    async control(to: string, outcome: BulkAttempt["outcome"], hold = false) {
      const response = await fetch(new URL("control/", path), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, outcome, hold }),
      });
      expect(response.status).toBe(204);
    },
  };
}

async function sending(api: APIRequestContext, id: string) {
  const { email_statuses: statuses } = await json(
    await api.get(emailPath + id + "/status/"),
    200,
    "Read the email sending status",
  );
  expect(statuses).toHaveLength(1);
  expect(statuses[0].id).toBe(id);
  return statuses[0].sending;
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/newsletter-delivery/${worker ? "worker" : "ghost"}-${scene}-1280.png`,
    animations: "disabled",
  });
}

async function selectNewsletter(page: Page) {
  const control = page.getByTestId("publish-newsletter-select");
  if (await control.evaluate((element) => element.tagName === "SELECT")) {
    await control.selectOption({ label: newsletterName });
  } else {
    await control.click();
    await page.getByRole("option", { name: /^Dockside Dispatch(?:\s|$)/ }).click();
  }
}

async function publish(
  api: APIRequestContext,
  post: Post,
  newsletter?: Newsletter,
  emailSegment?: string,
): Promise<Post> {
  const {
    posts: [published],
  } = await json(
    await api.put(postPath + post.id + "/", {
      params: {
        ...(newsletter ? { newsletter: newsletter.slug } : {}),
        ...(emailSegment ? { email_segment: emailSegment } : {}),
      },
      data: { posts: [{ status: "published", updated_at: post.updated_at }] },
    }),
    200,
    "Publish the post via Admin",
  );
  return published;
}

test("Deliver the selected newsletter and retry only the failed recipient", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, origin, mailUrl, replayNewsletter }) => {
      const api = page.request;
      const provider = mailbox(mailUrl);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      await signIn(api, password);
      const { primary, dispatch } = await seed(api);
      const first = await addMember(api, recipients.first, [primary, dispatch]);
      await addMember(api, recipients.retry, [dispatch]);
      await addMember(api, recipients.wrongList, [primary]);
      await addMember(api, recipients.unsubscribed, []);

      const draft = await addDraft(api, title);
      const resource = postPath + draft.id + "/";
      const readPost = async (): Promise<Post> => {
        const {
          posts: [post],
        } = await json(await api.get(resource), 200, "Read the saved post");
        return post;
      };
      const editor = `/ghost/#/editor/post/${draft.id}`;
      await provider.control(recipients.retry, "rejected", true);
      await page.goto(editor);
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByTestId("publish-setting-publish-type").getByRole("button").click();
      await page.getByRole("radio", { name: "Publish and email" }).check();
      await page
        .getByTestId("publish-setting-email-recipients")
        .getByRole("button")
        .first()
        .click();
      await selectNewsletter(page);
      await page.getByTestId("publish-continue").click();
      const confirm = page.getByTestId("publish-confirm");
      await confirm.waitFor();
      // Ghost can show the confirmation button before the member count arrives.
      await expect
        .poll(() => page.getByTestId("publish-flow-confirm").innerText(), { timeout: 10_000 })
        .toMatch(/\b2\b.*subscriber/i);
      expect((await provider.read()).attempts).toEqual([]);
      await capture(page, "review");
      const [response] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === resource &&
            response.request().method() === "PUT" &&
            response.request().postDataJSON()?.posts?.[0]?.status === "published",
        ),
        confirm.click(),
      ]);
      expect(response.status(), "Publish and queue the newsletter").toBe(200);
      expect(new URL(response.url()).searchParams.get("newsletter")).toBe(dispatch.slug);
      const {
        posts: [published],
      }: { posts: Post[] } = await response.json();
      expect(published).toMatchObject({ id: draft.id, status: "published" });
      assert(published.email?.id, "Publishing records a durable email ID");
      const id = published.email.id;
      const retryPath = emailPath + id + "/retry/";
      const statusLine = page.getByTestId("email-sending-status-line");
      const retryButton = page.getByRole("button", { name: "Retry sending email", exact: true });
      await expect
        .poll(async () => (await provider.read()).waiting, { timeout: 10_000 })
        .toEqual([recipients.retry]);
      await expect
        .poll(() => sending(api, id), { timeout: 10_000 })
        .toMatchObject({ status: "submitting", progress: { total: 2 } });
      await statusLine.filter({ hasText: /send|submit/i }).waitFor();
      await capture(page, "submitting");
      if (!worker) {
        const celebration = page.getByRole("dialog").filter({ hasText: "It's out there" });
        await celebration.getByRole("button", { name: "Close", exact: true }).click();
        await celebration.waitFor({ state: "hidden" });
      }

      const viewer = await openViewer();
      for (const response of await Promise.all([
        viewer.request.get(emailPath + id + "/status/"),
        viewer.request.put(retryPath),
      ])) {
        expect(response.status(), "Anonymous callers cannot read or retry email jobs").toBe(403);
        expect((await response.json()).errors[0].type).toBe("NoPermissionError");
      }
      expect(await (await viewer.request.get(`/${published.slug}/`)).text()).toContain(paragraph);
      await provider.control(recipients.retry, "rejected");
      await expect
        .poll(() => sending(api, id), { timeout: 15_000 })
        .toMatchObject({
          status: "failed",
          failed_during: "submitting",
          retryable: true,
          progress: { completed: 1, total: 2, estimated_seconds_remaining: null },
        });
      expect((await readPost()).email).toMatchObject({ id, status: "failed", email_count: 2 });
      const failed = await provider.read();
      expect(failed.attempts.map(({ to, outcome }) => [to, outcome]).sort()).toEqual([
        [recipients.first, "accepted"],
        [recipients.retry, "rejected"],
      ]);
      await statusLine.getByText("Emails failed to send", { exact: true }).waitFor();
      expect(await statusLine.innerText()).toContain("1 of 2 recipients processed.");
      await retryButton.waitFor();
      await capture(page, "partial-failure");
      const writer = await openViewer();
      await inviteAuthor(page, writer, mailUrl, origin);
      expect(await sending(writer.request, id)).toMatchObject({ status: "failed" });
      expect((await writer.request.put(retryPath)).status(), "Author may read but not retry").toBe(
        403,
      );
      expect((await provider.read()).attempts).toHaveLength(2);

      await provider.control(recipients.retry, "accepted", true);
      const [retryResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === retryPath && response.request().method() === "PUT",
        ),
        retryButton.click(),
      ]);
      expect(retryResponse.status()).toBe(200);
      expect((await retryResponse.json()).emails[0]).toMatchObject({ id, status: "pending" });
      expect(
        (await api.put(retryPath)).status(),
        "Another retry cannot claim an active attempt",
      ).toBe(400);
      await expect
        .poll(async () => (await provider.read()).waiting, { timeout: 10_000 })
        .toEqual([recipients.retry]);
      await provider.control(recipients.retry, "accepted");
      await expect
        .poll(() => sending(api, id), { timeout: 10_000 })
        .toMatchObject({
          status: "submitted",
          progress: { completed: 2, total: 2, estimated_seconds_remaining: 0 },
        });
      const post = await readPost();
      expect(post.email).toMatchObject({ id, status: "submitted", email_count: 2 });
      await retryButton.waitFor({ state: "hidden" });
      if (worker) {
        await statusLine.getByText("Email submitted", { exact: true }).waitFor();
      } else {
        await statusLine.waitFor({ state: "hidden" });
        await page.getByText(/Published and sent to 2 members/).waitFor();
      }
      await capture(page, "submitted");
      if (worker) {
        await page.reload();
        await page.getByTestId("newsletter-delivery").click();
        // The post supplies the label before the status query supplies the counts.
        await statusLine.getByText(/recipients processed\./).waitFor();
        await statusLine.getByText("Email submitted", { exact: true }).waitFor();
        expect(await statusLine.innerText()).toContain("2 of 2 recipients processed.");
        await retryButton.waitFor({ state: "hidden" });
      }

      const denial = await api.put(retryPath);
      expect(denial.status(), "An already submitted email cannot be retried").toBe(400);
      expect((await denial.json()).errors[0].message).toBe("Only failed emails can be retried");
      const {
        posts: [reverted],
      } = await json(
        await api.put(resource, {
          data: { posts: [{ status: "draft", updated_at: post.updated_at }] },
        }),
        200,
        "Revert the emailed post before republishing",
      );
      expect((await publish(api, reverted)).email).toMatchObject({ id, status: "submitted" });
      if (replayNewsletter) await replayNewsletter(id);
      const attempts = (await provider.read()).attempts;
      expect(attempts.map(({ to, outcome }) => [to, outcome]).sort()).toEqual([
        [recipients.first, "accepted"],
        [recipients.retry, "accepted"],
        [recipients.retry, "rejected"],
      ]);
      const accepted = attempts.filter(({ outcome }) => outcome === "accepted");
      for (const attempt of accepted) {
        expect(attempt.subject).toBe(title);
        expect(attempt.html.includes(paragraph) && attempt.plaintext.includes(paragraph)).toBe(
          true,
        );
      }
      expect(
        new Set(
          attempts.filter(({ to }) => to === recipients.retry).map(({ messageId }) => messageId),
        ).size,
      ).toBe(1);

      const delivery = accepted.find(({ to }) => to === recipients.first);
      assert(delivery);
      const unsubscribe = new URL(delivery.unsubscribeUrl);
      expect([unsubscribe.origin, unsubscribe.pathname]).toEqual([origin, "/unsubscribe/"]);
      expect(unsubscribe.searchParams.get("newsletter")).toBe(dispatch.uuid);
      assert(
        unsubscribe.searchParams.get("uuid") === first.uuid && unsubscribe.searchParams.has("key"),
        "Delivery contains the member's signed unsubscribe URL",
      );
      expect(delivery.html.includes("/unsubscribe/")).toBe(true);
      const result = await viewer.request.post(unsubscribe.href, { maxRedirects: 0 }).catch(() => {
        throw new Error("Delivered unsubscribe request failed");
      });
      expect(result.status(), "One-click unsubscribe succeeds without a member session").toBe(201);
      expect(await result.text()).toBe("");
      const {
        members: [remaining],
      } = await json(
        await api.get(admin + "members/" + first.id + "/"),
        200,
        "Read the unsubscribed member",
      );
      expect(remaining.newsletters.map(({ id }: Newsletter) => id)).toEqual([primary.id]);

      const { tier } = await addComplimentaryMember(api, dispatch);
      const next = await publish(
        api,
        await addDraft(api, "The following ferry bulletin"),
        dispatch,
        "status:free",
      );
      assert(next.email?.id);
      await expect
        .poll(() => sending(api, next.email!.id), { timeout: 10_000 })
        .toMatchObject({
          status: "submitted",
          progress: { completed: 1, total: 1 },
        });
      const followup = (await provider.read()).attempts
        .slice(attempts.length)
        .map(({ to, outcome }) => [to, outcome]);
      expect(
        changed ? [...followup, [recipients.first, "accepted"]] : followup,
        "Follow-up provider recipients exclude the member who unsubscribed and the complimentary subscriber",
      ).toEqual([[recipients.retry, "accepted"]]);

      // Inspect the provider payloads themselves. An audience preview alone
      // cannot show that the right variant reached each selected address.
      const privateText = "Harbor Pass boarding instructions";
      const { root } = JSON.parse(content(paragraph).lexical);
      root.children.push(
        { type: "paywall", version: 1 },
        ...JSON.parse(content(privateText).lexical).root.children,
      );
      const restricted = await addDraft(api, "Restricted boarding details");
      const {
        posts: [edition],
      } = await json(
        await api.put(postPath + restricted.id + "/", {
          params: { newsletter: dispatch.slug, email_segment: "all" },
          data: {
            posts: [
              {
                updated_at: restricted.updated_at,
                status: "published",
                visibility: "tiers",
                tiers: [{ id: tier.id }],
                lexical: JSON.stringify({ root }),
              },
            ],
          },
        }),
        200,
        "Publish the Harbor Pass edition to both remaining subscribers",
      );
      await expect
        .poll(() => sending(api, edition.email.id), { timeout: 15_000 })
        .toMatchObject({
          status: "submitted",
          progress: { completed: 2, total: 2 },
        });
      const variants = (await provider.read()).attempts.slice(attempts.length + followup.length);
      expect(variants.map(({ to }) => to).sort()).toEqual(
        [recipients.retry, recipients.comped].sort(),
      );
      for (const { to, outcome, html, plaintext } of variants) {
        expect(outcome).toBe("accepted");
        for (const part of [html, plaintext]) {
          expect(part.includes(paragraph)).toBe(true);
          expect(
            part.includes(privateText),
            "Only the Harbor Pass subscriber gets the protected text",
          ).toBe(to === recipients.comped);
        }
      }
    },
    { port: 2520, acceptBulk: true, complimentaryTiers: true },
  );
});

async function confirmPublication(page: Page, draft: Post) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === postPath + draft.id + "/" &&
        r.request().method() === "PUT" &&
        r.request().postDataJSON()?.posts?.[0]?.status === "published",
    ),
    page.getByTestId("publish-confirm").click(),
  ]);
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON().posts[0].updated_at).toBe(draft.updated_at);
  return response;
}

test("Owner republishes a previously emailed post under Public and Nobody", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer, origin }) => {
      const api = page.request;
      await signIn(api, password);
      const viewer = await openViewer();
      const provider = mailbox(mailUrl);
      const {
        newsletters: [primary],
      } = await json(await api.get(admin + "newsletters/"), 200, "Read newsletter");
      await addMember(api, recipients.first, [primary]);
      await addMember(api, recipients.retry, [primary]);
      await addMember(api, recipients.unsubscribed, []);
      if (!worker) {
        const {
          posts: [seeded],
        } = await json(
          await api.get(postPath + "?filter=slug:coming-soon"),
          200,
          "Find disposable seed",
        );
        expect(seeded.slug).toBe("coming-soon");
        expect((await api.delete(postPath + seeded.id + "/")).status()).toBe(204);
      }
      const draft = await addDraft(api, title);
      const resource = postPath + draft.id + "/";
      const published = await publish(api, draft, primary, "all");
      assert(published.email?.id);
      const id = published.email.id;
      await expect
        .poll(() => sending(api, id), { timeout: 15000 })
        .toMatchObject({
          status: "submitted",
          progress: { completed: 2, total: 2 },
        });
      const readPost = async (): Promise<Post> => {
        const {
          posts: [post],
        } = await json(await api.get(resource), 200, "Read the saved post");
        return post;
      };
      const article = "/" + published.slug + "/";
      async function checkWeb(status: number) {
        const response = await viewer.request.get(article);
        expect(response.status()).toBe(status);
        expect((await response.text()).includes(paragraph)).toBe(status === 200);
      }
      const email = { id, status: "submitted", email_count: 2, subject: title };
      expect((await readPost()).email).toMatchObject(email);
      await checkWeb(200);
      const { attempts } = await provider.read();
      expect(attempts.map(({ to, outcome }) => [to, outcome]).sort()).toEqual([
        [recipients.first, "accepted"],
        [recipients.retry, "accepted"],
      ]);
      for (const attempt of attempts) {
        expect(attempt.subject).toBe(title);
        expect(attempt.plaintext.includes(paragraph) && attempt.html.includes(paragraph)).toBe(
          true,
        );
      }
      async function checkDelivery() {
        expect(await provider.requestCount()).toBe(2);
        const current = (await provider.read()).attempts;
        expect(current).toHaveLength(2);
        for (const [index, attempt] of current.entries()) {
          expect(attempt.to).toBe(attempts[index].to);
          expect(attempt.outcome).toBe("accepted");
          expect(attempt.messageId === attempts[index].messageId).toBe(true);
        }
      }
      // The historical count must not follow the active list after this edition.
      await addMember(api, "late-ferry@example.test", [primary]);
      for (const value of ["all", "none"]) {
        const key = "members_signup_access";
        const settings = admin + "settings/";
        if (value === "none") {
          await json(
            await api.put(settings, { data: { settings: [{ key, value }] } }),
            200,
            "Disable signup",
          );
        }
        const { settings: rows } = await json(
          await api.get(settings),
          200,
          "Read signup and sending settings",
        );
        expect(rows).toContainEqual(expect.objectContaining({ key, value }));
        expect(rows).toContainEqual(
          expect.objectContaining({ key: "editor_default_email_recipients", value: "visibility" }),
        );
        for (const width of [1280, 390]) {
          const scene = async (step: string) => {
            if (changed) return;
            await page.evaluate(() => document.fonts.ready.then(() => true));
            await page.screenshot({
              path: `test-results/newsletter-delivery/${worker ? "worker" : "ghost"}-republish-${value}-${step}-${width}.png`,
              animations: "disabled",
            });
          };
          await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
          const {
            posts: [reverted],
          } = await json(
            await api.put(resource, {
              data: { posts: [{ status: "draft", updated_at: (await readPost()).updated_at }] },
            }),
            200,
            "Withdraw the emailed article",
          );
          expect(reverted).toMatchObject({ id: draft.id, status: "draft", email });
          expect(await readPost()).toMatchObject({ id: draft.id, status: "draft", email });
          await checkWeb(404);
          await checkDelivery();
          await page.goto("about:blank");
          await page.goto("/ghost/#/editor/post/" + draft.id);
          await page.getByRole("button", { name: "Publish", exact: true }).click();
          const next = page.getByTestId("publish-continue");
          await next.waitFor();
          await expect.poll(() => next.isEnabled()).toBe(true);
          await scene("options");
          const mode = page.getByTestId("publish-setting-publish-type").getByRole("button");
          expect.soft(await mode.innerText()).toBe("Publish on site");
          expect.soft(await mode.isDisabled()).toBe(true);
          const dialog = page.getByTestId("publish-flow-modal");
          expect.soft(await dialog.getByRole("radio").count()).toBe(0);
          expect.soft(await dialog.getByTestId("publish-setting-email-recipients").count()).toBe(0);
          const history = dialog.getByTestId("publish-already-sent");
          expect.soft(await history.count()).toBe(value === "all" ? 1 : 0);
          if (await history.count()) {
            expect.soft(await history.innerText()).toBe("Already sent to 2 subscribers");
            expect.soft(await history.getByRole("button").isDisabled()).toBe(true);
          }
          await next.click();
          await page.getByTestId("publish-confirm").waitFor();
          await scene("review");
          expect
            .soft(await page.getByTestId("publish-confirm").innerText())
            .toBe("Publish post, right now");
          const review = await page.getByTestId("publish-flow-confirm").innerText();
          expect.soft(review).toContain("Your post will be published on your site.");
          expect.soft(review).not.toMatch(/send|subscriber|deliver|email/i);
          await checkDelivery();
          const response = await confirmPublication(page, reverted);
          const query = new URL(response.url()).searchParams;
          expect(query.getAll("newsletter")).toEqual([]);
          expect(query.getAll("email_segment")).toEqual([]);
          const [body] = response.request().postDataJSON().posts;
          expect(body.status).toBe("published");
          expect(body.email_only).toBeFalsy();
          expect(body.newsletter).toBeUndefined();
          expect(body.email_segment).toBeUndefined();
          const {
            posts: [saved],
          } = await response.json();
          expect(saved).toMatchObject({ id: draft.id, status: "published", email });
          await checkWeb(200);
          await checkDelivery();
          expect(await readPost()).toMatchObject({ id: draft.id, status: "published", email });
          await expect
            .poll(() => new URL(page.url()).hash, { timeout: 5000 })
            .toBe("#/posts/analytics/" + draft.id);
          const completion = page
            .getByRole("dialog")
            .filter({ hasText: "Your post was published on your site and sent to 2 subscribers" });
          await completion.waitFor({ timeout: 5000 });
          await completion.getByText("Boom! It's out there.", { exact: true }).waitFor();
          await expect.poll(() => completion.innerText()).toContain("That's 1 post published.");
          const summary = (await completion.innerText()).replace(/\s+/g, " ");
          expect(summary).toContain(
            "Your post was published on your site and sent to 2 subscribers of Ferry journal,",
          );
          expect(summary).toContain(paragraph);
          const links = (
            await completion
              .getByRole("link")
              .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href))
          ).map((href) => new URL(href));
          expect(links.map((link) => link.hostname)).toEqual([
            "127.0.0.1",
            "twitter.com",
            "threads.net",
            "www.facebook.com",
            "www.linkedin.com",
            "bsky.app",
          ]);
          expect(links[0].href).toBe(origin + article);
          for (const link of links.slice(1)) {
            expect(decodeURIComponent(link.search)).toContain(origin + article);
          }
          await completion.getByText(title, { exact: true }).first().waitFor();
          await completion.getByText("Copy link", { exact: true }).waitFor();
          await scene("complete");
          // Check the link without writing to the desktop clipboard.
          await page.evaluate((expected) => {
            Object.defineProperty(navigator.clipboard, "writeText", {
              value: async (text: string) => {
                document.body.dataset.copiedArticle = String(text === expected);
              },
            });
          }, origin + article);
          await completion.getByRole("button", { name: "Copy link", exact: true }).click();
          await expect
            .poll(() => page.evaluate(() => document.body.dataset.copiedArticle))
            .toBe("true");
          await completion.getByText("Copied!", { exact: true }).waitFor();
          await completion.getByRole("button", { name: "Close", exact: true }).click();
          await completion.waitFor({ state: "hidden" });
          expect(new URL(page.url()).hash).toBe("#/posts/analytics/" + draft.id);
          await page.getByText(title, { exact: true }).first().waitFor();
          await page
            .getByText(/Published and sent to 2 members/)
            .first()
            .waitFor();
          await page.getByText("Newsletter performance", { exact: true }).first().waitFor();
          if (worker) {
            const panel = page.getByTestId("newsletter-performance");
            expect(
              await panel.evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
            ).toBe(true);
          }
          await scene("destination");
          await checkDelivery();
        }
      }
      const addresses = (await provider.read()).attempts.map(({ to }) => to).sort();
      if (changed) addresses.push(recipients.unsubscribed);
      expect(addresses, "Republication never sends again").toEqual([
        recipients.first,
        recipients.retry,
      ]);
    },
    // Let the loopback fixture answer Ghost analytics reads separately from mail attempts.
    { port: 37450, acceptBulk: true, newsletterEventSecret: "local-republication-analytics-only" },
  );
});

async function confirmFreePublication(page: Page, draft: Post) {
  await page.getByTestId("publish-continue").click();
  await expect
    .poll(() => page.getByTestId("publish-flow-confirm").innerText())
    .toContain("delivered to 1 free subscriber.");
  const response = await confirmPublication(page, draft);
  expect(new URL(response.url()).searchParams.getAll("email_segment")).toEqual(["status:free"]);
  const {
    posts: [post],
  } = await response.json();
  await expect
    .poll(() => sending(page.request, post.email.id), { timeout: 15000 })
    .toMatchObject({
      status: "submitted",
      progress: { completed: 1, total: 1 },
    });
}

test("Owner editor publishes under Public, Nobody and restored Public", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer }) => {
      const api = page.request;
      await signIn(api, password);
      const viewer = await openViewer();
      await page.setViewportSize({ width: 1280, height: 800 });
      const provider = mailbox(mailUrl);
      const { newsletters } = await json(
        await api.get(admin + "newsletters/"),
        200,
        "Read newsletter",
      );
      expect(newsletters).toHaveLength(1);
      const [primary] = newsletters;
      expect(primary.status).toBe("active");
      await addMember(api, recipients.first, [primary]);
      await addMember(api, recipients.retry, [primary]);
      await addMember(api, recipients.unsubscribed, []);

      async function scene(name: string) {
        if (changed) return;
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
          await page.evaluate(() => document.fonts.ready.then(() => true));
          await page.screenshot({
            path: `test-results/newsletter-delivery/${worker ? "worker" : "ghost"}-${name}-${width}.png`,
            animations: "disabled",
          });
        }
      }

      let attempts = 0;
      for (const [edition, value] of [
        ["Morning", "all"],
        ["Midday", "none"],
        ["Evening", "all"],
      ] as const) {
        const send = value === "all";
        const key = "members_signup_access";
        const settings = admin + "settings/";
        if (edition !== "Morning") {
          await json(
            await api.put(settings, { data: { settings: [{ key, value }] } }),
            200,
            "Change signup policy",
          );
        }
        const { settings: rows } = await json(await api.get(settings), 200, "Read signup policy");
        expect(rows).toContainEqual(expect.objectContaining({ key, value }));
        expect(rows).toContainEqual(
          expect.objectContaining({ key: "paid_members_enabled", value: false }),
        );
        const name = edition + " crossings";
        const body = "Boarding information for " + name + ".";
        const draft = await addDraft(api, name, body);
        const resource = postPath + draft.id + "/";
        // Start a new Admin document so the editor fetches the current signup policy.
        await page.goto("about:blank");
        await page.goto("/ghost/#/editor/post/" + draft.id);
        await page.getByRole("button", { name: "Publish", exact: true }).click();
        const mode = page.getByTestId("publish-setting-publish-type").getByRole("button");
        const audience = page.getByTestId("publish-setting-email-recipients");
        const next = page.getByTestId("publish-continue");
        await next.waitFor();
        await expect.poll(() => next.isEnabled()).toBe(true);
        await scene(edition + "-options");
        expect(await mode.innerText(), name + " initial mode").toBe(
          send ? "Publish and email" : "Publish on site",
        );
        expect(await mode.isEnabled()).toBe(send);
        expect(await audience.count()).toBe(send ? 1 : 0);
        if (send) {
          const subscribers = audience.getByRole("button", {
            name: "All 2 subscribers",
            exact: true,
          });
          await subscribers.waitFor();
          await mode.click();
          const both = page.getByRole("radio", { name: "Publish and email" });
          const web = page.getByRole("radio", { name: "Publish only" });
          expect(await both.isChecked()).toBe(true);
          expect(await both.isEnabled()).toBe(true);
          expect(await web.isChecked()).toBe(false);
          expect(await web.isEnabled()).toBe(true);
          // Email-only editions remain a separate delivery gap (G08/G12).
          expect(await page.getByRole("radio", { name: "Email only" }).count()).toBe(
            worker ? 0 : 1,
          );
          await scene(edition + "-modes");
          await web.click();
          const disabled = audience.getByRole("button", { name: "Not sent as newsletter" });
          await disabled.waitFor();
          expect(await disabled.isDisabled()).toBe(true);
          if (!(await both.isVisible())) await mode.click();
          await both.click();
          await subscribers.click();
          const free = audience.getByRole("checkbox", { name: /^Free/ });
          expect(await free.isChecked()).toBe(true);
          expect(await free.isEnabled()).toBe(true);
          expect(await audience.getByRole("checkbox").count()).toBe(1);
          expect(await audience.innerText()).not.toMatch(/Paid|Specific/);
          await expect.poll(() => audience.innerText()).toMatch(/Free\s*\(2\)/);
          await scene(edition + "-recipients");
        } else {
          expect(await page.getByRole("radio").count()).toBe(0);
        }
        await next.click();
        const confirm = page.getByTestId("publish-confirm");
        await confirm.waitFor();
        const review = page.getByTestId("publish-flow-confirm");
        await scene(edition + "-review");
        expect(await confirm.innerText()).toBe(
          send ? "Publish & send, right now" : "Publish post, right now",
        );
        const summary = await review.innerText();
        expect(summary).toContain(
          send
            ? "Your post will be published on your site, and delivered to all 2 subscribers."
            : "Your post will be published on your site.",
        );
        if (!send) expect(summary).not.toMatch(/send|subscriber|deliver|email/i);
        expect(await provider.requestCount()).toBe(attempts);
        const response = await confirmPublication(page, draft);
        const query = new URL(response.url()).searchParams;
        expect(query.getAll("newsletter")).toEqual(send ? [primary.slug] : []);
        expect(query.getAll("email_segment")).toEqual(send ? ["all"] : []);
        const [submitted] = response.request().postDataJSON().posts;
        expect(submitted.status).toBe("published");
        if (submitted.title !== undefined) expect(submitted.title).toBe(name);
        expect(submitted.email_only).toBeFalsy();
        expect(submitted.newsletter).toBeUndefined();
        expect(submitted.email_segment).toBeUndefined();
        const {
          posts: [published],
        } = await response.json();
        const expected = { id: draft.id, title: name, status: "published" };
        expect(published).toMatchObject(expected);
        if (send) {
          expect(published.email_segment).toBe("all");
          expect(published.newsletter).toMatchObject({ id: primary.id, slug: primary.slug });
          assert(published.email?.id);
          await expect
            .poll(() => sending(api, published.email.id), { timeout: 15000 })
            .toMatchObject({
              status: "submitted",
              progress: { completed: 2, total: 2 },
            });
        } else {
          expect(published).toMatchObject({ email: null, newsletter: null });
        }
        const {
          posts: [post],
        } = await json(await api.get(resource), 200, "Read published post");
        expect(post).toMatchObject(expected);
        if (send) {
          expect(post.email_segment).toBe("all");
          expect(post.newsletter).toMatchObject({ id: primary.id, slug: primary.slug });
          expect(post.email).toMatchObject({
            id: published.email.id,
            status: "submitted",
            email_count: 2,
            subject: name,
          });
        } else {
          expect(post).toMatchObject({ email: null, newsletter: null });
        }
        const article = await viewer.request.get("/" + post.slug + "/", { maxRedirects: 0 });
        expect(article.status()).toBe(200);
        expect(await article.text()).toContain(body);
        const { attempts: deliveries, waiting } = await provider.read();
        expect(waiting).toEqual([]);
        const messages = deliveries.slice(attempts);
        if (send) attempts += 2;
        expect(deliveries).toHaveLength(attempts);
        expect(await provider.requestCount()).toBe(attempts);
        const addresses = messages.map(({ to }) => to).sort();
        if (changed && !send) addresses.push(recipients.unsubscribed);
        expect(addresses, name + " editor provider recipients").toEqual(
          send ? [recipients.first, recipients.retry].sort() : [],
        );
        for (const message of messages) {
          expect(message.outcome).toBe("accepted");
          expect(message.subject).toBe(name);
          expect(message.html.includes(body) && message.plaintext.includes(body)).toBe(true);
        }
      }
    },
    { port: 37420, acceptBulk: true },
  );
});

test("Editing Free without Stripe omits complimentary subscribers from the editor send", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl }) => {
      const api = page.request;
      await signIn(api, password);
      const provider = mailbox(mailUrl);
      const {
        newsletters: [primary],
      } = await json(await api.get(admin + "newsletters/"), 200, "Read newsletter");
      await addMember(api, recipients.first, [primary]);
      await addComplimentaryMember(api, primary);
      const draft = await addDraft(api, "Free reader crossings");
      await page.goto("/ghost/#/editor/post/" + draft.id);
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      const audience = page.getByTestId("publish-setting-email-recipients");
      await audience.getByRole("button", { name: "All 2 subscribers" }).click();
      expect(await audience.getByRole("checkbox", { name: /^Paid/ }).count()).toBe(0);
      const free = audience.getByRole("checkbox", { name: /^Free/ });
      await free.uncheck();
      await audience.getByRole("button", { name: "Not sent as newsletter" }).waitFor();
      await page
        .getByText(
          "No recipients are selected, so this post will be published without being emailed.",
        )
        .waitFor();
      await page.getByTestId("publish-continue").click();
      await page
        .getByTestId("publish-confirm")
        .filter({ hasText: "Publish post, right now" })
        .waitFor();
      expect(await page.getByTestId("publish-flow-confirm").innerText()).toContain(
        "It won’t be sent as a newsletter, because no recipients are selected.",
      );
      await page.getByTestId("publish-back-to-settings").click();
      if (!(await free.isVisible())) await audience.getByRole("button").first().click();
      expect(await free.isChecked()).toBe(false);
      await free.check();
      await expect.poll(() => audience.innerText()).toMatch(/1 free subscriber/);
      await confirmFreePublication(page, draft);
      const addresses = (await provider.read()).attempts.map(({ to }) => to);
      if (changed) addresses.push(recipients.comped);
      expect(addresses, "Edited Free audience").toEqual([recipients.first]);
      expect(await provider.requestCount()).toBe(1);

      // The stored filter from #110 must survive disabling and reopening subscriptions.
      const settings = admin + "settings/";
      for (const values of [
        {
          editor_default_email_recipients: "filter",
          editor_default_email_recipients_filter: "status:free",
        },
        { members_signup_access: "none" },
        { members_signup_access: "all" },
      ]) {
        await json(
          await api.put(settings, {
            data: { settings: Object.entries(values).map(([key, value]) => ({ key, value })) },
          }),
          200,
          "Save the default filter and restore access",
        );
      }
      const filtered = await addDraft(api, "Saved free audience");
      await page.goto("about:blank");
      await page.goto("/ghost/#/editor/post/" + filtered.id);
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await audience.getByRole("button", { name: "1 free subscriber", exact: true }).waitFor();
      await confirmFreePublication(page, filtered);
      expect((await provider.read()).attempts.map(({ to }) => to)).toEqual([
        recipients.first,
        recipients.first,
      ]);
      expect(await provider.requestCount()).toBe(2);
    },
    { port: 37430, acceptBulk: true, complimentaryTiers: true },
  );
});

test.skipIf(!worker || changed)(
  "A failed publish input can be retried without changing the draft or sending",
  async () => {
    await withMemberPublication(
      async ({ page, password, mailUrl }) => {
        const api = page.request;
        await signIn(api, password);
        const {
          newsletters: [primary],
        } = await json(await api.get(admin + "newsletters/"), 200, "Read newsletter");
        await addMember(api, recipients.first, [primary]);
        const provider = mailbox(mailUrl);
        const draft = await addDraft(api, "Review before departure");
        await page.goto("/ghost/#/editor/post/" + draft.id);
        const publish = page.getByRole("button", { name: "Publish", exact: true });
        await publish.waitFor();
        for (const input of ["settings/", "newsletters/"]) {
          const path = (url: URL) => url.pathname === admin + input;
          await page.route(path, (route) =>
            route.fulfill({
              status: 503,
              json: { errors: [{ message: "Temporarily unavailable" }] },
            }),
          );
          await publish.click();
          const dialog = page.getByTestId("publish-flow-modal");
          await dialog
            .getByRole("alert")
            .filter({ hasText: "Couldn’t load publication settings." })
            .waitFor();
          expect(await dialog.getByTestId("publish-continue").count()).toBe(0);
          expect(await dialog.getByTestId("publish-confirm").count()).toBe(0);
          await page.unroute(path);
          await dialog.getByRole("button", { name: "Try again" }).click();
          await dialog.getByRole("button", { name: "Publish and email" }).waitFor();
          await dialog.getByRole("button", { name: "Close publishing" }).click();
        }
        const {
          posts: [saved],
        } = await json(await api.get(postPath + draft.id + "/"), 200, "Read untouched draft");
        expect(saved).toMatchObject({ status: "draft", updated_at: draft.updated_at, email: null });
        expect(await provider.requestCount()).toBe(0);
      },
      { port: 37440, acceptBulk: true },
    );
  },
);

async function policyAudience(api: APIRequestContext) {
  const { primary, dispatch } = await seed(api);
  const free = await addMember(api, recipients.first, [dispatch]);
  const { comped } = await addComplimentaryMember(api, dispatch);
  const other = await addMember(api, recipients.wrongList, [primary]);
  const unsubscribed = await addMember(api, recipients.unsubscribed, []);
  const members = [
    [free, recipients.first, "free", [dispatch.id]],
    [comped, recipients.comped, "comped", [dispatch.id]],
    [other, recipients.wrongList, "free", [primary.id]],
    [unsubscribed, recipients.unsubscribed, "free", []],
  ] as const;
  const settings = admin + "settings/";
  const key = "members_signup_access";
  async function verifyAudience(policy: "all" | "none") {
    const { settings: rows } = await json(await api.get(settings), 200, "Read saved policy");
    const read = (name: string) => rows.find((row: { key: string }) => row.key === name)?.value;
    expect(read(key)).toBe(policy);
    expect(read("members_enabled")).toBe(policy !== "none");
    for (const [{ id }, email, status, ids] of members) {
      const {
        members: [member],
      } = await json(
        await api.get(admin + "members/" + id + "/"),
        200,
        "Read existing subscriptions",
      );
      expect(member).toMatchObject({ id, email, status });
      expect(member.newsletters.map((n: Newsletter) => n.id)).toEqual(ids);
    }
  }

  async function setPolicy(value: "all" | "none") {
    await json(
      await api.put(settings, { data: { settings: [{ key, value }] } }),
      200,
      "Set subscription policy",
    );
  }
  return { primary, dispatch, verifyAudience, setPolicy };
}

test("Immediate Admin newsletter delivery reaches existing subscribers under Nobody", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer }) => {
      const api = page.request;
      await signIn(api, password);
      const viewer = await openViewer();
      const provider = mailbox(mailUrl);
      const { dispatch, verifyAudience, setPolicy } = await policyAudience(api);

      let count = 0;
      const emailIds = new Set<string>();
      async function edition(name: string, send: boolean, policy: "all" | "none") {
        const body = "Service update for " + name + ".";
        const draft = await addDraft(api, name, body);
        const published = send
          ? await publish(api, draft, dispatch, "all")
          : await publish(api, draft);
        const expected = { id: draft.id, title: name, status: "published" };
        expect(published).toMatchObject(expected);
        if (send) {
          expect(published).toMatchObject({
            newsletter: { id: dispatch.id, slug: dispatch.slug },
            email: { email_count: 2, subject: name },
          });
          assert(published.email?.id, "The Admin response identifies this edition");
          const id = published.email.id;
          expect(emailIds.has(id)).toBe(false);
          emailIds.add(id);
          await expect
            .poll(() => sending(api, id), { timeout: 15_000 })
            .toMatchObject({
              status: "submitted",
              progress: { completed: 2, total: 2 },
            });
        } else {
          expect(published).toMatchObject({ email: null, newsletter: null });
        }

        const {
          posts: [post],
        } = await json(await api.get(postPath + draft.id + "/"), 200, "Read published edition");
        expect(post).toMatchObject(expected);
        if (send) {
          expect(post.newsletter).toMatchObject({ id: dispatch.id, slug: dispatch.slug });
          expect(post.email).toMatchObject({
            id: published.email?.id,
            status: "submitted",
            email_count: 2,
            subject: name,
          });
        } else {
          expect(post.email).toBeNull();
          expect(post.newsletter).toBeNull();
        }
        const article = await viewer.request.get("/" + post.slug + "/", { maxRedirects: 0 });
        expect(article.status()).toBe(200);
        expect((await article.text()).includes(body)).toBe(true);
        await verifyAudience(policy);

        const { attempts } = await provider.read();
        const messages = attempts.slice(count);
        if (send) count += 2;
        expect(await provider.requestCount()).toBe(count);
        expect(attempts).toHaveLength(count);
        const addresses = messages.map(({ to }) => to).sort();
        if (changed && policy === "none" && send) addresses.push(recipients.unsubscribed);
        expect(addresses, name + " provider recipients").toEqual(
          send ? [recipients.first, recipients.comped].sort() : [],
        );
        for (const message of messages) {
          expect(message.outcome).toBe("accepted");
          expect(message.subject).toBe(name);
          expect(message.html.includes(body) && message.plaintext.includes(body)).toBe(true);
        }
      }

      await verifyAudience("all");
      expect(await provider.requestCount()).toBe(0);
      await edition("Morning crossings", true, "all");
      for (const value of ["none", "all"] as const) {
        await setPolicy(value);
        await verifyAudience(value);
        expect(await provider.requestCount()).toBe(count);
        if (value === "none") {
          await edition("Web announcement", false, value);
          await edition("Midday crossings", true, value);
        } else {
          await edition("Evening crossings", true, value);
        }
      }
    },
    { port: 37400, acceptBulk: true, complimentaryTiers: true },
  );
});

test("Owner saves Nobody during immediate newsletter submission and retries a refusal", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer }) => {
      const api = page.request;
      await signIn(api, password);
      const viewer = await openViewer();
      const provider = mailbox(mailUrl);
      const { dispatch, verifyAudience, setPolicy } = await policyAudience(api);
      const selected = [recipients.first, recipients.comped];
      const history: string[][] = [];
      const editions = new Set<string>();

      for (const outcome of ["accepted", "rejected"] as const) {
        if (outcome === "rejected") await setPolicy("all");
        await verifyAudience("all");
        const name =
          outcome === "accepted" ? "Departures from pier one" : "Departures from pier two";
        const body = name + " start at noon.";
        const draft = await addDraft(api, name, body);
        expect(await provider.requestCount()).toBe(history.length);
        // Both addresses start on hold. Either one may reach the receiver first.
        for (const to of selected) await provider.control(to, outcome, true);
        try {
          const published = await publish(api, draft, dispatch, "all");
          assert(published.email?.id);
          const id = published.email.id;
          expect(editions.has(id)).toBe(false);
          editions.add(id);
          const post = {
            id: draft.id,
            title: name,
            status: "published",
            newsletter: { id: dispatch.id },
          };
          const email = { id, email_count: 2, subject: name };
          expect(published).toMatchObject({ ...post, email });

          await expect
            .poll(async () => (await provider.read()).waiting.length, { timeout: 10_000 })
            .toBeGreaterThan(0);
          const {
            waiting: [first],
          } = await provider.read();
          expect(selected).toContain(first);
          const held = selected.find((to) => to !== first)!;
          const accepted = [name, first, "accepted"];
          await provider.control(first, "accepted");

          async function checkState(
            policy: "all" | "none",
            status: "submitting" | "failed" | "submitted",
          ) {
            const done = status === "submitted";
            await expect
              .poll(() => sending(api, id), { timeout: 15_000 })
              .toMatchObject({
                status,
                progress: {
                  completed: done ? 2 : 1,
                  total: 2,
                  estimated_seconds_remaining: done ? 0 : null,
                },
                ...(status === "failed" ? { failed_during: "submitting", retryable: true } : {}),
              });
            const { posts } = await json(
              await api.get(postPath + draft.id + "/"),
              200,
              "Read the current edition",
            );
            expect(posts[0]).toMatchObject({ ...post, email: { ...email, status } });
            const article = await viewer.request.get("/" + published.slug + "/", {
              maxRedirects: 0,
            });
            expect(article.status()).toBe(200);
            expect((await article.text()).includes(body)).toBe(true);
            await verifyAudience(policy);

            const { attempts, waiting } = await provider.read();
            expect(waiting).toEqual(status === "submitting" ? [held] : []);
            expect(await provider.requestCount()).toBe(history.length + waiting.length);
            const observed = attempts.map(({ subject, to, outcome }) => [subject, to, outcome]);
            if (changed && done && outcome === "rejected") observed.push(accepted);
            expect(observed, "Only the refused recipient is retried").toEqual(history);
            for (const message of attempts.filter((attempt) => attempt.subject === name)) {
              expect(message.html.includes(body) && message.plaintext.includes(body)).toBe(true);
            }
          }

          await expect
            .poll(async () => (await provider.read()).waiting, { timeout: 10_000 })
            .toEqual([held]);
          history.push(accepted);
          await checkState("all", "submitting");
          await setPolicy("none");
          await checkState("none", "submitting");
          await provider.control(held, outcome);
          history.push([name, held, outcome]);

          if (outcome === "rejected") {
            await checkState("none", "failed");
            await provider.control(held, "accepted", true);
            const { emails } = await json(
              await api.put(emailPath + id + "/retry/"),
              200,
              "Retry under Nobody",
            );
            expect(emails[0]).toMatchObject({ id, status: "pending" });
            await expect
              .poll(async () => (await provider.read()).waiting, { timeout: 10_000 })
              .toEqual([held]);
            await checkState("none", "submitting");
            await provider.control(held, "accepted");
            history.push([name, held, "accepted"]);
          }
          await checkState("none", "submitted");
        } finally {
          // Release waiting requests even when an observation fails.
          for (const to of selected) await provider.control(to, outcome);
        }
      }
    },
    { port: 37460, acceptBulk: true, complimentaryTiers: true },
  );
});

test.skipIf(!worker || changed)(
  "Retry a throttled submission and stop after an unknown provider outcome",
  async () => {
    await withMemberPublication(
      async ({ page, password, mailUrl, replayNewsletter }) => {
        const api = page.request;
        const provider = mailbox(mailUrl);
        await signIn(api, password);
        const { dispatch } = await seed(api);
        await addMember(api, recipients.first, [dispatch]);

        await provider.control(recipients.first, "throttled");
        const transient = await publish(
          api,
          await addDraft(api, "The delayed evening bulletin"),
          dispatch,
        );
        assert(transient.email?.id);
        const transientId = transient.email.id;
        await expect
          .poll(async () => (await provider.read()).attempts.map(({ outcome }) => outcome), {
            timeout: 10_000,
          })
          .toEqual(["throttled"]);
        await provider.control(recipients.first, "accepted");
        await expect
          .poll(() => sending(api, transientId), { timeout: 20_000 })
          .toMatchObject({
            status: "submitted",
            progress: { completed: 1, total: 1 },
          });
        const [first, repeated] = (await provider.read()).attempts;
        expect([first.outcome, repeated.outcome]).toEqual(["throttled", "accepted"]);
        expect(repeated.messageId).toBe(first.messageId);

        await provider.control(recipients.first, "disconnected");
        const lost = await publish(
          api,
          await addDraft(api, "The bulletin with a lost response"),
          dispatch,
        );
        assert(lost.email?.id);
        const lostId = lost.email.id;
        await expect
          .poll(() => sending(api, lostId), { timeout: 35_000 })
          .toMatchObject({
            status: "failed",
            failed_during: "submitting",
            retryable: false,
            progress: { completed: 0, total: 1 },
          });
        const refused = await api.put(emailPath + lostId + "/retry/");
        expect(refused.status()).toBe(400);
        expect((await refused.json()).errors[0].code).toBe("EMAIL_RETRY_UNKNOWN_OUTCOME");
        await page.goto(`/ghost/#/editor/post/${lost.id}`);
        await page.getByTestId("newsletter-delivery").click();
        const delivery = page.getByTestId("email-sending-status-line");
        await delivery.getByText("Emails failed to send", { exact: true }).waitFor();
        await delivery.getByText("0 of 1 recipients processed.", { exact: true }).waitFor();
        await page
          .getByText(
            "Delivery could not be confirmed. Retrying could send duplicates. Check the provider’s records.",
            {
              exact: true,
            },
          )
          .waitFor();
        expect(
          await page.getByRole("button", { name: "Retry sending email", exact: true }).count(),
        ).toBe(0);
        assert(replayNewsletter);
        await provider.control(recipients.first, "accepted");
        await replayNewsletter(lostId);
        const control = await publish(
          api,
          await addDraft(api, "The next regular bulletin"),
          dispatch,
        );
        assert(control.email?.id);
        await expect
          .poll(() => sending(api, control.email!.id), { timeout: 10_000 })
          .toMatchObject({ status: "submitted" });
        expect(
          (await provider.read()).attempts.map(({ subject, outcome }) => [subject, outcome]),
        ).toEqual([
          ["The delayed evening bulletin", "throttled"],
          ["The delayed evening bulletin", "accepted"],
          ["The bulletin with a lost response", "disconnected"],
          ["The next regular bulletin", "accepted"],
        ]);
        expect(await sending(api, lostId)).toMatchObject({ status: "failed", retryable: false });
      },
      { port: 2524, acceptBulk: true },
    );
  },
);

test("Scheduled newsletter keeps the saved list on manual publication without query options", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl }) => {
      const api = page.request;
      await signIn(api, password);
      const provider = mailbox(mailUrl);
      const { primary, dispatch } = await seed(api);
      await addMember(api, recipients.first, [dispatch]);
      await addMember(api, recipients.wrongList, [primary]);
      const draft = await addDraft(api, title);
      const path = postPath + draft.id + "/";
      const edit = async (fields: object, params?: { newsletter: string }) => {
        const result = await api.put(path, { data: { posts: [fields] }, params });
        return (await json(result, 200, "Edit the newsletter post")).posts[0];
      };
      const planned = await edit(
        {
          status: "scheduled",
          updated_at: draft.updated_at,
          published_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        },
        { newsletter: dispatch.slug },
      );
      const selected = { newsletter: { id: dispatch.id }, email_segment: "all" };
      expect(planned).toMatchObject({ ...selected, status: "scheduled", email: null });
      expect(await provider.requestCount()).toBe(0);
      const published = await edit({
        status: "published",
        updated_at: planned.updated_at,
        published_at: new Date().toISOString(),
      });
      expect(published).toMatchObject({ ...selected, status: "published" });
      assert(published.email?.id);
      await expect
        .poll(() => sending(api, published.email.id), { timeout: 15_000 })
        .toMatchObject({ status: "submitted", progress: { completed: 1, total: 1 } });
      expect(await provider.requestCount()).toBe(1);
      expect((await provider.read()).attempts).toMatchObject([
        { to: recipients.first, subject: title, outcome: "accepted" },
      ]);
    },
    { port: 37480, acceptBulk: true },
  );
});

async function timedNewsletter(
  policy: "all" | "none",
  scenario: "direct" | "cancel" | "move" | "overlap" | "restart",
) {
  const move = scenario === "move";
  const overlap = scenario === "overlap";
  const restartable = scenario === "restart";
  await withMemberPublication(
    async (site) => {
      const { page, password, mailUrl, tick, read, origin, editionIds, publishedRevisions } = site;
      assert(tick);
      const api = page.request;
      await signIn(api, password);
      const provider = mailbox(mailUrl);
      const { primary, dispatch, verifyAudience, setPolicy } = await policyAudience(api);
      await verifyAudience("all");
      if (scenario !== "direct" && policy === "none") {
        await setPolicy(policy);
        await verifyAudience(policy);
      }
      await singlePostFixture(api, origin);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      const minute = 60_000;

      const firstDue = Math.ceil(Date.now() / minute) * minute + 20 * minute;
      const due = move || scenario === "cancel" ? firstDue + 25 * minute : firstDue;
      const draft = await addDraft(api, title);
      const path = postPath + draft.id + "/";
      const articleFields = {
        id: draft.id,
        title,
        slug: draft.slug,
        visibility: "public",
        email_segment: "all",
      };
      function selection(list: Newsletter, time: number) {
        return {
          ...articleFields,
          published_at: new Date(time).toISOString(),
          newsletter: { id: list.id, slug: list.slug },
        };
      }
      const current = async () =>
        (
          await json(
            await api.get(path + "?include=email,newsletter"),
            200,
            "Read scheduled edition",
          )
        ).posts[0];

      async function schedule(post: Post, list: Newsletter, time: number): Promise<Post> {
        const expected = { ...selection(list, time), status: "scheduled", email: null };
        const fields = {
          status: "scheduled",
          published_at: expected.published_at,
          updated_at: post.updated_at,
        };
        const {
          posts: [saved],
        } = await json(
          await api.put(path, {
            params: { newsletter: list.slug },
            data: { posts: [fields] },
          }),
          200,
          "Schedule a public newsletter with the default audience",
        );
        expect(saved).toMatchObject(expected);
        expect(saved.newsletter_id).toBeUndefined();
        expect(await current()).toMatchObject({ ...expected, updated_at: saved.updated_at });
        return saved;
      }

      async function checkCounts(selected: Newsletter | null, perturb = false) {
        const { newsletters } = await json(
          await api.get(admin + "newsletters/?include=count.active_members,count.posts&limit=all"),
          200,
          "Read the newsletter directory",
        );

        for (const list of [primary, dispatch]) {
          const count = newsletters.find((item: Newsletter) => item.id === list.id)?.count;
          expect(count?.active_members, "Active subscribers for " + list.slug).toBe(
            list === primary ? 1 : 2,
          );
          const observed = perturb && list === primary ? count.posts + 1 : count.posts;
          expect(observed, "Newsletter post count for " + list.slug).toBe(
            list === selected ? 1 : 0,
          );
        }
      }

      async function checkDelivery(live: boolean, failed = false) {
        const slug = "/" + draft.slug + "/";
        const article = await read(slug);
        const result = await read("/ghost/api/content/posts/slug" + slug + "?key=" + key);
        for (const response of [article, result]) {
          expect(response.status).toBe(live ? 200 : 404);
          const raw = await response.text();
          expect(raw.includes(title)).toBe(live);
          expect(raw.includes(paragraph)).toBe(live);
          if (live && response === result) {
            const [item] = JSON.parse(raw).posts;
            expect(Date.parse(item.published_at)).toBe(due);
            expect(item).toMatchObject({
              id: draft.id,
              url: origin + slug,
              html: content(paragraph).html,
            });
          }
        }
        if (overlap || restartable) {
          const browse = await read("/ghost/api/content/posts/?key=" + key);
          expect(browse.status).toBe(200);
          const { posts, meta } = JSON.parse(await browse.text());
          expect(posts.map((post: Post) => post.id)).toEqual(live ? [draft.id] : []);
          expect(meta.pagination.total).toBe(live ? 1 : 0);
        }
        await verifyAudience(policy);
        const { attempts, waiting } = await provider.read();
        expect(waiting).toEqual([]);
        const expected = live
          ? [
              [recipients.first, "accepted"],
              [recipients.comped, move ? "rejected" : "accepted"],
            ]
          : [];
        if (move && live && !failed) expected.push([recipients.comped, "accepted"]);
        expect(await provider.requestCount()).toBe(expected.length);
        const observed = attempts.map(({ to, outcome }) => [to, outcome]);
        if (changed && scenario === "direct" && live && policy === "none")
          observed.push([recipients.unsubscribed, "accepted"]);
        // Keep the count at three but redirect the observed retry to the successful reader.
        if (changed && move && live && !failed) observed[2] = [recipients.first, "accepted"];
        expect(observed.sort(), "Scheduled newsletter recipients and outcomes").toEqual(
          expected.sort(),
        );
        for (const message of attempts) {
          expect(message.subject).toBe(title);
          expect(message.html.includes(paragraph) && message.plaintext.includes(paragraph)).toBe(
            true,
          );
        }
      }

      let pending = draft;
      if (scenario === "cancel") {
        const original = await schedule(draft, primary, firstDue);
        await checkCounts(primary);
        await checkDelivery(false);
        const {
          posts: [canceled],
        } = await json(
          await api.put(path, {
            data: { posts: [{ status: "draft", updated_at: original.updated_at }] },
          }),
          200,
          "Cancel the scheduled newsletter",
        );
        const returned = {
          ...articleFields,
          published_at: new Date(firstDue).toISOString(),
          status: "draft",
          newsletter: null,
          email: null,
          updated_at: canceled.updated_at,
        };
        expect(canceled).toMatchObject(returned);
        expect(await current()).toMatchObject(returned);
        await checkCounts(null);
        await checkDelivery(false);
        const former = await tick(firstDue, firstDue, 1);
        if (former) expect(former).toEqual([0]);
        expect(await current()).toMatchObject(returned);
        await checkCounts(null, changed && policy === "none");
        await checkDelivery(false);
        pending = canceled;
      }

      let scheduled = await schedule(pending, dispatch, move ? firstDue : due);
      if (move) {
        expect(scheduled.updated_at).toBeTruthy();
        await checkCounts(dispatch);
        await checkDelivery(false);
        // Ghost's clock is frozen. Give the edit a distinct second without firing a job.
        if (!worker) await tick(firstDue - 19 * minute, firstDue, 0);
        const published_at = new Date(due).toISOString();
        const {
          posts: [saved],
        } = await json(
          await api.put(path, {
            data: { posts: [{ published_at, updated_at: scheduled.updated_at }] },
          }),
          200,
          "Move only the deadline of the selected newsletter",
        );
        expect(saved).toMatchObject({
          ...selection(dispatch, due),
          status: "scheduled",
          email: null,
        });
        expect(Date.parse(saved.updated_at)).toBeGreaterThan(Date.parse(scheduled.updated_at));
        scheduled = saved;
      }
      const expected = selection(dispatch, due);
      if (scenario === "direct" && policy === "none") await setPolicy(policy);

      async function checkHistory(edition?: { id: string; revision: string }, replay = false) {
        if (!overlap && !restartable) return;
        if (worker) {
          assert(publishedRevisions, "Worker ticks require a published revision count");
          expect(await publishedRevisions(draft.id)).toEqual(edition ? [edition.revision] : []);
        }
        assert(editionIds, "Expected all editions for the post");
        const ids = await editionIds(draft.id);
        const observed = changed && replay ? [...ids, "duplicate-edition"] : ids;
        const label = restartable
          ? "Edition IDs for the restarted publication"
          : "Edition IDs after overlapping newsletter triggers";
        expect(observed, label).toEqual(edition ? [edition.id] : []);
      }

      async function observe(emailId?: string, failed = false) {
        const live = !!emailId;
        const status = failed ? "failed" : "submitted";
        await checkCounts(dispatch);
        const post = await current();
        expect(post).toMatchObject({
          ...expected,
          status: live ? "published" : "scheduled",
          email: live ? { id: emailId, subject: title, status, email_count: 2 } : null,
        });
        if (live) {
          const { emails } = await json(
            await api.get(emailPath + emailId + "/"),
            200,
            "Read the scheduled edition after publication",
          );
          expect(emails).toHaveLength(1);
          expect(emails[0]).toMatchObject({
            id: emailId,
            post_id: draft.id,
            newsletter_id: dispatch.id,
            recipient_filter: "all",
            status,
            email_count: 2,
            subject: title,
          });
          expect(await sending(api, emailId)).toMatchObject({
            status,
            progress: { completed: failed ? 1 : 2, total: 2 },
          });
        } else {
          expect(post.updated_at).toBe(scheduled.updated_at);
        }

        await checkDelivery(live, failed);
        return post.updated_at;
      }
      await observe();
      if (restartable) {
        assert(site.restart, "Expected a restartable publication");
        await checkHistory();
        await site.restart(draft.id, due);
        await observe();
        await checkHistory();
      }
      if (move) {
        const old = await tick(firstDue, firstDue, 1);
        if (old) expect(old).toEqual([0]);
        await observe();
      }
      if (scenario === "cancel") {
        const stale = await tick(firstDue + minute, firstDue, 1);
        if (stale) expect(stale).toEqual([0]);
        await observe();
      }

      const early = await tick(due - 7 * minute, due, 1);
      if (early) expect(early).toEqual([0]);
      // Ghost accepts a signed request within five minutes. Its timer
      // does not actually submit an early request at the one-minute mark.
      await tick(due - minute, due, worker ? 1 : 0);
      await observe();
      if (move) await provider.control(recipients.comped, "rejected");
      await checkHistory();
      const results = await tick(due, due, overlap ? 2 : 1);
      if (!worker) expect(results?.sort()).toEqual(overlap ? [0, 1] : [1]);
      const published = await current();
      assert(published.email?.id, "The scheduler creates the edition");
      const id = published.email.id;
      const revision = published.updated_at;
      expect(Date.parse(revision)).toBeGreaterThan(Date.parse(scheduled.updated_at));
      if (move) {
        await expect
          .poll(() => sending(api, id), { timeout: 15_000 })
          .toMatchObject({
            status: "failed",
            retryable: true,
            failed_during: "submitting",
            progress: { completed: 1, total: 2, estimated_seconds_remaining: null },
          });
        expect(await observe(id, true)).toBe(revision);
        await provider.control(recipients.comped, "accepted");
        const { emails } = await json(
          await api.put(emailPath + id + "/retry/"),
          200,
          "Owner retries the failed scheduled edition",
        );
        expect(emails[0]).toMatchObject({ id, status: "pending" });
      }
      await expect
        .poll(() => sending(api, id), { timeout: 15_000 })
        .toMatchObject({ status: "submitted", progress: { completed: 2, total: 2 } });
      expect(await observe(id)).toBe(revision);
      await checkHistory({ id, revision });
      const replay = await tick(due + minute, due, 1);
      if (replay) expect(replay).toEqual([0]);
      expect(await observe(id)).toBe(revision);
      await checkHistory({ id, revision }, true);
    },
    {
      port: restartable ? 37490 : 37480,
      acceptBulk: true,
      complimentaryTiers: true,
      controlClock: true,
      restartable,
    },
  );
}

for (const policy of ["all", "none"] as const) {
  test("Newsletter restart before the deadline with members_signup_access=" + policy, () =>
    timedNewsletter(policy, "restart"),
  );
  test("Overlapping newsletter triggers with members_signup_access=" + policy, () =>
    timedNewsletter(policy, "overlap"),
  );
  test("Scheduled newsletter with members_signup_access=" + policy, () =>
    timedNewsletter(policy, "direct"),
  );
  test("Cancel and reschedule a newsletter with members_signup_access=" + policy, () =>
    timedNewsletter(policy, "cancel"),
  );
  test("Move a newsletter deadline and retry a refusal with members_signup_access=" + policy, () =>
    timedNewsletter(policy, "move"),
  );
}
