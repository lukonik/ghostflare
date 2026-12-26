import type { APIResponse, Page } from "playwright";
import { assert, expect } from "vitest";
import { content } from "../database/test/content";
import { admin, worker, type MailPublication } from "./member-helpers";
import type { BulkAttempt } from "./staff-mail";

export const body = "The ferry will run on Sundays.";
const dispatch = "Dockside Dispatch";
export const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

export async function json(response: APIResponse, status = 200) {
  expect(response.status()).toBe(status);
  return response.json();
}

export async function capture(page: Page, output: string, scene: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `${output}/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

export async function preview(page: Page, id: string) {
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

export async function proofDraft(
  { page, mailUrl, editionIds, read }: MailPublication,
  title: string,
  viewers: Page[],
  authorId?: string,
) {
  const owner = page.request;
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
  const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
  assert(key, "Expected a publication key");
  assert(editionIds);
  const editions = editionIds;
  async function createDraft(title: string, document = lexical) {
    const [draft] = (
      await json(
        await owner.post(admin + "posts/", {
          data: {
            posts: [
              { title, lexical: document, authors: authorId ? [{ id: authorId }] : undefined },
            ],
          },
        }),
        201,
      )
    ).posts;
    const postPath = admin + "posts/" + draft.id + "/?include=email,newsletter&formats=lexical";
    const path = admin + "email_previews/posts/" + draft.id + "/";
    async function checkState(
      subject = draft.email_subject,
      updatedAt = draft.updated_at,
      savedTitle = title,
    ) {
      if (updatedAt === null) {
        expect((await owner.get(postPath)).status()).toBe(404);
      } else {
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
        ]).toEqual([draft.id, savedTitle, draft.slug, "draft", "public", updatedAt, null, subject]);
        expect(JSON.parse(post.lexical)).toEqual(JSON.parse(document));
      }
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
        expect(text.includes(body) || text.includes(title) || text.includes(savedTitle)).toBe(
          false,
        );
        if (subject) expect(text.includes(subject)).toBe(false);
      }
    }
    return { draft, path, checkState };
  }
  const initial = await createDraft(title);
  const provider = new URL("/bulk-mail/", mailUrl);

  let requests = 0;
  async function checkMail(
    recipients: string[],
    {
      subject = title,
      changeProof = true,
      browserPosts = recipients.length,
    }: { subject?: string; changeProof?: boolean; browserPosts?: number } = {},
  ) {
    expect(requests, "Preview POST count").toBe(browserPosts);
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
      const observed = { subject: message.subject };
      if (changeProof && import.meta.env.MODE === "changed" && subject !== title)
        observed.subject = "[TEST] " + title;
      expect(observed.subject, "Saved proof subject").toBe("[TEST] " + subject);
      expect(message.html.includes(body) && message.plaintext.includes(body)).toBe(true);
      expect(Boolean(message.emailId)).toBe(false);
      expect(message.testDelivery).toEqual({ openTracking: false, clickTracking: false });
    }
  }
  for (const viewer of viewers) {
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
  return { ...initial, primary, secondary, checkMail, createDraft };
}
