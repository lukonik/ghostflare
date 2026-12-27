import type { Page } from "playwright";
import { expect, test } from "vitest";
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
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const missing = "dead00000000000000000000";
const message = "The linked comment is no longer available.";
const leaf = "Use the temporary landing at Pier Nine.";
type State = "missing" | "hidden" | "restored" | "deleted";

async function visit(page: Page, viewer: "guest" | "subscriber", address: string, state: State) {
  const { width, height } = page.viewportSize()!;
  const root = thread(page);
  const notice = root.getByText(message, { exact: true });
  const intro = root.getByTestId(viewer === "guest" ? "cta-box" : "main-form");
  const bodies = root.getByTestId("comment-content");
  const marks = bodies.locator("mark");
  const restored = state === "restored";
  const id = new URL(address).hash.slice("#ghost-comments-".length);
  const direct = await page.request.get(membersComments + id + "/");
  const data = await json(direct, state === "missing" ? 404 : 200, "Read the linked comment");
  expect(JSON.stringify(data).includes(leaf)).toBe(restored);
  if (state !== "missing") {
    expect(data.comments[0]).toMatchObject({
      id,
      status: restored ? "published" : state,
      html: restored ? "<p>" + leaf + "</p>" : null,
    });
  }
  await page.goto("about:blank");
  for (const action of ["open", "reload"]) {
    const response = action === "open" ? await page.goto(address) : await page.reload();
    expect(response?.status()).toBe(200);
    if (!restored) expect((await response!.text()).includes(leaf)).toBe(false);
    await intro.waitFor({ timeout: 8000 });
    await expect.poll(() => bodies.allInnerTexts()).toEqual(restored ? [leaf, opener] : [opener]);
    await expect
      .poll(() => root.getByTestId("count").innerText())
      .toBe(restored ? "2 comments" : "1 comment");
    if (restored) await marks.first().waitFor({ timeout: 5000 });
    else await notice.waitFor({ timeout: 5000 });
    const visible = await notice.isVisible();
    expect(changed ? !visible : visible, "Unavailable links show the notice").toBe(!restored);
    expect(await notice.count()).toBe(restored ? 0 : 1);

    // Measure in the article viewport, including the offset of Ghost's iframe.
    // Observe two settled positions without scrolling to arrange the capture.
    const discussion = page.locator(".gh-comments");
    const destination = restored ? bodies.first() : discussion;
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
            ? Math.abs(box.y + (restored ? box.height / 2 : 76) - height / 2)
            : Infinity;
        },
        { timeout: 4000, message: "Land on the discussion or the restored comment" },
      )
      .toBeLessThan(restored ? 6 : 1);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    // Wait for the rows to finish fading in without advancing the highlight timer.
    await expect
      .poll(() =>
        root
          .getByTestId("animated-comment")
          .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).opacity)),
      )
      .toEqual(restored ? ["1", "1"] : ["1"]);
    expect(page.url()).toBe(address);
    expect(await marks.allInnerTexts()).toEqual(restored ? [leaf] : []);
    const question = await bodies.last().boundingBox();
    expect(question && question.y >= 0 && question.y + question.height <= height).toBe(true);
    if (!restored) {
      const banner = await notice.boundingBox();
      const form = await (
        viewer === "guest" ? intro : intro.getByTestId("form-editor")
      ).boundingBox();
      expect(banner?.height).toBe(47);
      expect(banner?.width).toBe(width === 390 ? 341 : 720);
      expect(form!.y - banner!.y - banner!.height).toBeCloseTo(viewer === "guest" ? 24 : 26);
      expect(banner!.y - (await discussion.boundingBox())!.y).toBeCloseTo(width === 390 ? 61 : 64);
      expect(
        await notice.evaluate((el) => {
          const style = getComputedStyle(el);
          return [
            style.backgroundColor,
            style.color,
            style.border,
            style.borderRadius,
            style.fontSize,
            style.lineHeight,
            style.padding,
          ];
        }),
      ).toEqual([
        "rgb(255, 251, 235)",
        "rgb(120, 53, 15)",
        "1px solid rgb(253, 230, 138)",
        "8px",
        "14px",
        "21px",
        "12px 16px",
      ]);
      expect((await discussion.innerHTML()).includes(leaf)).toBe(false);
      expect(await root.getByText(leaf, { exact: true }).count()).toBe(0);
    }
    if (!changed)
      await page.screenshot({
        path: `test-results/unavailable-comment/${target}-${viewer}-${state}-${action}-${width}.png`,
      });
    if (restored) await marks.first().waitFor({ state: "hidden", timeout: 5000 });
  }
  if (state === "missing") {
    // After the untouched arrival and reload, read farther down and reload again.
    // A discussion still in view should not be pulled back up to the first notice.
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 150);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before + 150);
    await page.reload();
    await notice.waitFor({ timeout: 5000 });
    // Allow the 500ms resize fallback and any resulting smooth scroll to finish.
    await page.waitForTimeout(1300);
    const after = await page.evaluate(() => window.scrollY);
    expect(page.url()).toBe(address);
    expect(
      Math.abs(after - before - 150),
      "Keep the reader's position inside the discussion",
    ).toBeLessThan(2);
  }
}

test(
  "Unavailable comment links lead to the discussion and restored links to the comment",
  { timeout: 180_000 },
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, origin, openViewer, mailUrl }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        await setMode(staff, "all");
        const author = await openViewer();
        const reader = await openViewer();
        const guest = await openViewer();
        await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
        await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
        for (const page of [guest, reader]) await loadLocalComments(page, bundle);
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
          async function write(text: string) {
            const html = "<p>" + text + "</p>";
            const [saved] = (
              await json(
                await author.request.post(membersComments, {
                  data: { comments: [{ post_id: post.id, html }] },
                }),
                201,
                "Write a separate comment",
              )
            ).comments;
            expect(saved).toMatchObject({
              id: expect.any(String),
              html,
              status: "published",
              parent_id: null,
            });
            return saved.id as string;
          }
          const question = await write(opener);
          let id = "";
          const link = origin + "/" + post.slug + "/#ghost-comments-";
          for (const state of ["missing", "hidden", "restored", "deleted"] as const) {
            if (state === "hidden") id = await write(leaf);
            if (state !== "missing") {
              const status = state === "restored" ? "published" : state;
              const [actor, path] =
                state === "deleted" ? [author, membersComments] : [staff, adminComments];
              const result = await actor.request.put(path + id + "/", {
                data: { comments: [{ status }] },
              });
              expect(
                (await json(result, 200, "Change comment visibility")).comments[0],
              ).toMatchObject({ id, status });
            }
            for (const [viewer, page] of [
              ["guest", guest],
              ["subscriber", reader],
            ] as const) {
              await page.setViewportSize(viewport);
              const listing = await json(
                await page.request.get(membersComments + "post/" + post.id + "/"),
                200,
                "Read the discussion",
              );
              expect(JSON.stringify(listing).includes(leaf)).toBe(state === "restored");
              expect(listing.comments).toContainEqual(
                expect.objectContaining({ id: question, html: "<p>" + opener + "</p>" }),
              );
              await visit(page, viewer, link + (state === "missing" ? missing : id), state);
            }
          }
        }
      },
      { port: 2820 },
    );
  },
);
