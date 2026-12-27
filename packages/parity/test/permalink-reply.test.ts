import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import {
  authorName,
  json,
  membersComments,
  opener,
  readerName,
  reply,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const thanks = "Thank you.";

async function ask(staff: Page, author: Page, title: string) {
  const [post] = (
    await json(
      await staff.request.post(admin + "posts/", {
        data: {
          posts: [{ title, html: fixture.html, status: "published" }],
        },
        params: { source: "html" },
      }),
      201,
      "Publish the article",
    )
  ).posts;
  expect(post.visibility).toBe("public");
  const [question] = (
    await json(
      await author.request.post(membersComments, {
        data: { comments: [{ post_id: post.id, html: "<p>" + opener + "</p>" }] },
      }),
      201,
      "Ask one question",
    )
  ).comments;
  return { post, question };
}

async function compare(staff: Page, author: Page, reader: Page, linked: boolean) {
  const width = author.viewportSize()!.width;
  const mode = linked ? "linked" : "plain";
  const { post, question } = await ask(staff, author, "Crossing " + mode + " " + width);
  const path = "/" + post.slug + "/";

  async function respond(page: Page, previous: Page, answerId?: string) {
    const stage = answerId ? "answer" : "question";
    const selected = answerId ?? question.id;
    const text = answerId ? thanks : reply;
    const prior = answerId ? [opener, reply] : [opener];
    const sender = answerId ? authorName : readerName;
    const hash = "#ghost-comments-" + selected;
    const timestamp = thread(previous).locator('a[href="' + hash + '"]');
    await timestamp.waitFor();
    const article = new URL(path, previous.url());
    const address = linked ? new URL((await timestamp.getAttribute("href"))!, article) : article;
    expect(address.hash).toBe(linked ? hash : "");
    const root = thread(page);
    const bodies = root.getByTestId("comment-content");
    const marks = bodies.locator("mark");
    const form = root.getByTestId("reply-form");
    const input = form.getByTestId("editor");
    const submit = form.getByTestId("submit-form-button");
    const action = root.getByTestId("reply-button").nth(prior.length - 1);
    const writes: Request[] = [];
    function record(req: Request) {
      if (req.method() !== "GET" && new URL(req.url()).pathname.startsWith(membersComments))
        writes.push(req);
    }
    async function scene(name: string) {
      expect(page.url()).toBe(address.href);
      if (!changed)
        await page.screenshot({
          // Finish the plain discussion fade without fast-forwarding any highlight.
          animations: !linked && name !== "saved" ? "disabled" : "allow",
          path: `test-results/permalink-reply/${target}-${mode}-${stage}-${name}-${width}.png`,
        });
    }
    // Playwright reports these boxes in top-level viewport coordinates, even inside
    // Ghost's iframe. Never move the page to compose a screenshot.
    async function centered(index: number) {
      // Measure the middle of the paragraph, a few pixels from the center of
      // Ghost's whole comment. Reject a row merely crossing it while scrolling.
      let previousY: number | undefined;
      await expect
        .poll(
          async () => {
            const box = await bodies.nth(index).boundingBox();
            const settled = box && previousY === box.y;
            previousY = box?.y;
            return settled
              ? Math.abs(box.y + box.height / 2 - page.viewportSize()!.height / 2)
              : Infinity;
          },
          { message: "The intended comment is centered in the article viewport", timeout: 2500 },
        )
        .toBeLessThan(6);
    }
    async function read(reload: boolean) {
      const expected = reload ? [...prior, text] : prior;
      await expect.poll(() => bodies.allInnerTexts(), { timeout: 8000 }).toEqual(expected);
      await expect
        .poll(() => root.getByTestId("count").innerText())
        .toBe(expected.length === 1 ? "1 comment" : expected.length + " comments");
      expect(await form.count()).toBe(0);
      if (linked) {
        await marks.first().waitFor({ timeout: 5000 });
        await centered(prior.length - 1);
      } else if (reload) {
        let previousY: number | undefined;
        await expect
          .poll(
            async () => {
              const box = await bodies.last().boundingBox();
              const settled = box && box.y === previousY;
              previousY = box?.y;
              return settled && box.y >= 0 && box.y + box.height <= page.viewportSize()!.height;
            },
            { message: "The saved reply is visible after reload" },
          )
          .toBe(true);
      } else expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(await marks.allInnerTexts()).toEqual(linked ? [prior.at(-1)] : []);
      await scene(reload ? "reload" : "open");
      await marks.first().waitFor({ state: "hidden", timeout: 5000 });
      expect(await marks.count()).toBe(0);
    }
    page.on("request", record);
    await page.goto("about:blank");
    await page.goto(address.href);
    await read(false);
    async function open() {
      await action.click();
      await expect.poll(() => input.evaluate((el) => el === document.activeElement)).toBe(true);
      await expect.poll(() => submit.isDisabled()).toBe(true);
    }
    await open();
    await input.fill("Discard this");
    if (linked) {
      await expect
        .poll(() => form.getByTestId("form-header").evaluate((el) => getComputedStyle(el).opacity))
        .toBe("1");
      await expect.poll(() => submit.isEnabled()).toBe(true);
      await expect
        .poll(() => submit.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe("rgb(255, 26, 117)");
      await scene("editor");
    }
    await form.getByRole("button", { name: "Cancel", exact: true }).click();
    await form.waitFor({ state: "hidden" });
    expect(await action.evaluate(() => document.activeElement === document.body)).toBe(true);
    expect(await bodies.allInnerTexts()).toEqual(prior);
    expect(writes).toHaveLength(0);
    expect(page.url()).toBe(address.href);
    await open();
    await input.fill(text);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments,
      ),
      submit.click(),
    ]);
    const [saved] = (await json(response, 201, "Publish one reply")).comments;
    expect(saved).toMatchObject({
      id: expect.any(String),
      parent_id: question.id,
      in_reply_to_id: answerId ?? null,
      html: "<p>" + text + "</p>",
      member: { name: sender },
    });
    await form.waitFor({ state: "hidden" });
    await expect.poll(() => bodies.allInnerTexts()).toEqual([...prior, text]);
    await expect
      .poll(() => root.getByTestId("count").innerText())
      .toBe(prior.length + 1 + " comments");
    if (!linked) await marks.first().waitFor({ timeout: 5000 });
    expect(await action.evaluate(() => document.activeElement === document.body)).toBe(true);
    await centered(prior.length);
    const highlighted = await marks.allInnerTexts();
    expect(
      changed ? [prior.at(-1)] : highlighted,
      "A saved reply only gets a temporary mark on the plain article",
    ).toEqual(linked ? [] : [text]);
    await scene("saved");
    await marks.first().waitFor({ state: "hidden", timeout: 5000 });
    expect(await marks.count()).toBe(0);
    await page.reload();
    await read(true);
    expect(writes).toHaveLength(1);
    page.off("request", record);
    return saved.id as string;
  }
  await author.goto(path);
  const answer = await respond(reader, author);
  const response = await respond(author, reader, answer);
  for (const page of [reader, author]) {
    const fresh = await json(
      await page.request.get(membersComments + "post/" + post.id + "/"),
      200,
      "Read the saved conversation",
    );
    expect(fresh.comments).toMatchObject([
      {
        id: question.id,
        html: "<p>" + opener + "</p>",
        member: { name: authorName },
        replies: [
          {
            id: answer,
            parent_id: question.id,
            in_reply_to_id: null,
            html: "<p>" + reply + "</p>",
            member: { name: readerName },
          },
          {
            id: response,
            parent_id: question.id,
            in_reply_to_id: answer,
            html: "<p>" + thanks + "</p>",
            member: { name: authorName },
          },
        ],
      },
    ]);
  }
}

test(
  "A reply keeps the article address and reload returns to the linked comment",
  { timeout: 180_000 },
  () =>
    withReplyReaders(2816, async (staff, author, reader) => {
      await compare(staff, author, reader, true);
      await compare(staff, author, reader, false);
    }),
);

// Keep one local image pending past submission. A late load event must not
// replay the initial jump over a newer one that kept the same address.
test("A late page load leaves the newly saved reply in view", { timeout: 90000 }, () =>
  withReplyReaders(2818, async (staff, author, reader) => {
    const width = reader.viewportSize()!.width;
    const { post, question } = await ask(staff, author, "Late image " + width);
    const address = "/" + post.slug + "/#ghost-comments-" + question.id;
    const image = "/held-" + width + ".png";
    let release!: () => void;
    const pendingImage = new Promise<void>((resolve) => {
      release = resolve;
    });
    await reader.route(
      "**" + image,
      async (route) => {
        await pendingImage;
        await route.fulfill({ status: 204 });
      },
      { times: 1 },
    );
    await reader.addInitScript(
      ({ address, image }) => {
        if (window === window.top && location.pathname + location.hash === address) {
          document.addEventListener("DOMContentLoaded", () => {
            const pending = new Image();
            pending.src = image;
            pending.hidden = true;
            document.body.append(pending);
          });
        }
      },
      { address, image },
    );
    const root = thread(reader);
    const bodies = root.getByTestId("comment-content");
    try {
      await Promise.all([
        reader.waitForRequest("**" + image),
        reader.goto(address, { waitUntil: "domcontentloaded" }),
      ]);
      await root.getByTestId("main-form").waitFor();
      await root.getByTestId("reply-button").press("Enter");
      const form = root.getByTestId("reply-form");
      await form.getByTestId("editor").fill(reply);
      const submit = form.getByTestId("submit-form-button");
      await expect.poll(() => submit.isEnabled()).toBe(true);
      await submit.press("Enter");
      await expect.poll(() => bodies.allInnerTexts()).toEqual([opener, reply]);
      await expect
        .poll(async () => {
          const box = await bodies.last().boundingBox();
          return box && Math.abs(box.y + box.height / 2 - reader.viewportSize()!.height / 2) < 6;
        })
        .toBe(true);
      expect(await reader.evaluate(() => document.readyState)).toBe("interactive");
    } finally {
      release();
    }
    await reader.waitForLoadState("load");
    await reader.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
        ),
    );
    const box = await bodies.last().boundingBox();
    expect(
      box && Math.abs(box.y + box.height / 2 - reader.viewportSize()!.height / 2) < 6,
      "Keep the saved reply centered after load",
    ).toBe(true);
    expect(await bodies.locator("mark").count()).toBe(0);
    expect(new URL(reader.url()).hash).toBe("#ghost-comments-" + question.id);
  }),
);
