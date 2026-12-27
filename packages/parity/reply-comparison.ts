import type { Locator, Page, Request } from "playwright";
import { assert, expect } from "vitest";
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
} from "./comment-fixture";
import { fixture } from "./fixture";
import { admin, withMemberPublication, worker } from "./member-helpers";
import { viewports } from "./newsletter-editor-helpers";
import { singlePostFixture } from "./publication";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";

async function capture(folder: string, page: Page, scene: string) {
  if (changed) return;
  await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({
    animations: "disabled",
    path: `test-results/${folder}/${target}-${scene}-${page.viewportSize()?.width}.png`,
  });
}

async function box(item: Locator) {
  // Compare positions in the discussion document while the page scrolls to the form.
  return item.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x: x + window.scrollX, y: y + window.scrollY, width, height };
  });
}

type Answer = {
  html: string;
  text: string;
  preview: string;
  // Vertical distance from the answer to its reply, including any wrapped lines.
  offset: { desktop: number; phone: number };
};

async function compare(
  staff: Page,
  author: Page,
  reader: Page,
  shortcut: boolean,
  answer?: Answer,
) {
  const folder = answer ? "nested-reply" : "first-reply";
  const page = answer ? author : reader;
  const sender = answer ? authorName : readerName;
  const message = answer ? "Thank you." : reply;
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
  const prior = [];
  const before = [opener];
  if (answer) {
    const [original] = (
      await json(
        await reader.request.post(membersComments, {
          data: { comments: [{ post_id: post.id, parent_id: parent.id, html: answer.html }] },
        }),
        201,
        "Answer the question",
      )
    ).comments;
    const saved = {
      id: original.id,
      parent_id: parent.id,
      in_reply_to_id: null,
      status: "published",
      html: answer.html,
      member: { name: readerName },
    };
    expect(original.id).toEqual(expect.any(String));
    expect(original).toMatchObject(saved);
    prior.push(saved);
    before.push(answer.text);
  }
  const immediate = prior[0]?.id;
  const initialCount = answer ? "2 comments" : "1 comment";
  const offsets = answer?.offset ?? { desktop: 116.5, phone: 108.875 };
  const offset = phone ? offsets.phone : offsets.desktop;
  for (const viewer of [author, reader]) {
    await viewer.goto("/" + post.slug + "/");
    await thread(viewer)
      .getByTestId("comment-content")
      .getByText(opener, { exact: true })
      .waitFor();
    await expect.poll(() => thread(viewer).getByTestId("count").innerText()).toBe(initialCount);
    await expect
      .poll(() => thread(viewer).getByTestId("comment-content").allInnerTexts())
      .toEqual(before);
  }

  const root = thread(page);
  const questionRow = root.getByTestId("animated-comment").first();
  const row = answer ? questionRow.getByTestId("animated-comment").first() : questionRow;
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
    expect(
      changed && !answer ? !disabled : disabled,
      "An empty reply has an inactive submit button",
    ).toBe(true);
    await check("");
    await expect
      .poll(() => trigger.evaluate((el) => getComputedStyle(el).color))
      .toBe("rgba(0, 0, 0, 0.9)");
    const header = form.getByTestId("form-header");
    await header.getByText(sender, { exact: true }).waitFor();
    await expect.poll(() => header.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    expect(await header.getByText(/Add your expertise/).isVisible()).toBe(true);
    const portrait = form.getByTestId("avatar-background");
    expect(await portrait.innerText()).toBe(answer ? "FP" : "HR");
    const avatar = await box(portrait);
    const bounds = await box(row);
    const field = await box(form.getByTestId("form-editor"));
    const snippet = header.getByTestId("replying-to");
    if (answer) {
      expect(await snippet.isVisible(), "Identify the immediate reply").toBe(true);
      const label = await snippet.textContent();
      expect(
        changed ? "Reply to:\u00a0" + opener : label,
        "Preview the reply instead of the original question",
      ).toBe("Reply to:\u00a0" + answer.preview);
      const line = await box(snippet);
      expect(field.width, "Match the width inside Ghost’s discussion frame").toBe(
        phone ? 228 : 595,
      );
      expect(line.x).toBeCloseTo(field.x);
      expect(line.y - avatar.y).toBeCloseTo(phone ? 39.75 : 23.25);
      expect(line.height).toBeCloseTo(phone ? 17.875 : 19.25);
      expect(line.width).toBeCloseTo(field.width + 1);
    } else expect(await snippet.count()).toBe(0);
    const headerHeight = answer ? (phone ? 68 : 56) : phone ? 48 : 40;
    expect((await box(form)).height, "Scroll target excludes the gap below the reply").toBe(
      headerHeight + 120,
    );
    const send = await box(submit);
    const discard = await box(cancel);
    expect([avatar.width, avatar.height]).toEqual([32, 32]);
    expect(avatar.x - bounds.x).toBeCloseTo(phone ? 32 : 36);
    expect(avatar.y - bounds.y).toBeCloseTo(offset);
    expect(field.x - avatar.x).toBeCloseTo(phone ? 40 : 44);
    expect(field.y - avatar.y).toBeCloseTo(headerHeight);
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
    await capture(folder, page, "empty");
    await trigger.click();
    await form.waitFor({ state: "hidden" });
    expect(await focused(trigger)).toBe(true);
    await open("Enter");
    await page.keyboard.type("Maybe");
    await check("Maybe");
    await input.press("Control+a");
    await input.press("Backspace");
    await check("");
    await capture(folder, page, "cleared");
    await input.fill("Discard this");
    await input.press("Escape");
    await form.waitFor({ state: "hidden" });
    expect(await bodyFocus()).toBe(true);
    await open("Space");
    await input.fill("Discard this too");
    await cancel.hover();
    await capture(folder, page, "cancel");
    await cancel.click();
    await form.waitFor({ state: "hidden" });
    expect(await bodyFocus()).toBe(true);
    expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual(before);
    expect(writes).toHaveLength(0);
  }
  await open(shortcut ? "Enter" : "click");
  await input.fill(message);
  await check(message);
  await capture(folder, page, scene + "-filled");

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
        ...(answer && { in_reply_to_id: immediate }),
        status: "published",
        html: "<p>" + message + (shortcut ? "<br>" : "") + "</p>",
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
    expect(await root.getByTestId("count").innerText()).toBe(initialCount);
    await capture(folder, page, scene + "-pending");
  } finally {
    release();
  }
  const response = await pending.response();
  assert(response);
  const [child] = (await json(response, 201, "Publish the reply")).comments;
  const saved = {
    id: child.id,
    parent_id: parent.id,
    in_reply_to_id: immediate ?? null,
    in_reply_to_snippet: answer?.text ?? null,
    status: "published",
    html: "<p>" + message + (shortcut ? "<br />" : "") + "</p>",
    member: expect.objectContaining({ name: sender }),
  };
  expect(child.id).toEqual(expect.any(String));
  expect(child).toMatchObject(saved);

  async function visible(viewer: Page) {
    const discussion = thread(viewer);
    await expect
      .poll(() => discussion.getByTestId("count").innerText())
      .toBe(answer ? "3 comments" : "2 comments");
    await discussion.getByTestId("reply-form").waitFor({ state: "hidden" });
    const first = discussion.getByTestId("animated-comment").first();
    const respondingTo = answer ? first.getByTestId("animated-comment").first() : first;
    const childRow = respondingTo.getByTestId("animated-comment");
    if (answer) {
      expect(
        await respondingTo.locator('a[href="#ghost-comments-' + immediate + '"]').isVisible(),
      ).toBe(true);
      expect(await respondingTo.getByText(readerName, { exact: true }).isVisible()).toBe(true);
    }
    expect(
      await first
        .getByTestId("comment-content")
        .allInnerTexts()
        .then((items) => items.map((item) => item.trim())),
    ).toEqual([...before, message]);
    expect(await childRow.getByText(sender, { exact: true }).isVisible()).toBe(true);
    expect(await childRow.locator('a[href="#ghost-comments-' + child.id + '"]').isVisible()).toBe(
      true,
    );
    const parentBox = await box(respondingTo);
    const savedBox = await box(childRow);
    expect(savedBox.x - parentBox.x).toBeCloseTo(phone ? 32 : 36);
    expect(savedBox.y - parentBox.y).toBeCloseTo(offset);
  }
  await visible(page);
  expect(await bodyFocus()).toBe(true);
  const highlight = row
    .getByTestId("animated-comment")
    .locator("mark")
    .filter({ hasText: message });
  await expect
    .poll(() => highlight.isVisible(), { message: "Newly saved reply is highlighted" })
    .toBe(true);
  expect(await questionRow.locator("mark").count()).toBe(1);
  await capture(folder, page, scene + "-saved");
  await highlight.waitFor({ state: "hidden", timeout: 5000 });
  for (const viewer of [author, reader]) {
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
        replies: [...prior, saved],
      },
    ]);
    await capture(folder, viewer, scene + (viewer === author ? "-author" : "-reader"));
  }
  expect(writes).toHaveLength(1);
  page.off("request", observe);
}

export async function withReplyReaders(
  port: number,
  run: (
    staff: Page,
    author: Page,
    reader: Page,
    authorId: string,
    openViewer: () => Promise<Page>,
  ) => Promise<void>,
) {
  await withMemberPublication(
    async ({ page: staff, password, origin, openViewer, mailUrl }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      await setMode(staff, "all");
      const author = await openViewer();
      const reader = await openViewer();
      const authorId = await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
      for (const page of [author, reader]) await loadLocalComments(page, bundle);
      for (const viewport of viewports) {
        for (const page of [author, reader]) await page.setViewportSize(viewport);
        await run(staff, author, reader, authorId, openViewer);
      }
    },
    { port },
  );
}

export async function compareReplies(port: number, answers?: { button: Answer; keyboard: Answer }) {
  await withReplyReaders(port, async (staff, author, reader) => {
    await compare(staff, author, reader, false, answers?.button);
    await compare(staff, author, reader, true, answers?.keyboard);
  });
}
