import type { APIResponse, Locator, Page, Request } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  checkCommentInput,
  commentInputState,
  json,
  loadLocalComments,
  membersComments,
  readerEmail,
  readerName,
  setMode,
  thread,
} from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { portalRoot, routeAssets } from "../portal-fixture";
import { withReplyReaders } from "../reply-comparison";
import { checkDiscussionReads } from "../submit-question";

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

async function seed(
  staff: Page,
  author: Page,
  reader: Page,
  suffix: number | string,
  chain = messages,
) {
  const response = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title: "Early ferry " + suffix, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(response, 201, "Publish the timetable")).posts;
  expect(post.visibility).toBe("public");
  const ids: string[] = [];
  const saved = [];
  for (const [i, text] of chain.entries()) {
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
  expect(new Set(ids).size).toBe(chain.length);
  return { post, ids, saved };
}

// Both entry paths can have the same fragment. Only direct visits mark the target.
async function seedDiscussion(staff: Page, author: Page, reader: Page, chain = messages) {
  const width = reader.viewportSize()!.width;
  const limit = width === 390 ? 3 : 4;
  const { post, ids, saved } = await seed(staff, author, reader, width, chain);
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
  async function waitForFade() {
    await expect
      .poll(() =>
        rows.evaluateAll((items) => items.every((row) => getComputedStyle(row).opacity === "1")),
      )
      .toBe(true);
  }
  async function checkLevels(start: number, end: number, texts = chain) {
    await expect.poll(() => bodies.allInnerTexts()).toEqual(texts.slice(start, end));
    expect(await rows.count()).toBe(end - start);
    await waitForFade();
    const origin = (await rows.first().boundingBox())!;
    for (let i = start; i < end; i++) {
      const row = rows.nth(i - start);
      expect(await bodies.nth(i - start).isVisible()).toBe(true);
      expect((await row.boundingBox())!.x - origin.x).toBe((i - start) * step);
      expect(await row.locator('a[href="' + hash(i) + '"]').isVisible()).toBe(true);
      expect(await row.getByTestId("animated-comment").count()).toBe(end - i - 1);
    }
    return origin;
  }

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
    const origin = await checkLevels(start, end);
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
  return {
    article,
    hash,
    ids,
    check,
    more,
    back,
    full,
    verifySaved,
    limit,
    post,
    saved,
    checkLevels,
    waitForFade,
  };
}

test("Follow a chain of replies and return to the discussion", async () => {
  await withReplyReaders(2860, async (staff, author, reader) => {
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

type Audience = "guest" | "paid-guest" | "paid-free";

async function checkPrompt(page: Page, box: Locator, close: Locator, audience: Audience) {
  const phone = page.viewportSize()!.width === 390;
  const free = audience === "paid-free";
  const membership = audience === "guest" ? "member" : "paid member";
  const height = free ? 212.5 : 235;
  // The phone panel reserves 40px above the centered invitation.
  const top = phone ? (page.viewportSize()!.height + 40 - height) / 2 : 64;
  const heading = box.getByRole("heading", { name: "Join the discussion", exact: true });
  const signup = box.getByTestId("signup-button");
  const signin = box.getByTestId("signin-button");
  await heading.waitFor({ timeout: 5000 });
  await expect.poll(async () => (await heading.boundingBox())?.y).toBe(top + 24);
  expect(await heading.evaluate((el) => getComputedStyle(el).fontWeight)).toBe(
    free ? "700" : "600",
  );
  const text = "Become a " + membership + " of " + fixture.site + " to start commenting.";
  expect(await box.getByText(text, { exact: true }).isVisible()).toBe(true);
  expect(await box.getByText(/Already a member\?/).isVisible()).toBe(!free);
  expect(await box.getByRole("button").allTextContents()).toEqual(
    free ? ["Upgrade now"] : ["Sign up now", "Sign in"],
  );
  expect(await signup.isVisible()).toBe(true);
  expect(await signin.isVisible()).toBe(!free);
  expect(await box.boundingBox()).toMatchObject(
    phone ? { x: 28, y: top, width: 334, height } : { x: 422, y: top, width: 436, height },
  );
  expect(await close.boundingBox()).toEqual({
    x: phone ? 346 : 838,
    y: phone ? 20 : 68,
    width: 20,
    height: 20,
  });
}

function observeInvitation(page: Page, folder: string, limit: number, focusUrl: string) {
  const discussion = thread(page);
  const popup = worker ? page.getByRole("dialog") : page.frameLocator('iframe[title="ctaPopup"]');
  const box = popup.getByTestId("cta-box");
  const close = worker
    ? popup.getByRole("button", { name: "Close" })
    : popup.getByRole("button", { name: "", exact: true });
  const writes: string[] = [];
  function observe(request: Request) {
    if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith(membersComments))
      writes.push(request.method());
  }
  page.on("request", observe);
  async function checkDiscussion() {
    expect(page.url()).toBe(focusUrl);
    expect(await discussion.getByTestId("count").innerText()).toBe("7 comments");
    expect(await discussion.getByTestId("comment-content").allInnerTexts()).toEqual(
      messages.slice(limit),
    );
    expect(await discussion.getByTestId("comment-content").last().isVisible()).toBe(true);
    expect(Math.abs((await page.locator(".gh-comments").boundingBox())!.y)).toBeLessThan(1);
    expect(await discussion.getByTestId("back-to-parent").isVisible()).toBe(true);
    expect(await discussion.getByTestId("see-full-discussion").isVisible()).toBe(true);
    expect(await discussion.getByTestId("reply-form").count()).toBe(0);
    expect(await discussion.getByTestId("cta-box").first().isVisible()).toBe(false);
    expect(await discussion.locator("mark").count()).toBe(0);
    expect(writes).toEqual([]);
  }
  async function capture(scene: string) {
    if (changed) return;
    await page.mouse.move(0, 0);
    await page.screenshot({
      animations: "disabled",
      path:
        "test-results/" +
        folder +
        "-actions/" +
        target +
        "-" +
        scene +
        "-" +
        page.viewportSize()!.width +
        ".png",
    });
  }
  return {
    discussion,
    box,
    close,
    checkDiscussion,
    capture,
    writes,
    stop: () => page.off("request", observe),
  };
}

// Exercise the pinned CTA and reply-signin-redirect cases with a real thread and Portal.
test.each([
  {
    audience: "guest",
    title: "A guest can dismiss the invitation or ask Portal to return to the last answer",
    port: 2864,
  },
  {
    audience: "paid-guest",
    title: "Paid-only actions invite a guest to sign in for the selected answer",
    port: 2866,
  },
  { audience: "paid-free", title: "Paid-only actions invite a free member to upgrade", port: 2868 },
] as const)("$title", { timeout: 150_000 }, async ({ audience, port }) => {
  const free = audience === "paid-free";
  let viewer: Page | undefined;
  await withReplyReaders(port, async (staff, author, reader, _authorId, openViewer) => {
    const { article, hash, ids, limit, verifySaved } = await seedDiscussion(staff, author, reader);
    if (audience !== "guest") await setMode(staff, "paid");
    const viewport = reader.viewportSize()!;
    if (!viewer) {
      viewer = free ? reader : await openViewer();
      if (!free) await loadLocalComments(viewer, process.env.PARITY_COMMENTS_BUNDLE);
      await routeAssets(viewer);
    }
    const page = viewer;
    await page.setViewportSize(viewport);
    await identity(page, free, readerEmail);
    const focusUrl = article + hash(limit + 1);
    const { discussion, box, close, checkDiscussion, capture, stop, writes } = observeInvitation(
      page,
      audience,
      limit,
      focusUrl,
    );
    const actions = ["Reply", "Like", "Dislike"];
    if (audience === "guest") actions.push("Switch reply", "Inline");
    for (const action of actions) {
      await page.goto("about:blank");
      expect((await page.goto(article))?.status()).toBe(200);
      const inline = discussion.getByTestId("cta-box").first();
      await inline.waitFor();
      if (action === "Inline") {
        await inline.getByTestId("signin-button").click();
      } else {
        await discussion.getByTestId("continue-thread-button").click();
        await discussion.getByTestId("back-to-parent").waitFor();
        await expect
          .poll(async () => Math.abs((await page.locator(".gh-comments").boundingBox())!.y))
          .toBeLessThan(1);
        const answer = discussion.getByTestId("animated-comment").last();
        expect(await answer.getByTestId("comment-content").innerText()).toBe(messages[6]);
        const trigger = answer.getByRole("button", {
          name: action === "Switch reply" ? "Reply" : action,
          exact: true,
        });
        const focused = () => trigger.evaluate((el) => el === document.activeElement);
        await checkDiscussion();
        const steps = action === "Switch reply" ? ["portal"] : ["escape", "close", "portal"];
        for (const step of steps) {
          await trigger.click();
          await checkPrompt(page, box, close, audience);
          expect(await focused()).toBe(true);
          await checkDiscussion();
          if (step === "portal") {
            if (action === "Switch reply") {
              // Focus is still in the thread. Activate the previous Reply without
              // closing the first prompt and check which answer reaches Portal.
              for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+Tab");
              const prior = discussion.getByTestId("reply-button").nth(-2);
              expect(await prior.evaluate((el) => el === document.activeElement)).toBe(true);
              await page.keyboard.press("Enter");
              await checkPrompt(page, box, close, audience);
              await checkDiscussion();
            }
            await box.getByTestId(free ? "signup-button" : "signin-button").click();
            break;
          }
          if (step === "escape") {
            await capture(action);
            await page.keyboard.press("Escape");
          } else await close.click();
          await box.waitFor({ state: "hidden", timeout: 5000 });
          if (step === "escape") expect(await focused()).toBe(true);
          else
            expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
          await checkDiscussion();
          if (action === "Reply") await capture(step);
        }
      }
      const portal = portalRoot(page);
      if (free) {
        await portal.getByText("Choose a plan", { exact: true }).waitFor({ timeout: 6000 });
        await portal.getByText("Sorry, no paid plans are available.", { exact: true }).waitFor();
      } else {
        await portal.getByRole("textbox", { name: /^Email/ }).waitFor({ timeout: 6000 });
        expect(
          await portal.getByRole("button", { name: "Continue", exact: true }).isVisible(),
        ).toBe(true);
      }
      const url = new URL(page.url());
      expect(url.pathname).toBe(worker ? "/members/portal/" : new URL(article).pathname);
      const signin = "#/portal/signin";
      const redirect = (url: string) => signin + "?redirect=" + encodeURIComponent(url);
      const selected = action === "Switch reply" ? 5 : 6;
      const expected = free
        ? "#/portal/account/plans"
        : action === "Inline"
          ? signin
          : redirect(article + hash(selected));
      const observed =
        changed && action !== "Inline"
          ? free
            ? "#/portal/signup"
            : redirect(action === "Switch reply" ? article + hash(6) : focusUrl)
          : url.hash;
      expect
        .soft(
          observed,
          action + (free ? " upgrade" : " sign-in") + " destination at " + viewport.width + "px",
        )
        .toBe(expected);
      expect(writes).toEqual([]);
    }
    stop();
    await identity(page, free, readerEmail);
    await verifySaved();
    // Only the staff response exposes dislike totals.
    const saved = await json(
      await staff.request.get(adminComments + ids[0] + "/"),
      200,
      "Check every vote",
    );
    const counts = ids.map((id) => ({ id, count: { likes: 0, dislikes: 0 } }));
    expect(saved.comments).toMatchObject([{ ...counts[0], replies: counts.slice(1) }]);
    if (audience !== "guest") await setMode(staff, "all");
  });
});

async function castVote(staff: Page, author: Page, reader: Page, vote: "like" | "dislike") {
  const { post, ids, saved } = await seed(staff, author, reader, vote);
  const article = new URL("/" + post.slug + "/", reader.url()).href;
  const response = await reader.request.post(membersComments + ids[6] + "/" + vote + "/");
  expect(response.status(), "Cast a " + vote + " under All members").toBe(204);
  async function verifyVote() {
    const member = await json(
      await reader.request.get(membersComments + "post/" + post.id + "/"),
      200,
      "Reread the reader’s selection",
    );
    const comments = saved.map((message, i) => ({
      ...message,
      liked: i === 6 && vote === "like",
      disliked: i === 6 && vote === "dislike",
    }));
    expect(member.comments).toMatchObject([{ ...comments[0], replies: comments.slice(1) }]);
    const totals = await json(
      await staff.request.get(adminComments + ids[0] + "/"),
      200,
      "Reread staff totals including dislikes",
    );
    const counts = comments.map(({ id, liked, disliked }) => ({
      id,
      count: { likes: Number(liked), dislikes: Number(disliked) },
    }));
    expect(totals.comments).toMatchObject([{ ...counts[0], replies: counts.slice(1) }]);
  }
  await verifyVote();
  return { vote, ids, article, verifyVote };
}

// Keep the same pair of votes across both widths. The article remains public throughout.
test.each([
  { theme: "light", port: 2870 },
  { theme: "dark", port: 2872 },
])("Saved votes survive a change to paid-only comments ($theme)", async ({ theme, port }) => {
  const articles: Awaited<ReturnType<typeof castVote>>[] = [];
  const dark = theme === "dark";
  await withReplyReaders(port, async (staff, author, reader) => {
    if (!articles.length) {
      if (dark) {
        const settings = await staff.request.put(admin + "custom_theme_settings/", {
          data: { custom_theme_settings: [{ key: "site_background_color", value: "#121212" }] },
        });
        expect(settings.status()).toBe(200);
      }
      articles.push(await castVote(staff, author, reader, "like"));
      articles.push(await castVote(staff, author, reader, "dislike"));
      await setMode(staff, "paid");
      await routeAssets(reader);
    }
    const width = reader.viewportSize()!.width;
    const limit = width === 390 ? 3 : 4;
    for (const { vote, ids, article, verifyVote } of articles) {
      const focusUrl = article + "#ghost-comments-" + ids[limit + 1];
      const { discussion, box, close, checkDiscussion, capture, writes, stop } = observeInvitation(
        reader,
        "saved-" + vote + (dark ? "-dark" : ""),
        limit,
        focusUrl,
      );
      expect((await reader.goto(article))?.status()).toBe(200);
      await discussion.getByTestId("continue-thread-button").click();
      await discussion.getByTestId("back-to-parent").waitFor();
      await expect
        .poll(async () => Math.abs((await reader.locator(".gh-comments").boundingBox())!.y))
        .toBeLessThan(1);
      const answer = discussion.getByTestId("animated-comment").last();
      const trigger = answer.getByTestId(vote + "-button");
      const focused = () => trigger.evaluate((el) => el === document.activeElement);
      async function checkSelection() {
        expect(await answer.getByTestId("comment-content").innerText()).toBe(messages[6]);
        const like = answer.getByTestId("like-button");
        const dislike = answer.getByTestId("dislike-button");
        expect(await like.getAttribute("aria-label")).toBe(
          vote === "like" ? "Remove like" : "Like",
        );
        expect(await dislike.getAttribute("aria-label")).toBe(
          vote === "dislike" ? "Remove dislike" : "Dislike",
        );
        expect(await like.innerText()).toBe(vote === "like" ? "1" : "0");
        for (const button of [like, dislike]) {
          const filled = await button
            .locator("svg")
            .evaluate((el) => getComputedStyle(el).fill !== "none");
          expect
            .soft(filled, "Show the selected " + vote + " at " + width + "px")
            .toBe(button === like ? vote === "like" : vote === "dislike");
        }
      }
      await checkDiscussion();
      await checkSelection();
      await capture("selected");
      const color = () => trigger.evaluate((el) => getComputedStyle(el).color);
      const selectedColor = dark ? "rgba(255, 255, 255, 0.9)" : "rgba(0, 0, 0, 0.9)";
      await expect.poll(color).toBe(selectedColor);
      await trigger.hover();
      await trigger.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      expect(await color()).toBe(selectedColor);
      const requests: string[] = [];
      function record(request: Request) {
        if (new URL(request.url()).pathname.startsWith(membersComments))
          requests.push(request.method());
      }
      reader.on("request", record);
      for (const step of ["escape", "close"]) {
        await trigger.click();
        await checkPrompt(reader, box, close, "paid-free");
        expect(await focused()).toBe(true);
        await checkDiscussion();
        await checkSelection();
        if (step === "escape") {
          await capture("invitation");
          await reader.keyboard.press("Escape");
        } else await close.click();
        await box.waitFor({ state: "hidden", timeout: 5000 });
        if (step === "escape") expect(await focused()).toBe(true);
        else
          expect(await reader.evaluate(() => document.activeElement === document.body)).toBe(true);
        await checkDiscussion();
        await checkSelection();
        await capture(step);
      }
      reader.off("request", record);
      expect
        .soft(
          changed ? [...requests, "DELETE"] : requests,
          "Keep the saved " + vote + " at " + width + "px",
        )
        .toEqual([]);
      expect((await reader.reload())?.status()).toBe(200);
      await discussion.getByTestId("back-to-parent").waitFor();
      expect(reader.url()).toBe(focusUrl);
      await checkSelection();
      await verifyVote();
      await identity(reader, true, readerEmail);
      expect(writes).toEqual([]);
      stop();
    }
  });
});

async function openDiscussion(
  staff: Page,
  author: Page,
  reader: Page,
  folder: string,
  chain = messages,
) {
  const width = reader.viewportSize()!.width;
  const data = await seedDiscussion(staff, author, reader, chain);
  const { article } = data;
  const root = thread(reader);
  const requests: Request[] = [];
  function record(req: Request) {
    if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
  }
  async function capture(scene: string) {
    if (changed) return;
    await reader.mouse.move(0, 0);
    await reader.screenshot({
      path: "test-results/" + folder + "/" + [target, scene, width].join("-") + ".png",
    });
  }
  async function atTop() {
    const section = reader.locator(".gh-comments");
    await expect.poll(async () => Math.abs((await section.boundingBox())!.y)).toBeLessThan(1);
  }

  await reader.goto("about:blank");
  reader.on("request", record);
  expect((await reader.goto(article))?.status()).toBe(200);
  return { ...data, width, root, requests, record, capture, atTop };
}

async function openFocused(staff: Page, author: Page, reader: Page, folder: string) {
  const data = await openDiscussion(staff, author, reader, folder);
  const { article, hash, limit, more, back, post, checkLevels, atTop, root, requests } = data;
  await more.click();
  await back.waitFor();
  await atTop();
  await checkLevels(limit, messages.length);
  expect(reader.url()).toBe(article + hash(limit + 1));
  expect(await root.getByTestId("count").innerText()).toBe("7 comments");
  await checkDiscussionReads(requests, post.id);
  return data;
}

test("Answer the last reply in a focused discussion", async () => {
  await withReplyReaders(2874, async (staff, author, reader) => {
    const {
      article,
      hash,
      limit,
      more,
      back,
      full,
      post,
      ids,
      saved,
      checkLevels,
      verifySaved,
      width,
      root,
      requests,
      record,
      capture,
      atTop,
    } = await openFocused(staff, author, reader, "focused-reply");
    const phone = width === 390;
    const bodies = root.getByTestId("comment-content");
    const marks = root.locator("mark");
    const form = root.getByTestId("reply-form");
    const editor = form.getByTestId("editor");
    const submit = form.getByTestId("submit-form-button");
    const message = "See you there.";

    await root.getByTestId("reply-button").last().click();
    await expect.poll(() => editor.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await submit.isDisabled()).toBe(true);
    expect(await form.getByTestId("replying-to").textContent()).toBe(
      "Reply to:\u00a0" + messages[6],
    );
    await editor.fill(message);
    await expect
      .poll(() => submit.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe("rgb(255, 26, 117)");
    await atTop();
    await capture("editor");
    const [response] = await Promise.all([
      reader.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments,
      ),
      submit.click(),
    ]);
    const data = {
      html: "<p>" + message + "</p>",
      parent_id: ids[0],
      in_reply_to_id: ids[6],
      status: "published",
    };
    expect(response.request().postDataJSON()).toEqual({
      comments: [{ post_id: post.id, ...data }],
    });
    const [answer] = (await json(response, 201, "Answer reply 6")).comments;
    expect(answer.id).toEqual(expect.any(String));
    expect(ids).not.toContain(answer.id);
    const expected = { ...data, id: answer.id, member: { name: readerName } };
    expect(answer).toMatchObject(expected);
    ids.push(answer.id);
    saved.push(expected);

    async function checkResult(direct: boolean) {
      // On the phone a seventh reply crosses another depth boundary. Only
      // the fresh link moves into the next view, with reply 6 as its parent.
      const start = phone && direct ? 6 : limit;
      const hidden = phone && !direct;
      const end = hidden ? 7 : 8;
      await expect.poll(() => root.getByTestId("count").innerText()).toBe("8 comments");
      await checkLevels(start, end, [...messages, message]);
      expect(reader.url()).toBe(article + hash(direct ? 7 : limit + 1));
      expect(await back.getAttribute("href")).toBe(hash(start));
      expect(await full.getAttribute("href")).toBe("#ghost-comments");
      expect(await root.getByTestId("main-form").isVisible()).toBe(false);
      expect(await root.getByTestId("comments-sorting-form").isVisible()).toBe(false);
      expect(await form.count()).toBe(0);
      expect(await bodies.last().evaluate(() => document.activeElement === document.body)).toBe(
        true,
      );
      expect(await more.isVisible()).toBe(hidden);
      if (hidden) {
        expect(await more.innerText()).toBe("Read more replies ›");
        expect(await more.getAttribute("href")).toBe(hash(7));
        await atTop();
      } else await checkLanding(reader, bodies.last());
      expect(await marks.allInnerTexts()).toEqual(direct ? [message] : []);
    }

    await checkResult(false);
    await capture("saved");
    const sequence = requests.map((req) => {
      const url = new URL(req.url());
      return [req.method(), url.pathname.replace(/\/?$/, "/"), [...url.searchParams].sort()];
    });
    // Substitute an extra count read only in the captured sequence.
    if (changed) sequence.push(["GET", membersComments + "counts/", [["ids", post.id]]]);
    expect.soft(sequence, "Read only the question’s replies at " + width + "px").toEqual([
      ["POST", membersComments, []],
      [
        "GET",
        membersComments + ids[0] + "/replies/",
        [
          ["limit", "100"],
          ["page", "1"],
        ],
      ],
    ]);
    const read = await requests[1]!.response();
    expect(read).toBeTruthy();
    const refreshed = await json(read!, 200, "Refresh the original question’s replies");
    expect(refreshed.comments).toMatchObject(saved.slice(1));
    expect(refreshed.meta.pagination).toMatchObject({ page: 1, total: 7, next: null });
    await verifySaved();
    const link = phone
      ? more
      : root
          .getByTestId("animated-comment")
          .last()
          .locator('a[href="' + hash(7) + '"]');
    const href = await link.getAttribute("href");
    expect(href).toBe(hash(7));
    expect(requests).toHaveLength(2);
    requests.length = 0;
    await reader.goto("about:blank");
    expect((await reader.goto(article + href))?.status()).toBe(200);
    await marks.first().waitFor({ timeout: 8000 });
    await checkResult(true);
    await capture("direct");
    await marks.first().waitFor({ state: "hidden", timeout: 7000 });
    expect(await marks.count()).toBe(0);
    await checkLanding(reader, bodies.last());
    await capture("faded");
    await checkDiscussionReads(requests, post.id, { id: answer.id });
    reader.off("request", record);
  });
});

test.each([
  { title: "Edit the fifth reply in a focused discussion", port: 2876, focused: true },
  { title: "Edit a visible answer in the full discussion", port: 2878, focused: false },
])("$title", async ({ port, focused }) => {
  await withReplyReaders(port, async (staff, author, reader) => {
    // In both views the same reader edits the west pier answer above “Thank you.”
    const chain = focused ? messages : messages.slice(-3);
    const index = chain.length - 2;
    const data = focused
      ? await openFocused(staff, author, reader, "focused-edit")
      : await openDiscussion(staff, author, reader, "full-edit", chain);
    const {
      article,
      hash,
      limit,
      more,
      back,
      full,
      ids,
      saved,
      checkLevels,
      verifySaved,
      width,
      root,
      requests,
      record,
      capture,
      atTop,
    } = data;
    const start = focused ? limit : 0;
    const row = root.getByTestId("animated-comment").nth(index - start);
    if (!focused) {
      await checkLevels(0, chain.length);
      await checkDiscussionReads(requests, data.post.id);
      await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    }
    const position = () => reader.evaluate(() => window.scrollY);
    const before = await position();
    const form = row.getByTestId("form");
    const editor = form.getByTestId("editor");
    const submit = form.getByTestId("submit-form-button");
    const endpoint = membersComments + ids[index] + "/";
    const revised = "The east pier.";
    const texts = [...chain];
    texts[index] = revised;

    async function checkView() {
      if (focused) {
        await atTop();
        expect(reader.url()).toBe(article + hash(limit + 1));
        expect(await back.getAttribute("href")).toBe(hash(limit));
        expect(await full.getAttribute("href")).toBe("#ghost-comments");
      } else {
        expect(reader.url()).toBe(article);
        expect(await position()).toBe(before);
        expect(await root.getByTestId("main-form").isVisible()).toBe(true);
        expect(await back.isVisible()).toBe(false);
        expect(await full.isVisible()).toBe(false);
      }
      expect(await root.getByTestId("count").innerText()).toBe(chain.length + " comments");
      expect(await root.locator("mark").count()).toBe(0);
      expect(await more.isVisible()).toBe(false);
      expect(await root.getByText(chain[index + 1]!, { exact: true }).isVisible()).toBe(true);
    }
    async function checkSaved() {
      await checkLevels(start, chain.length, texts);
      await checkView();
      expect(await form.count()).toBe(0);
      expect(await row.evaluate(() => document.activeElement === document.body)).toBe(true);
      expect(await root.getByText("(edited)", { exact: true }).count()).toBe(1);
      expect(
        await row
          .locator('a[href="' + hash(index) + '"]')
          .evaluate((el) => el.parentElement!.innerText.includes("(edited)")),
      ).toBe(true);
    }

    await checkView();
    expect(await root.getByText("(edited)", { exact: true }).count()).toBe(0);
    await capture("open");
    await row.getByTestId("more-button").first().getByRole("button").first().click();
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await checkCommentInput(editor, chain[index]!);
    expect(await submit.innerText()).toBe("Save");
    expect(await submit.isEnabled()).toBe(true);
    expect(await form.getByRole("button", { name: "Cancel", exact: true }).isEnabled()).toBe(true);
    await checkView();
    await capture("editor");
    await editor.fill(revised);
    await checkCommentInput(editor, revised);
    await checkView();
    await capture("revised");
    const [response] = await Promise.all([
      reader.waitForResponse(
        (res) =>
          res.request().method() === "PUT" &&
          new URL(res.url()).pathname.replace(/\/?$/, "/") === endpoint,
      ),
      submit.click(),
    ]);
    const html = "<p>" + revised + "</p>";
    expect(response.request().postDataJSON()).toEqual({ comments: [{ id: ids[index], html }] });
    const result = await json(response, 200, "Save reply " + index);
    saved[index] = { ...saved[index]!, html };
    expect(result.comments).toMatchObject([{ ...saved[index], edited_at: expect.any(String) }]);
    await checkSaved();
    await capture("saved");
    await verifySaved();

    if (focused) {
      // Re-enter from the full discussion to check the cached answer as well as the DOM.
      await full.click();
      await more.waitFor();
      await more.click();
      await back.waitFor();
      await checkSaved();
      await capture("reopened");
    }
    reader.off("request", record);
    const sequence = requests.map((req) => {
      const url = new URL(req.url());
      return [req.method(), url.pathname.replace(/\/?$/, "/"), url.search];
    });
    if (changed) sequence.push(["GET", membersComments + "counts/", ""]);
    expect
      .soft(sequence, "Edit without reloading the discussion at " + width + "px")
      .toEqual([["PUT", endpoint, ""]]);
  });
});

async function holdReplies(reader: Page, listPath: string) {
  // Fetch and inspect the real response before attempting Edit. Only delivery
  // to the browser waits. The questioner's independent reads bypass this route.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fetched: Promise<APIResponse> | undefined;
  let delivery: Promise<void> | undefined;
  const origin = new URL(reader.url()).origin;
  const matches = (url: URL) =>
    url.origin === origin && url.pathname.replace(/\/?$/, "/") === listPath;
  // Keep the route installed through delivery. Removing a one-shot route
  // while other requests are in flight can race the context's local-only handler.
  await reader.route(matches, (route) => {
    if (fetched) return route.fallback();
    fetched = route.fetch();
    delivery = fetched.then(async (response) => {
      await gate;
      await route.fulfill({ response });
    });
    return delivery;
  });
  return {
    release,
    async close() {
      release();
      await delivery;
      await reader.unroute(matches);
    },
    async read() {
      await expect.poll(() => !!fetched).toBe(true);
      return json(await fetched!, 200, "Read both replies before editing");
    },
  };
}

test.each(["pending", "settled"] as const)("Edit an answer with a %s reply list", (mode) =>
  compareReplyEdit(mode, false),
);

test.each(["pending", "settled"] as const)("Keep typing with a %s reply list", (mode) =>
  compareReplyEdit(mode, true),
);

async function compareReplyEdit(mode: "pending" | "settled", keepTyping: boolean) {
  await withReplyReaders(2880, async (staff, author, reader) => {
    const question = "Which pier?";
    const original = "The west pier.";
    const draft = "The east pier.";
    const second = "Board at eight.";
    const duringEdit = keepTyping && mode === "pending";
    // #169 is open. Ghost resets this unsaved edit on delivery. Preserve
    // both observations, including the different text actually sent by Save.
    const reset = duringEdit && !worker;
    const beforeTyping = reset ? original : draft;
    const insertion = reset ? original.length : 4;
    const revised = !keepTyping ? draft : reset ? "The west pier.north" : "The northeast pier.";
    const savedBeforeList = mode === "pending" && !keepTyping;
    const folder = (keepTyping ? "reply-draft-" : "reply-edit-") + mode;
    const {
      article,
      root,
      post,
      saved,
      ids,
      width,
      requests,
      record,
      capture,
      checkLevels,
      waitForFade,
    } = await openDiscussion(staff, author, reader, folder, [question, original]);
    await checkLevels(0, 2);
    await checkDiscussionReads(requests, post.id);

    const rows = root.getByTestId("animated-comment");
    const bodies = root.getByTestId("comment-content");
    const first = rows.nth(1);
    const replyForm = root.getByTestId("reply-form");
    const replyInput = replyForm.getByTestId("editor");
    const editForm = first.getByTestId("form");
    const editor = editForm.getByTestId("editor");
    const marks = bodies.locator("mark");
    const listPath = membersComments + ids[0] + "/replies/";
    const editPath = membersComments + ids[1] + "/";
    const position = () => reader.evaluate(() => window.scrollY);
    // Leave room for both forms without scrolling to arrange subsequent captures.
    await reader.evaluate(
      (y) => window.scrollBy(0, y - 200),
      (await bodies.first().boundingBox())!.y,
    );
    const before = await position();
    const firstY = (await first.boundingBox())!.y;
    await root.getByTestId("reply-button").first().click();
    await replyInput.fill(second);
    const submit = replyForm.getByTestId("submit-form-button");
    await expect.poll(() => submit.isEnabled()).toBe(true);

    const data = { parent_id: ids[0]!, html: "<p>" + second + "</p>", status: "published" };
    const answer = { ...saved[1]!, edited_at: null };
    const revision = { ...answer, html: "<p>" + revised + "</p>", edited_at: expect.any(String) };
    const sibling = { ...answer, ...data, id: "" };
    async function stored(edited: boolean) {
      const response = await author.request.get(membersComments + "post/" + post.id + "/");
      const discussion = await json(response, 200, "Check both answers as the questioner");
      expect(discussion.comments).toMatchObject([
        { ...saved[0], edited_at: null, replies: [edited ? revision : answer, sibling] },
      ]);
    }

    async function checkView(stage: "pending" | "put" | "list" | "reload") {
      const waiting = stage === "pending" || (stage === "put" && savedBeforeList);
      const editing = stage === "list" && duringEdit;
      const edited = stage === "put" || stage === "reload";
      const texts = [question, edited ? revised : original, ...(waiting ? [] : [second])];
      await expect
        .poll(() => root.getByTestId("count").innerText())
        .toBe(texts.length + " comments");
      expect(reader.url()).toBe(article);
      expect(await replyForm.isVisible(), "Keep the busy reply form until the list arrives").toBe(
        waiting,
      );
      if (waiting) {
        expect(await replyForm.getByTestId("button-spinner").isVisible()).toBe(true);
        expect(
          await replyInput.evaluate((el) => [
            el instanceof HTMLTextAreaElement
              ? el.readOnly
              : el.getAttribute("contenteditable") === "false",
            el instanceof HTMLTextAreaElement ? el.value : el.textContent,
          ]),
        ).toEqual([true, second]);
        expect(await position()).toBe(before);
        expect((await first.boundingBox())!.y - firstY, "Space for the busy reply form").toBe(228);
      }
      expect(await editForm.isVisible()).toBe(editing);
      if (editing) {
        expect(await first.getByTestId("comment-content").isVisible()).toBe(false);
        expect(await bodies.filter({ visible: true }).allInnerTexts()).toEqual([question, second]);
        await checkCommentInput(editor, beforeTyping, insertion);
      } else {
        const visible = await bodies.allInnerTexts();
        if (changed && !keepTyping && stage === "list") visible[1] += " (changed)";
        expect
          .soft(visible, "First answer after the " + mode + " list at " + width + "px")
          .toEqual(texts);
      }
      expect(await root.getByText("(edited)", { exact: true }).count()).toBe(edited ? 1 : 0);
      expect(await first.getByText("(edited)", { exact: true }).isVisible()).toBe(edited);
      expect(await rows.count()).toBe(texts.length);
      const parent = rows.first();
      const replies = parent.getByTestId("animated-comment");
      expect(await replies.count()).toBe(texts.length - 1);
      for (const [index, id] of [ids[0], ids[1], sibling.id].slice(0, texts.length).entries()) {
        const row = rows.nth(index);
        expect(await row.locator('a[href="#ghost-comments-' + id + '"]').isVisible()).toBe(true);
        if (index) {
          expect(await row.getByTestId("animated-comment").count()).toBe(0);
          expect(await row.getByText(readerName, { exact: true }).isVisible()).toBe(true);
        }
      }
      expect(await marks.allInnerTexts()).toEqual(stage === "list" ? [second] : []);
      await capture(stage);
      await stored(stage === "list" ? savedBeforeList : edited);
    }

    const held = await holdReplies(reader, listPath);
    async function deliver() {
      held.release();
      await bodies.getByText(second, { exact: true }).waitFor({ timeout: 5000 });
      await marks.first().waitFor({ timeout: 5000 });
      await checkLanding(reader, bodies.last());
      await checkView("list");
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      await checkLanding(reader, bodies.last());
      if (duringEdit) await checkCommentInput(editor, beforeTyping, insertion);
      else expect(await bodies.allInnerTexts()).toEqual([question, original, second]);
      expect(await root.getByText("(edited)", { exact: true }).count()).toBe(0);
    }

    try {
      const [created] = await Promise.all([
        reader.waitForResponse(
          (res) =>
            res.request().method() === "POST" &&
            new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments,
        ),
        submit.click(),
      ]);
      expect(created.request().postDataJSON()).toEqual({
        comments: [{ post_id: post.id, ...data }],
      });
      const posted = await json(created, 201, "Post the second answer");
      sibling.id = posted.comments[0].id;
      expect(sibling.id).toEqual(expect.any(String));
      expect(ids).not.toContain(sibling.id);
      expect(posted.comments).toMatchObject([sibling]);
      const snapshot = await held.read();
      expect(snapshot.comments).toMatchObject([answer, sibling]);
      expect(snapshot.meta.pagination).toMatchObject({ page: 1, total: 2, next: null });
      expect(requests.map((req) => req.method())).toEqual(["POST", "GET"]);
      await checkView("pending");
      if (mode === "settled") await deliver();

      const atEdit = await position();
      await first.getByTestId("more-button").getByRole("button").first().click();
      await first.getByRole("button", { name: "Edit", exact: true }).click();
      await checkCommentInput(editor, original);
      await editor.press("Control+a");
      await editor.press("Backspace");
      await checkCommentInput(editor, "");
      if (keepTyping) await reader.keyboard.type(draft);
      else await editor.fill(draft);
      await checkCommentInput(editor, draft);
      if (keepTyping) {
        for (let i = draft.length; i > 4; i--) await reader.keyboard.press("ArrowLeft");
        await checkCommentInput(editor, draft, 4);
      }
      expect(await replyForm.isVisible()).toBe(mode === "pending");
      await capture("editing");
      if (duringEdit) await deliver();
      const atSave = await position();
      if (keepTyping) {
        if (!duringEdit) expect(atSave).toBe(atEdit);
        expect(requests.map((req) => req.method())).toEqual(["POST", "GET"]);
        // Locator actions could refocus a replacement editor and hide a lost caret.
        const [focused, value, collapsed, caret] = await commentInputState(editor);
        expect
          .soft(
            [focused, value, collapsed, changed ? caret + 1 : caret],
            "Caret before continued typing with a " + mode + " list at " + width + "px",
          )
          .toEqual([true, beforeTyping, true, insertion]);
        await reader.keyboard.type("north");
        await checkCommentInput(editor, revised, insertion + 5);
        expect(await position()).toBe(atSave);
        expect(reader.url()).toBe(article);
        await stored(false);
        await capture("typed");
      }
      const [updated] = await Promise.all([
        reader.waitForResponse(
          (res) =>
            res.request().method() === "PUT" &&
            new URL(res.url()).pathname.replace(/\/?$/, "/") === editPath,
        ),
        editForm.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      expect(updated.request().postDataJSON()).toEqual({
        comments: [{ id: ids[1], html: revision.html }],
      });
      expect((await json(updated, 200, "Edit the first answer")).comments).toMatchObject([
        revision,
      ]);
      await bodies.getByText(revised, { exact: true }).waitFor({ timeout: 5000 });
      await checkView("put");
      expect(await position()).toBe(duringEdit ? atSave : atEdit);
      if (savedBeforeList) await deliver();
    } finally {
      await held.close();
    }

    expect(
      requests.splice(0).map((req) => {
        const url = new URL(req.url());
        return [req.method(), url.pathname.replace(/\/?$/, "/"), [...url.searchParams].sort()];
      }),
    ).toEqual([
      ["POST", membersComments, []],
      [
        "GET",
        listPath,
        [
          ["limit", "100"],
          ["page", "1"],
        ],
      ],
      ["PUT", editPath, []],
    ]);
    await reader.reload();
    await bodies.getByText(revised, { exact: true }).waitFor();
    await waitForFade();
    await checkDiscussionReads(requests, post.id);
    // Plain reload offsets vary. Both answers must be fully in view.
    for (const body of [bodies.nth(1), bodies.nth(2)]) {
      const box = (await body.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(reader.viewportSize()!.height);
    }
    await checkView("reload");
    reader.off("request", record);
  });
}

// Preserve the Worker draft behavior from #169 when the edit uses a linked paragraph.
test.runIf(worker)("A reply list keeps the caret in a linked answer", async () => {
  await withReplyReaders(2889, async (staff, author, reader) => {
    const link =
      '<a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a>';
    for (const endBreak of [false, true]) {
      const { post, ids } = await seed(staff, author, reader, reader.viewportSize()!.width, [
        "Which pier?",
        "Check the route first.",
      ]);
      const endpoint = membersComments + ids[1] + "/";
      const html = "<p>Check " + link + " first." + (endBreak ? "<br />" : "") + "</p>";
      await json(
        await reader.request.put(endpoint, {
          data: { comments: [{ id: ids[1], html }] },
        }),
        200,
        "Save the linked answer",
      );
      await reader.goto("/" + post.slug + "/");
      const root = thread(reader);
      const reply = root.getByTestId("reply-form");
      const answer = root.getByTestId("animated-comment").nth(1);
      const form = answer.getByTestId("form");
      const editor = form.getByTestId("editor");
      await answer.getByRole("link", { name: "the route" }).waitFor();
      const held = await holdReplies(reader, membersComments + ids[0] + "/replies/");
      try {
        await root.getByTestId("reply-button").first().click();
        await reply.getByTestId("editor").fill("Board at eight.");
        await reply.getByTestId("submit-form-button").click();
        await held.read();
        await answer.getByTestId("more-button").getByRole("button").first().click();
        await answer.getByRole("button", { name: "Edit", exact: true }).click();
        await checkCommentInput(editor, "Check the route first.");
        if (!endBreak) {
          await reader.keyboard.press("ArrowLeft");
          await reader.keyboard.type(" today");
          for (let i = 0; i < "today".length; i++) await reader.keyboard.press("ArrowLeft");
        }
        const draft = endBreak ? "Check the route first." : "Check the route first today.";
        await checkCommentInput(editor, draft, 22);
        held.release();
        await root
          .locator("mark")
          .filter({ hasText: "Board at eight." })
          .waitFor({ timeout: 5000 });
        await checkCommentInput(editor, draft, 22);
        await reader.keyboard.type(endBreak ? "Bring a pass." : "early ");
        const [saved] = await Promise.all([
          reader.waitForResponse(
            (res) => res.request().method() === "PUT" && new URL(res.url()).pathname === endpoint,
          ),
          form.getByRole("button", { name: "Save", exact: true }).click(),
        ]);
        const expected =
          "<p>Check " +
          link +
          (endBreak ? " first.<br>Bring a pass." : " first early today.") +
          "</p>";
        expect(saved.request().postDataJSON()).toEqual({
          comments: [{ id: ids[1], html: expected }],
        });
        expect((await json(saved, 200, "Save after the reply list")).comments).toMatchObject([
          { id: ids[1], html: expected.replace("<br>", "<br />") },
        ]);
      } finally {
        await held.close();
      }
    }
  });
});

test.runIf(worker)("A reply list leaves focus where the author moved it", async () => {
  await withReplyReaders(2882, async (staff, author, reader) => {
    const { root, ids, checkLevels, requests, record } = await openDiscussion(
      staff,
      author,
      reader,
      "reply-draft-focus",
      ["Which pier?", "The west pier."],
    );
    await checkLevels(0, 2);
    const reply = root.getByTestId("reply-form");
    const answer = root.getByTestId("animated-comment").nth(1);
    const edit = answer.getByTestId("form").getByTestId("editor");
    const main = root.getByTestId("main-form").getByTestId("editor");
    const held = await holdReplies(reader, membersComments + ids[0] + "/replies/");
    try {
      await root.getByTestId("reply-button").first().click();
      await reply.getByTestId("editor").fill("Board at eight.");
      await reply.getByTestId("submit-form-button").click();
      await held.read();
      await answer.getByTestId("more-button").getByRole("button").first().click();
      await answer.getByRole("button", { name: "Edit", exact: true }).click();
      await edit.fill("The east pier.");
      await checkCommentInput(edit, "The east pier.");
      await main.fill("When");
      await checkCommentInput(main, "When");
      held.release();
      await root.locator("mark").filter({ hasText: "Board at eight." }).waitFor({ timeout: 5000 });
      await reader.keyboard.type("?");
      await checkCommentInput(main, "When?");
      expect(await edit.inputValue()).toBe("The east pier.");
      expect(requests.filter((req) => req.method() !== "GET")).toHaveLength(1);
    } finally {
      await held.close();
      reader.off("request", record);
    }
  });
});

test.runIf(worker)("A refresh cannot reopen a posted reply or discard the next draft", async () => {
  await withReplyReaders(2882, async (staff, author, reader) => {
    const { root, ids, checkLevels, post, requests, record } = await openDiscussion(
      staff,
      author,
      reader,
      "reply-edit-refresh",
      ["Which pier?", "The west pier."],
    );
    await checkLevels(0, 2);
    await checkDiscussionReads(requests, post.id);
    const form = root.getByTestId("reply-form");
    const input = form.getByTestId("editor");
    const trigger = root.getByTestId("reply-button").first();
    const second = "Board at eight.";
    const draft = "Bring your ticket.";
    const held = await holdReplies(reader, membersComments + ids[0] + "/replies/");
    try {
      await trigger.click();
      await input.fill(second);
      await form.getByTestId("submit-form-button").click();
      const snapshot = await held.read();
      expect(snapshot.comments[1].html).toBe("<p>" + second + "</p>");
      await form.getByTestId("button-spinner").waitFor();

      // Sorting redraws the thread from the server while the submitted
      // form still belongs to the old row. It is no longer a draft.
      const sort = root.getByTestId("comments-sorting-form");
      await sort.getByRole("button").click();
      await sort.getByRole("menuitem", { name: "Oldest" }).click();
      await root.getByTestId("comment-content").getByText(second, { exact: true }).waitFor();
      expect(await form.count(), "The posted reply must not reopen for submission").toBe(0);
      await trigger.click();
      await input.fill(draft);
      held.release();
      await root.locator("mark").filter({ hasText: second }).waitFor({ timeout: 5000 });
      expect(await input.inputValue()).toBe(draft);
      expect(await root.getByTestId("count").innerText()).toBe("3 comments");
      expect(requests.filter((req) => req.method() !== "GET")).toHaveLength(1);
    } finally {
      await held.close();
      reader.off("request", record);
    }
  });
});
