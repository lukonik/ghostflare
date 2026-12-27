import type { Locator, Page, Request } from "playwright";
import { assert, expect, test } from "vitest";
import {
  authorName,
  json,
  loadLocalComments,
  membersComments,
  opener,
  readerEmail,
  readerName,
  reply,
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

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({
    animations: "disabled",
    path: `test-results/first-reply/${target}-${scene}-${page.viewportSize()?.width}.png`,
  });
}

async function box(item: Locator) {
  // Compare positions in the discussion document while the page scrolls to the form.
  return item.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x: x + window.scrollX, y: y + window.scrollY, width, height };
  });
}

async function compare(staff: Page, author: Page, page: Page, shortcut: boolean) {
  const width = page.viewportSize()?.width;
  const phone = width === 390;
  const scene = shortcut ? "keyboard" : "button";
  const [post] = (
    await json(
      await staff.request.post(admin + "posts/", {
        data: {
          posts: [
            {
              title: "Sunday crossing " + width + " " + scene,
              html: fixture.html,
              status: "published",
            },
          ],
        },
        params: { source: "html" },
      }),
      201,
      "Publish the article",
    )
  ).posts;
  expect(post.visibility).toBe("public");
  const question = "<p>" + opener + "</p>";
  const [parent] = (
    await json(
      await author.request.post(membersComments, {
        data: { comments: [{ post_id: post.id, html: question }] },
      }),
      201,
      "Ask one question",
    )
  ).comments;
  for (const viewer of [author, page]) {
    await viewer.goto("/" + post.slug + "/");
    await thread(viewer)
      .getByTestId("comment-content")
      .getByText(opener, { exact: true })
      .waitFor();
    await expect.poll(() => thread(viewer).getByTestId("count").innerText()).toBe("1 comment");
  }

  const root = thread(page);
  const row = root.getByTestId("animated-comment").first();
  const trigger = row.getByTestId("reply-button").first();
  const form = row.getByTestId("reply-form");
  const input = form.getByTestId("editor");
  const submit = form.getByTestId("submit-form-button");
  const cancel = form.getByRole("button", { name: "Cancel", exact: true });
  const focused = (item: Locator) => item.evaluate((el) => el === document.activeElement);
  const bodyFocus = () => row.evaluate(() => document.activeElement === document.body);
  const text = () =>
    input.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent));
  const writes: Request[] = [];
  function observe(req: Request) {
    if (req.method() !== "GET" && new URL(req.url()).pathname.startsWith(membersComments))
      writes.push(req);
  }
  page.on("request", observe);

  async function check(value: string) {
    await expect.poll(() => focused(input)).toBe(true);
    await expect.poll(text).toBe(value);
    await expect.poll(() => submit.isDisabled()).toBe(!value);
    expect(await cancel.isEnabled()).toBe(true);
    const label = phone ? "Reply" : "Add reply";
    expect(await form.getByRole("button", { name: label, exact: true }).isVisible()).toBe(true);
    await expect
      .poll(() => submit.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe(value ? "rgb(255, 26, 117)" : "rgba(0, 0, 0, 0.05)");
    const placeholder = worker
      ? input.evaluate((el: HTMLTextAreaElement) =>
          el.matches(":placeholder-shown") ? el.placeholder : null,
        )
      : input
          .locator("[data-placeholder]")
          .evaluateAll((nodes) => nodes[0]?.getAttribute("data-placeholder") ?? null);
    expect(await placeholder).toBe(value ? null : "Reply to comment");
  }

  async function open(action: "click" | "Space" | "Enter") {
    if (action === "click") await trigger.click();
    else await trigger.press(action);
    await input.waitFor();
    const disabled = await submit.isDisabled();
    expect(changed ? !disabled : disabled, "An empty reply has an inactive submit button").toBe(
      true,
    );
    await check("");
    await expect
      .poll(() => trigger.evaluate((el) => getComputedStyle(el).color))
      .toBe("rgba(0, 0, 0, 0.9)");
    const header = form.getByTestId("form-header");
    await header.getByText(readerName, { exact: true }).waitFor();
    await expect.poll(() => header.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    expect(await header.getByText(/Add your expertise/).isVisible()).toBe(true);
    expect(await header.getByTestId("replying-to").count()).toBe(0);
    const portrait = form.getByTestId("avatar-background");
    expect(await portrait.innerText()).toBe("HR");
    const avatar = await box(portrait);
    const bounds = await box(row);
    const field = await box(form.getByTestId("form-editor"));
    expect((await box(form)).height, "Scroll target excludes the gap below the reply").toBe(
      phone ? 168 : 160,
    );
    const send = await box(submit);
    const discard = await box(cancel);
    expect([avatar.width, avatar.height]).toEqual([32, 32]);
    expect(avatar.x - bounds.x).toBeCloseTo(phone ? 32 : 36);
    expect(avatar.y - bounds.y).toBeCloseTo(phone ? 108.875 : 116.5);
    expect(field.x - avatar.x).toBeCloseTo(phone ? 40 : 44);
    expect(field.y - avatar.y).toBeCloseTo(phone ? 48 : 40);
    expect(bounds.x + bounds.width - field.x - field.width).toBeCloseTo(9);
    expect(field.height).toBe(120);
    expect(send.height).toBe(40);
    if (!phone) expect(send.width).toBe(100);
    expect(field.x + field.width - send.x - send.width).toBeCloseTo(phone ? 4 : 8);
    expect(field.y + field.height - send.y - send.height).toBeCloseTo(phone ? 4 : 8);
    expect(send.x - discard.x - discard.width).toBeCloseTo(16);
  }

  if (!shortcut) {
    await open("click");
    await capture(page, "empty");
    await trigger.click();
    await form.waitFor({ state: "hidden" });
    expect(await focused(trigger)).toBe(true);
    await open("Enter");
    await page.keyboard.type("Maybe");
    await check("Maybe");
    await input.press("Control+a");
    await input.press("Backspace");
    await check("");
    await capture(page, "cleared");
    await input.fill("Discard this");
    await input.press("Escape");
    await form.waitFor({ state: "hidden" });
    expect(await bodyFocus()).toBe(true);
    await open("Space");
    await input.fill("Discard this too");
    await cancel.hover();
    await capture(page, "cancel");
    await cancel.click();
    await form.waitFor({ state: "hidden" });
    expect(await bodyFocus()).toBe(true);
    expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual([opener]);
    expect(writes).toHaveLength(0);
  }
  await open(shortcut ? "Enter" : "click");
  await input.fill(reply);
  await check(reply);
  await capture(page, scene + "-filled");

  // Observe the real request while the editor is waiting for its response.
  const match = (url: URL) => url.pathname.replace(/\/?$/, "/") === membersComments;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    match,
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  let pending: Request;
  try {
    [pending] = await Promise.all([
      page.waitForRequest((req) => req.method() === "POST" && match(new URL(req.url()))),
      shortcut ? input.press("Control+Enter") : submit.click(),
    ]);
    expect(pending.postDataJSON().comments).toEqual([
      {
        post_id: post.id,
        parent_id: parent.id,
        status: "published",
        html: "<p>" + reply + (shortcut ? "<br>" : "") + "</p>",
      },
    ]);
    await form.getByTestId("button-spinner").waitFor();
    await expect
      .poll(() =>
        input.evaluate((el) =>
          el instanceof HTMLTextAreaElement
            ? el.readOnly
            : el.getAttribute("contenteditable") === "false",
        ),
      )
      .toBe(true);
    expect(await submit.isEnabled()).toBe(true);
    expect(await cancel.isEnabled()).toBe(true);
    expect(await root.getByTestId("count").innerText()).toBe("1 comment");
    await capture(page, scene + "-pending");
  } finally {
    release();
  }
  const response = await pending.response();
  assert(response);
  const [child] = (await json(response, 201, "Reply to the question")).comments;
  const saved = {
    id: child.id,
    parent_id: parent.id,
    in_reply_to_id: null,
    status: "published",
    html: "<p>" + reply + (shortcut ? "<br />" : "") + "</p>",
    member: expect.objectContaining({ name: readerName }),
  };
  expect(child.id).toEqual(expect.any(String));
  expect(child).toMatchObject(saved);

  async function visible(viewer: Page) {
    const discussion = thread(viewer);
    await expect.poll(() => discussion.getByTestId("count").innerText()).toBe("2 comments");
    await discussion.getByTestId("reply-form").waitFor({ state: "hidden" });
    const first = discussion.getByTestId("animated-comment").first();
    const second = first.getByTestId("animated-comment");
    expect(
      await first
        .getByTestId("comment-content")
        .allInnerTexts()
        .then((items) => items.map((item) => item.trim())),
    ).toEqual([opener, reply]);
    expect(await second.getByText(readerName, { exact: true }).isVisible()).toBe(true);
    expect(await second.locator('a[href="#ghost-comments-' + child.id + '"]').isVisible()).toBe(
      true,
    );
    const parentBox = await box(first);
    const answer = await box(second);
    expect(answer.x - parentBox.x).toBeCloseTo(phone ? 32 : 36);
    expect(answer.y - parentBox.y).toBeCloseTo(phone ? 108.875 : 116.5);
  }
  await visible(page);
  expect(await bodyFocus()).toBe(true);
  const highlight = row.getByTestId("animated-comment").locator("mark").filter({ hasText: reply });
  await expect
    .poll(() => highlight.isVisible(), { message: "Newly saved reply is highlighted" })
    .toBe(true);
  expect(await row.locator("mark").count()).toBe(1);
  await capture(page, scene + "-saved");
  await highlight.waitFor({ state: "hidden", timeout: 5000 });
  for (const viewer of [author, page]) {
    await viewer.reload();
    await visible(viewer);
    expect(await thread(viewer).getByTestId("comment-content").locator("mark").count()).toBe(0);
    const fresh = await json(
      await viewer.request.get(membersComments + "post/" + post.id + "/"),
      200,
      "Read the saved conversation",
    );
    expect(fresh.comments).toMatchObject([
      {
        id: parent.id,
        parent_id: null,
        html: question,
        member: { name: authorName },
        replies: [saved],
      },
    ]);
    await capture(viewer, scene + (viewer === author ? "-author" : "-reader"));
  }
  expect(writes).toHaveLength(1);
  page.off("request", observe);
}

test(
  "A second subscriber cancels and sends a first reply by pointer or keyboard",
  { timeout: 150_000 },
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, origin, openViewer, mailUrl }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        await setMode(staff, "all");
        const author = await openViewer();
        const reader = await openViewer();
        await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
        await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
        for (const page of [author, reader]) await loadLocalComments(page, bundle);
        for (const viewport of viewports) {
          for (const page of [author, reader]) await page.setViewportSize(viewport);
          for (const shortcut of [false, true]) await compare(staff, author, reader, shortcut);
        }
      },
      { port: 2812 },
    );
  },
);
