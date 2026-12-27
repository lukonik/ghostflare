import type { Page } from "playwright";
import { expect, test } from "vitest";
import {
  authorName,
  json,
  loadLocalComments,
  membersComments,
  readerName,
  thread,
} from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const messages = [
  "Which ferry?",
  "Take the first one.",
  "At eight?",
  "Yes, at eight.",
  "Which pier?",
  "The west pier.",
  "Thank you.",
];

async function seed(staff: Page, author: Page, reader: Page, width: number) {
  const response = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title: "Early ferry " + width, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(response, 201, "Publish the timetable")).posts;
  expect(post.visibility).toBe("public");
  const ids: string[] = [];
  const saved = [];
  for (const [i, text] of messages.entries()) {
    const sender = i % 2 ? reader : author;
    const data = {
      html: "<p>" + text + "</p>",
      parent_id: ids[0] ?? null,
      in_reply_to_id: i > 1 ? ids[i - 1] : null,
    };
    const result = await sender.request.post(membersComments, {
      data: { comments: [{ post_id: post.id, ...data }] },
    });
    const [comment] = (await json(result, 201, "Publish message " + i)).comments;
    const expected = {
      ...data,
      id: comment.id as string,
      member: { name: i % 2 ? readerName : authorName },
      status: "published",
    };
    expect(comment.id).toEqual(expect.any(String));
    expect(comment).toMatchObject(expected);
    ids.push(comment.id);
    saved.push(expected);
  }
  expect(new Set(ids).size).toBe(messages.length);
  return { post, ids, saved };
}

// Both entry paths can have the same fragment. Only direct visits mark the target.
async function seedDiscussion(staff: Page, author: Page, reader: Page) {
  const width = reader.viewportSize()!.width;
  const limit = width === 390 ? 3 : 4;
  const { post, ids, saved } = await seed(staff, author, reader, width);
  const article = new URL("/" + post.slug + "/", reader.url()).href;
  const hash = (i: number) => "#ghost-comments-" + ids[i];
  const root = thread(reader);
  const rows = root.getByTestId("animated-comment");
  const bodies = root.getByTestId("comment-content");
  const more = root.getByTestId("continue-thread-button");
  const back = root.getByTestId("back-to-parent");
  const full = root.getByTestId("see-full-discussion");

  const section = reader.locator(".gh-comments");
  const step = width === 390 ? 32 : 36;
  async function check(
    scene: string,
    fragment: string,
    view: "main" | "continued" | "linked" | "faded" = "main",
  ) {
    const focused = view !== "main";
    const start = focused ? limit : 0;
    const end = focused ? messages.length : limit + 1;
    await expect.poll(() => reader.url()).toBe(article + fragment);
    await expect.poll(() => root.getByTestId("count").innerText()).toBe("7 comments");
    await expect.poll(() => bodies.allInnerTexts()).toEqual(messages.slice(start, end));
    expect(await rows.count()).toBe(end - start);
    expect(await root.getByTestId("main-form").isVisible()).toBe(!focused);
    expect(await root.getByTestId("comments-sorting-form").isVisible()).toBe(!focused);
    expect(await more.isVisible()).toBe(!focused);
    expect(await back.isVisible()).toBe(focused);
    expect(await full.isVisible()).toBe(focused);
    if (focused) {
      expect(await back.innerText()).toBe("← Back");
      expect(await back.getAttribute("href")).toBe(hash(limit));
      expect(await full.innerText()).toBe("See full discussion");
      expect(await full.getAttribute("href")).toBe("#ghost-comments");
    } else {
      expect(await more.innerText()).toBe("Read more replies ›");
      const href = await more.getAttribute("href");
      expect
        .soft(
          changed && scene === "open" ? hash(limit) : href,
          "Continue at the first hidden reply at " + width + "px",
        )
        .toBe(hash(limit + 1));
    }
    await expect
      .poll(() =>
        rows.evaluateAll((items) => items.every((row) => getComputedStyle(row).opacity === "1")),
      )
      .toBe(true);
    const origin = (await rows.first().boundingBox())!;
    for (let i = start; i < end; i++) {
      const row = rows.nth(i - start);
      expect(await bodies.nth(i - start).isVisible()).toBe(true);
      expect((await row.boundingBox())!.x - origin.x).toBe((i - start) * step);
      expect(await row.locator('a[href="' + hash(i) + '"]').isVisible()).toBe(true);
      expect(await row.getByTestId("animated-comment").count()).toBe(end - i - 1);
    }
    if (view === "continued" || scene === "full") {
      await expect.poll(async () => Math.abs((await section.boundingBox())!.y)).toBeLessThan(1);
    }
    if (scene === "parent" || scene === "direct-parent") await checkLanding(reader, bodies.last());
    if (!focused) {
      const link = (await more.boundingBox())!;
      expect(link.x - origin.x).toBe((limit + 1) * step);
      expect(link.height).toBe(40);
    }
    if (view === "linked" || view === "faded") {
      const linked = bodies.nth(5 - start);
      await checkLanding(reader, linked);
      expect(await linked.locator("mark").count()).toBe(view === "linked" ? 1 : 0);
    }
    const marks = root.locator("mark");
    if (view === "linked") {
      const observed = await marks.allInnerTexts();
      if (changed) observed[0] = messages[limit]!;
      expect
        .soft(observed, "Mark only the fifth reply on " + scene + " at " + width + "px")
        .toEqual([messages[5]]);
    } else {
      expect(await marks.count()).toBe(0);
    }
    if (scene === "open") await more.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (scene === "history") {
      // The desktop article ends at the footer, so Chrome clamps the previous
      // position to the shorter focused page. The phone has related reading below.
      const expectedTop = width === 390 ? -313 : -65;
      await expect
        .poll(async () => Math.abs((await section.boundingBox())!.y - expectedTop), {
          message: "Restore the article position after browser Back",
        })
        .toBeLessThan(3);
    }
    if (!changed) {
      await reader.mouse.move(0, 0);
      await reader.screenshot({
        animations: view === "linked" ? "allow" : "disabled",
        path: "test-results/deep-replies/" + target + "-" + scene + "-" + width + ".png",
      });
    }
  }

  async function verifySaved() {
    const fresh = await json(
      await author.request.get(membersComments + "post/" + post.id + "/"),
      200,
      "Reread the question and every reply",
    );
    expect(fresh.comments).toMatchObject([{ ...saved[0], replies: saved.slice(1) }]);
  }
  return { article, hash, check, more, back, full, verifySaved, limit };
}

test("Follow a chain of replies and return to the discussion", async () => {
  await withReplyReaders(2860, async (staff, author, reader, _authorId, openViewer) => {
    const { article, hash, check, more, back, full, verifySaved, limit } = await seedDiscussion(
      staff,
      author,
      reader,
    );
    await reader.goto(article);
    await check("open", "");
    await more.click();
    await check("focused", hash(limit + 1), "continued");
    await reader.goBack();
    await check("history", "");
    await more.click();
    await check("again", hash(limit + 1), "continued");
    await back.click();
    await check("parent", hash(limit));
    await more.click();
    await check("reopened", hash(limit + 1), "continued");
    await full.click();
    await check("full", "#ghost-comments");

    await verifySaved();

    // Hiding the composer in a focused thread must not leave guest actions
    // pointing at a hidden sign-up button. Portal behavior is a separate check.
    const guest = await openViewer();
    await loadLocalComments(guest, process.env.PARITY_COMMENTS_BUNDLE);
    await guest.setViewportSize(reader.viewportSize()!);
    await guest.goto(article);
    const discussion = thread(guest);
    await discussion.getByTestId("continue-thread-button").click();
    await discussion.getByTestId("back-to-parent").waitFor();
    expect(await discussion.getByTestId("signup-button").isVisible()).toBe(false);
    await discussion.getByTestId("reply-button").last().click();
    const prompt = worker ? discussion : guest.frameLocator('iframe[title="ctaPopup"]');
    const signup = prompt.getByTestId("signup-button");
    await expect
      .poll(() => signup.isVisible(), { message: "Guest Reply offers sign-up" })
      .toBe(true);
    expect(await signup.innerText()).toBe("Sign up now");
    if (worker) expect(await signup.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await prompt.getByTestId("signin-button").isVisible()).toBe(true);
    expect(await discussion.getByTestId("reply-form").count()).toBe(0);
    expect(guest.url()).toBe(article + hash(limit + 1));
  });
});

test("Open a direct link to the fifth reply, reload and return to its parent", async () => {
  await withReplyReaders(2862, async (staff, author, reader) => {
    const { article, hash, check, back, verifySaved, limit } = await seedDiscussion(
      staff,
      author,
      reader,
    );
    const mark = thread(reader).locator("mark");
    const fragment = hash(5);
    for (const scene of ["direct", "reload"]) {
      const response =
        scene === "direct" ? await reader.goto(article + fragment) : await reader.reload();
      expect(response?.status()).toBe(200);
      await mark.first().waitFor({ timeout: 8000 });
      await check(scene, fragment, "linked");
      await mark.first().waitFor({ state: "hidden", timeout: 7000 });
      await check(scene + "-faded", fragment, "faded");
    }
    await back.click();
    await check("direct-parent", hash(limit));
    await verifySaved();
  });
});
