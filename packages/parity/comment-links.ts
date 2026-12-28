import type { Locator, Page } from "playwright";
import { expect } from "vitest";
import {
  adminComments,
  authorName,
  json,
  loadLocalComments,
  membersComments,
  opener,
  readerEmail,
  readerName,
  setMode,
  signInReader,
  staffLogin,
  thread,
} from "./comment-fixture";
import { fixture } from "./fixture";
import { admin, withMemberPublication } from "./member-helpers";
import { viewports } from "./newsletter-editor-helpers";
import { singlePostFixture } from "./publication";

export type CommentState = "published" | "hidden" | "restored" | "deleted";

interface LinkFixture {
  postId: string;
  readerId: string;
  link: string;
  question: string;
  readers: readonly [readonly ["guest", Page], readonly ["subscriber", Page]];
  write: (text: string, parent?: string, replyTo?: string) => Promise<string>;
  moderate: (id: string, state: Exclude<CommentState, "published">) => Promise<void>;
}

export async function withCommentLinks(
  port: number,
  run: (site: LinkFixture) => Promise<void>,
  questioner: "author" | "reader" = "author",
) {
  await withMemberPublication(
    async ({ page: staff, password, origin, openViewer, mailUrl }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      await setMode(staff, "all");
      const author = await openViewer();
      const reader = await openViewer();
      const guest = await openViewer();
      await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      const readerId = await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
      for (const page of [guest, reader])
        await loadLocalComments(page, process.env.PARITY_COMMENTS_BUNDLE);
      for (const viewport of viewports) {
        const [post] = (
          await json(
            await staff.request.post(admin + "posts/", {
              data: {
                posts: [
                  {
                    title: "Landing changes " + viewport.width,
                    html: fixture.html.repeat(32),
                    status: "published",
                  },
                ],
              },
              params: { source: "html" },
            }),
            201,
            "Publish a tall article",
          )
        ).posts;
        expect(post.visibility).toBe("public");
        const authors = new Map<string, Page>();
        async function writeAs(actor: Page, text: string, parent?: string, replyTo?: string) {
          const html = "<p>" + text + "</p>";
          const [saved] = (
            await json(
              await actor.request.post(membersComments, {
                data: {
                  comments: [
                    { post_id: post.id, html, parent_id: parent, in_reply_to_id: replyTo },
                  ],
                },
              }),
              201,
              "Write a comment",
            )
          ).comments;
          expect(saved).toMatchObject({
            id: expect.any(String),
            html,
            status: "published",
            parent_id: parent ?? null,
            in_reply_to_id: replyTo ?? null,
          });
          authors.set(saved.id, actor);
          return saved.id as string;
        }
        const question = await writeAs(questioner === "reader" ? reader : author, opener);

        const link = origin + "/" + post.slug + "/#ghost-comments-";
        for (const page of [guest, reader]) await page.setViewportSize(viewport);
        await run({
          postId: post.id,
          readerId,
          link,
          question,
          write: (text, parent, replyTo) =>
            writeAs(parent && !replyTo ? reader : author, text, parent, replyTo),
          readers: [
            ["guest", guest],
            ["subscriber", reader],
          ],
          async moderate(id, state) {
            const status = state === "restored" ? "published" : state;
            const [actor, path] =
              state === "deleted" ? [authors.get(id)!, membersComments] : [staff, adminComments];
            const result = await actor.request.put(path + id + "/", {
              data: { comments: [{ status }] },
            });
            expect(
              (await json(result, 200, "Change comment visibility")).comments[0],
            ).toMatchObject({ id, status });
          },
        });
      }
    },
    { port },
  );
}

export async function bodyOpacities(page: Page) {
  return thread(page)
    .getByTestId("comment-content")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        let value = 1;
        for (let el: Element | null = node; el; el = el.parentElement)
          value *= Number(getComputedStyle(el).opacity);
        return value;
      }),
    );
}

export function rowActions(rows: Locator) {
  // A nested response owns its own buttons, even inside a placeholder's subtree.
  return rows.evaluateAll((items) =>
    items.map((row) =>
      Array.from(row.querySelectorAll("button"))
        .filter((button) => button.closest('[data-testid="animated-comment"]') === row)
        .map(
          (button) =>
            button.dataset.testid ?? button.closest("[data-testid]")?.getAttribute("data-testid"),
        ),
    ),
  );
}

export async function checkLanding(page: Page, paragraph?: Locator) {
  // Measure in the article viewport, including the offset of Ghost's iframe.
  // Observe two settled positions without scrolling to arrange the capture.
  const height = page.viewportSize()!.height;
  const destination = paragraph ?? page.locator(".gh-comments");
  let previousY: number | undefined;
  await expect
    .poll(
      async () => {
        const box = await destination.boundingBox();
        const settled = box && box.y === previousY;
        previousY = box?.y;
        // Ghost centers the 152px loading box for unavailable links. On restoration
        // it centers the whole comment, slightly above or below its paragraph.
        return settled
          ? Math.abs(box.y + (paragraph ? box.height / 2 : 76) - height / 2)
          : Infinity;
      },
      { timeout: 4000, message: "Land on the discussion or the linked comment" },
    )
    .toBeLessThan(paragraph ? 6 : 1);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}
