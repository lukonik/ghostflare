import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import type { BulkAttempt } from "../staff-mail";

const changed = import.meta.env.MODE === "changed";
const recipient = "proofreader@example.test";
const subscriber = "dockside@example.test";
const title = "Autumn sailing dates";
const body = "The ferry will run on Sundays.";
const greeting = "For %%{email}%%.";
const link = "https://example.test/schedule?day=sunday#pier";
const label = "Sunday timetable";

async function json(response: APIResponse, status = 200) {
  expect(response.status()).toBe(status);
  return response.json();
}

function draftContent() {
  const { root } = JSON.parse(content(body + " " + greeting).lexical);
  const paragraph = root.children[0];
  paragraph.children.push({
    type: "link",
    version: 1,
    url: link,
    children: [{ ...paragraph.children[0], text: label }],
  });
  return JSON.stringify({ root });
}

test("Staff send individual draft proofs without publishing or mailing the list", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer, origin, editionIds, read }) => {
      const owner = page.request;
      expect(
        (
          await owner.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);
      const staff = await openViewer();
      const writer = await inviteAuthor(page, staff, mailUrl, origin);
      const { roles }: { roles: { name: string; id: string }[] } = await json(
        await owner.get(admin + "roles/"),
      );
      const [newsletter] = (await json(await owner.get(admin + "newsletters/"))).newsletters;
      const [member] = (
        await json(
          await owner.post(admin + "members/", {
            data: { members: [{ email: subscriber, newsletters: [{ id: newsletter.id }] }] },
          }),
          201,
        )
      ).members;
      const lexical = draftContent();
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
        ]).toEqual([draft.id, title, draft.slug, "draft", "public", draft.updated_at, null]);
        expect(JSON.parse(post.lexical)).toEqual(JSON.parse(lexical));
        expect(await editions(draft.id)).toEqual([]);
        const { meta } = await json(await owner.get(admin + "members/?limit=all"));
        expect(meta.pagination.total).toBe(1);
        const [saved] = (await json(await owner.get(admin + "members/" + member.id + "/"))).members;
        expect(saved.status).toBe("free");
        const [list] = (
          await json(
            await owner.get(admin + "newsletters/?include=count.active_members,count.posts"),
          )
        ).newsletters;
        expect(list.id).toBe(newsletter.id);
        expect(list.count).toMatchObject({ active_members: 1, posts: 0 });
        expect(saved.newsletters.map(({ id }: { id: string }) => id)).toEqual([newsletter.id]);
        const slug = "/" + draft.slug + "/";
        for (const url of [slug, "/ghost/api/content/posts/slug" + slug + "?key=" + key]) {
          const response = await read(url);
          expect(response.status).toBe(404);
          const text = await response.text();
          expect(text.includes(body) || text.includes(title)).toBe(false);
        }
      }
      const provider = new URL("/bulk-mail/", mailUrl);
      async function checkMail(count: number) {
        const raw = await fetch(provider);
        expect(raw.status).toBe(200);
        const requests = await raw.json();
        expect(requests, "Provider request count").toBe(count);
        const captured = await fetch(new URL("attempts/", provider));
        expect(captured.status).toBe(200);
        const { attempts, waiting }: { attempts: BulkAttempt[]; waiting: string[] } =
          await captured.json();
        expect(waiting.length).toBe(0);
        expect(attempts.length).toBe(count);
        if (!count) return;
        const message = attempts[count - 1];
        expect(message.to === recipient && message.outcome === "accepted").toBe(true);
        const paragraph = body + " For " + recipient + ".";
        expect(message.subject === "[TEST] " + title, "Test subject").toBe(true);
        expect(Boolean(message.emailId)).toBe(false);
        expect(message.testDelivery).toEqual({ openTracking: false, clickTracking: false });
        const id = message.messageId;
        assert(
          id && id.trim() && id !== "null" && !id.includes("%recipient."),
          "Expected a message identity",
        );
        const pattern = worker
          ? /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
          : /^<[a-f0-9-]{36}\.[a-f0-9]{32}@[^<>\s]+>$/;
        expect(pattern.test(id), "Rendered per-recipient message identity").toBe(true);
        const identities = attempts.map((attempt) => attempt.messageId);
        if (changed && count === 2) identities[1] = identities[0];
        expect(new Set(identities).size, "Distinct test message identities").toBe(count);
        const direct = await page.evaluate(
          ({ html, label, link, paragraph }) => {
            const doc = new DOMParser().parseFromString(html, "text/html");
            const links = Array.from(doc.links).filter((a) => a.textContent?.trim() === label);
            // A hidden preheader can duplicate the whole greeting. Require
            // the personalized text in the paragraph containing the link.
            return (
              links.length === 1 &&
              !!links[0].closest('[data-testid="email-preview-content"]') &&
              links[0].closest("p")?.textContent?.includes(paragraph) &&
              links[0].getAttribute("href") === link
            );
          },
          { html: message.html, label, link, paragraph },
        );
        expect(direct, "HTML paragraph includes greeting and direct link").toBe(true);
        expect(
          message.plaintext.includes(paragraph) &&
            message.plaintext.includes(label + " [" + link + "]"),
          "Plaintext includes greeting and direct link",
        ).toBe(true);
      }

      async function reject(
        api: APIRequestContext,
        data: object,
        status: number,
        message: string,
        attempts = 0,
      ) {
        const result = await json(await api.post(path, { data }), status);
        const type =
          status === 403
            ? "NoPermissionError"
            : status === 429
              ? "TooManyRequestsError"
              : "ValidationError";
        expect(result).toEqual({
          errors: [
            {
              type,
              message,
              id: expect.stringMatching(/^[a-f0-9-]{36}$/),
              context: null,
              code: null,
              details: null,
              property: null,
              help: null,
              ghostErrorCode: null,
            },
          ],
        });
        await checkMail(attempts);
      }
      await checkState();
      for (const data of [{}, { emails: [] }])
        await reject(owner, data, 422, "No emails provided.");
      await reject(
        owner,
        { emails: [recipient, "other@example.test"] },
        422,
        "Too many emails provided. Maximum of 1 test email can be sent at once.",
      );
      const target = { emails: [recipient] };
      await reject(
        owner,
        { ...target, member_status: "other" },
        422,
        "member_status must be 'free' or 'paid'.",
      );
      async function assign(name: string) {
        const role = roles.find((role) => role.name === name);
        assert(role);
        await json(
          await owner.put(admin + "users/" + writer.id + "/", {
            data: { users: [{ roles: [{ id: role.id }] }] },
          }),
        );
        const [profile] = (await json(await staff.request.get(admin + "users/me/?include=roles")))
          .users;
        expect(profile.roles[0].name).toBe(name);
      }
      for (const name of ["Author", "Contributor"]) {
        if (name !== "Author") await assign(name);
        await reject(
          staff.request,
          target,
          403,
          "You do not have permission to send_test_email email_previews",
        );
      }
      await checkState();
      let count = 0;
      for (const role of ["Owner", "Owner", "Editor", "Super Editor", "Administrator"]) {
        if (role !== "Owner") await assign(role);
        const api = role === "Owner" ? owner : staff.request;
        const result = await api.post(path, { data: target });
        expect(result.status(), role).toBe(204);
        expect((await result.body()).length).toBe(0);
        await checkMail(++count);
        await checkState();
      }
      // All POST attempts share the site's budget, even invalid and
      // forbidden ones. The eleventh opens a wait. Reading is independent.
      await reject(owner, target, 429, "Only 10 test emails can be sent per hour", count);
      const { email_previews } = await json(await owner.get(path));
      expect(email_previews[0].subject === title).toBe(true);
      await checkState();
      await checkMail(count);
    },
    { port: 37520, controlClock: true, bulkMail: true, acceptBulk: true },
  );
});
