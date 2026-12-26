import type { APIRequestContext, APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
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

test("Immediate Admin newsletter delivery reaches existing subscribers under Nobody", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer }) => {
      const api = page.request;
      await signIn(api, password);
      const viewer = await openViewer();
      const provider = mailbox(mailUrl);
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
        const article = await viewer.request.get("/" + post.slug + "/");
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
        await json(
          await api.put(settings, { data: { settings: [{ key, value }] } }),
          200,
          "Set subscription policy",
        );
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
