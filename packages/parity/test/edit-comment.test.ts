import type { Locator, Page, Request } from "playwright";
import { assert, expect, test } from "vitest";
import {
  authorName,
  checkCommentInput,
  json,
  loadLocalComments,
  membersComments,
  opener,
  readerEmail,
  readerName,
  reply,
  revision,
  setMode,
  signInReader,
  staffLogin,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { singlePostFixture } from "../publication";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const html = (text: string) => "<p>" + text + "</p>";
const linked =
  '<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> first.</p>';

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({
    animations: "disabled",
    path: `test-results/edit-comment/${target}-${scene}-${page.viewportSize()?.width}.png`,
  });
}

async function seed(
  staff: Page,
  author: Page,
  reader: Page,
  width: number,
  question = html(opener),
) {
  const [post] = (
    await json(
      await staff.request.post(admin + "posts/", {
        data: {
          posts: [{ title: "Sunday crossing " + width, html: fixture.html, status: "published" }],
        },
        params: { source: "html" },
      }),
      201,
      "Publish article",
    )
  ).posts;
  expect(post.visibility).toBe("public");
  async function add(page: Page, body: string, parent_id?: string) {
    const [comment] = (
      await json(
        await page.request.post(membersComments, {
          data: { comments: [{ post_id: post.id, html: body, parent_id }] },
        }),
        201,
        "Seed discussion",
      )
    ).comments;
    return comment.id as string;
  }
  const id = await add(author, question);
  const child = await add(reader, html(reply), id);
  return { path: "/" + post.slug + "/", postId: post.id as string, id, child };
}

type Discussion = Awaited<ReturnType<typeof seed>>;

async function checkStored(
  guest: Page,
  { id, child, postId }: Discussion,
  expected: string,
  edited: boolean,
  revisedAnswer?: string,
) {
  const result = await json(
    await guest.request.get(membersComments + "post/" + postId + "/"),
    200,
    "Read public discussion",
  );
  expect(result.comments).toEqual([
    expect.objectContaining({
      id,
      html: expected,
      parent_id: null,
      status: "published",
      member: expect.objectContaining({ name: authorName }),
      edited_at: edited ? expect.any(String) : null,
      replies: [
        expect.objectContaining({
          id: child,
          parent_id: id,
          status: "published",
          html: html(revisedAnswer ?? reply),
          edited_at: revisedAnswer ? expect.any(String) : null,
          member: expect.objectContaining({ name: readerName }),
        }),
      ],
    }),
  ]);
}

async function checkThread(page: Page, { id, child }: Discussion, text: string, edited: boolean) {
  const root = thread(page);
  const bodies = root.getByTestId("comment-content");
  await bodies.getByText(text, { exact: true }).waitFor();
  await bodies.getByText(reply, { exact: true }).waitFor();
  expect(await bodies.count()).toBe(2);
  await expect.poll(() => root.getByTestId("count").innerText()).toBe("2 comments");
  for (const [key, expectLabel] of [
    [id, edited],
    [child, false],
  ] as const) {
    const link = root.locator('a[href="#ghost-comments-' + key + '"]');
    await link.waitFor();
    expect(await link.evaluate((el) => el.parentElement!.innerText.includes("(edited)"))).toBe(
      expectLabel,
    );
  }
  expect(await root.getByText("(edited)", { exact: true }).count()).toBe(edited ? 1 : 0);
}

async function compare(page: Page, reader: Page, guest: Page, data: Discussion) {
  const { id } = data;
  const phone = page.viewportSize()?.width === 390;
  const root = thread(page);
  const row = root.getByTestId("animated-comment").first();
  const form = row.getByTestId("form");
  const field = form.getByTestId("editor");
  const submit = form.getByTestId("submit-form-button");
  const cancel = form.getByRole("button", { name: "Cancel", exact: true });
  const endpoint = membersComments + id + "/";
  const writes: string[] = [];
  function record(request: Request) {
    const path = new URL(request.url()).pathname;
    if (path.startsWith(membersComments) && request.method() !== "GET")
      writes.push(request.method() + " " + path.replace(/\/?$/, "/"));
  }
  page.on("request", record);
  async function open(text: string) {
    await row.getByTestId("more-button").first().getByRole("button").first().click();
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await checkCommentInput(field, text);
    expect(await submit.innerText()).toBe("Save");
    expect(await submit.isEnabled()).toBe(true);
    expect(await cancel.isEnabled()).toBe(true);
    expect(
      await root.getByTestId("comment-content").getByText(reply, { exact: true }).isVisible(),
    ).toBe(true);
    expect(
      await root.getByTestId("comment-content").getByText(text, { exact: true }).isVisible(),
    ).toBe(false);
    const bounds = await row.boundingBox();
    const frame = await form.getByTestId("form-editor").boundingBox();
    const save = await submit.boundingBox();
    const discard = await cancel.boundingBox();
    assert(bounds && frame && save && discard);
    expect(frame.x - bounds.x).toBeCloseTo(phone ? 40 : 44);
    expect(frame.y - bounds.y).toBeCloseTo(phone ? 27.875 : 29.25);
    expect(frame.height).toBe(120);
    expect(save.height).toBe(40);
    expect(frame.x + frame.width - save.x - save.width).toBeCloseTo(phone ? 4 : 8);
    expect(frame.y + frame.height - save.y - save.height).toBeCloseTo(phone ? 4 : 8);
    expect(save.x - discard.x - discard.width).toBeCloseTo(16);
  }

  await checkThread(page, data, opener, false);
  await checkThread(reader, data, opener, false);
  await open(opener);
  await capture(page, "opened");
  await cancel.hover();
  await expect
    .poll(() => cancel.evaluate((el) => getComputedStyle(el).color))
    .toBe("rgba(23, 23, 23, 0.7)");
  await submit.hover();
  await expect
    .poll(() => submit.evaluate((el) => getComputedStyle(el).filter))
    .toBe("brightness(1.05)");
  await page.mouse.move(0, 0);
  await page.keyboard.type(" Yes");
  await checkCommentInput(field, opener + " Yes");
  await field.press("Control+a");
  await field.press("Backspace");
  await checkCommentInput(field, "");
  await expect.poll(() => submit.isDisabled()).toBe(true);
  const disabled = await submit.isDisabled();
  expect(changed ? !disabled : disabled, "Clearing the question disables Save").toBe(true);
  expect(await cancel.isEnabled()).toBe(true);
  expect(
    await (worker
      ? field.getAttribute("placeholder")
      : field.locator("[data-placeholder]").getAttribute("data-placeholder")),
  ).toBe("Edit this comment");
  await capture(page, "empty");
  await field.press("Escape");
  await form.waitFor({ state: "hidden" });
  expect(await row.evaluate(() => document.activeElement === document.body)).toBe(true);
  await checkThread(page, data, opener, false);
  await open(opener);
  await field.fill(revision);
  await checkCommentInput(field, revision);
  await capture(page, "cancel");
  await cancel.click();
  await form.waitFor({ state: "hidden" });
  expect(await row.evaluate(() => document.activeElement === document.body)).toBe(true);
  await checkThread(page, data, opener, false);
  await checkStored(guest, data, html(opener), false);
  expect(writes).toEqual([]);

  const finalText = "Will the ferry leave at eight?";
  for (const shortcut of [false, true]) {
    const scene = shortcut ? "keyboard" : "button";
    await open(shortcut ? revision : opener);
    const text = shortcut ? finalText : revision;
    await field.fill(text);
    await checkCommentInput(field, text);
    expect(await submit.isEnabled()).toBe(true);
    // Hold the real PUT while observing the pending controls.
    const match = (url: URL) => url.pathname.replace(/\/?$/, "/") === endpoint;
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
        page.waitForRequest((req) => req.method() === "PUT" && match(new URL(req.url()))),
        shortcut ? field.press("Control+Enter") : submit.click(),
      ]);
      await form.getByTestId("button-spinner").waitFor();
      await expect
        .poll(() =>
          field.evaluate((el) =>
            el instanceof HTMLTextAreaElement
              ? el.readOnly
              : el.getAttribute("contenteditable") === "false",
          ),
        )
        .toBe(true);
      expect(await cancel.isEnabled()).toBe(true);
      expect(await submit.isEnabled()).toBe(true);
      await capture(page, scene + "-pending");
    } finally {
      release();
    }
    const response = await pending.response();
    assert(response);
    // The editor inserts a hard break before the window shortcut submits.
    expect(response.request().postDataJSON().comments[0].html).toBe(
      html(text + (shortcut ? "<br>" : "")),
    );
    const expected = html(text + (shortcut ? "<br />" : ""));
    const [saved] = (await json(response, 200, "Update the question")).comments;
    expect(saved).toMatchObject({
      id,
      html: expected,
      edited_at: expect.any(String),
      status: "published",
    });
    await form.waitFor({ state: "hidden" });
    await checkThread(page, data, text, true);
    await capture(page, scene);
    for (const actor of [guest, reader]) {
      const denial = await actor.request.put(endpoint, {
        data: { comments: [{ html: html("Changed") }] },
      });
      expect(denial.status()).toBe(actor === guest ? 401 : 403);
    }
    await checkStored(guest, data, expected, true);
    for (const viewer of [page, reader]) {
      await viewer.reload();
      await checkThread(viewer, data, text, true);
    }
    await capture(reader, scene + "-reader");
    expect(writes).toEqual(Array(shortcut ? 2 : 1).fill("PUT " + endpoint));
  }
  page.off("request", record);

  // A shortcut on unchanged text must not turn an existing link into plain text.
  const [original] = (
    await json(
      await page.request.put(endpoint, { data: { comments: [{ html: linked }] } }),
      200,
      "Seed a labeled link",
    )
  ).comments;
  expect(original.html).toBe(linked);
  await page.reload();
  await root.getByRole("link", { name: "the route", exact: true }).waitFor();
  await open("Check the route first.");
  const [updated] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "PUT" &&
        new URL(res.url()).pathname.replace(/\/?$/, "/") === endpoint,
    ),
    field.press("Control+Enter"),
  ]);
  const [saved] = (await json(updated, 200, "Submit without retyping the linked text")).comments;
  expect(saved.html).toBe(original.html.replace("</p>", "<br /></p>"));
  await checkStored(guest, data, saved.html, true);
  await reader.reload();
  await thread(reader).getByRole("link", { name: "the route", exact: true }).waitFor();
}

async function checkRoute(container: Locator) {
  const link = container.locator("a");
  expect(await link.count()).toBe(1);
  expect(await link.innerText()).toBe("the route");
  expect(await link.isVisible()).toBe(true);
  expect(await link.getAttribute("href")).toBe("/maps/");
  expect(await link.getAttribute("target")).toBe("_blank");
  expect(await link.getAttribute("rel")).toBe("ugc noopener noreferrer nofollow");
  expect(
    await link.evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.color, style.textDecorationLine];
    }),
  ).toEqual(["rgb(255, 26, 117)", "underline"]);
}

// A line break adds nothing to Range.toString(), so the text offset alone
// cannot distinguish a caret just before the break from one just after it.
async function breaksBeforeCaret(editor: Locator) {
  return editor.evaluate((el) => {
    const selection = document.getSelection()!;
    const prefix = document.createRange();
    prefix.selectNodeContents(el);
    prefix.setEnd(selection.focusNode!, selection.focusOffset);
    return prefix.cloneContents().querySelectorAll("br").length;
  });
}

async function checkSavedRoute(page: Page, hasBreak: boolean) {
  const question = thread(page).getByTestId("comment-content").first();
  await checkRoute(question);
  expect(await question.locator("br").count()).toBe(hasBreak ? 1 : 0);
}

async function editLinkedQuestion(
  author: Page,
  reader: Page,
  guest: Page,
  data: Discussion,
  action: "save" | "keyboard" | "reopen",
) {
  const { id, child } = data;
  const shortcut = action === "keyboard";
  const reopen = action === "reopen";
  const hasBreak = shortcut || reopen;
  const scene = "link-" + action;
  const original = "Check the route first.";
  const ending = shortcut ? "first." : "before boarding.";
  const text = "Check the route " + ending;
  const body = linked.replace("first.", ending + (hasBreak ? "<br>" : ""));
  const stored = body.replace("<br>", "<br />");
  const endpoint = membersComments + id + "/";
  const row = thread(author).getByTestId("animated-comment").first();
  const form = row.getByTestId("form");
  const editor = form.getByTestId("editor");
  const writes: Request[] = [];
  function record(req: Request) {
    if (new URL(req.url()).pathname.startsWith(membersComments) && req.method() !== "GET")
      writes.push(req);
  }
  author.on("request", record);
  await row.getByTestId("more-button").first().getByRole("button").first().click();
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await checkCommentInput(editor, original);
  await checkRoute(editor);
  expect(await breaksBeforeCaret(editor)).toBe(reopen ? 1 : 0);
  if (reopen) {
    await capture(author, scene + "-opened");
    await author.keyboard.press("ArrowLeft");
    await checkCommentInput(editor, original);
    expect(await breaksBeforeCaret(editor)).toBe(0);
  }
  if (!shortcut) {
    for (let i = 0; i < "first.".length; i++) await editor.press("Backspace");
    await author.keyboard.type("before boarding.");
    await checkCommentInput(editor, text);
    await checkRoute(editor);
  }
  await capture(author, scene + "-editor");
  const [response] = await Promise.all([
    author.waitForResponse(
      (res) =>
        res.request().method() === "PUT" &&
        new URL(res.url()).pathname.replace(/\/?$/, "/") === endpoint,
    ),
    shortcut
      ? editor.press("Control+Enter")
      : form.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  expect(new URL(response.url()).pathname).toBe(endpoint);
  const sent = response.request().postDataJSON();
  if (changed) {
    const observed = sent.comments[0];
    observed.html = reopen
      ? observed.html.replace("<br>", "")
      : observed.html.replace("/maps/", "/other/");
  }
  expect
    .soft(
      sent,
      reopen ? "Save keeps the existing break" : "The submitted link keeps its destination",
    )
    .toEqual({ comments: [{ id, html: body }] });
  expect((await json(response, 200, "Edit the linked question")).comments).toMatchObject([
    {
      id,
      html: stored,
      edited_at: expect.any(String),
      replies: [{ id: child, parent_id: id, html: html(reply) }],
    },
  ]);
  await form.waitFor({ state: "hidden" });
  await checkThread(author, data, text, true);
  await checkSavedRoute(author, hasBreak);
  await capture(author, scene + "-saved");
  for (const actor of [guest, reader]) {
    const denial = await actor.request.put(endpoint, {
      data: { comments: [{ id, html: html("Changed") }] },
    });
    expect(denial.status()).toBe(actor === guest ? 401 : 403);
  }
  await checkStored(guest, data, stored, true);
  for (const viewer of [author, reader]) {
    await viewer.reload();
    await checkThread(viewer, data, text, true);
    await checkSavedRoute(viewer, hasBreak);
    await capture(viewer, scene + (viewer === author ? "-author" : "-reader"));
  }
  author.off("request", record);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toBe(response.request());
}

test("Edit words after a link before and after saving a break with Ctrl+Enter", async () => {
  await withReplyReaders(2883, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    for (const shortcut of [false, true]) {
      const data = await seed(staff, author, reader, author.viewportSize()!.width, linked);
      await checkStored(guest, data, linked, false);
      for (const viewer of [author, reader]) {
        await viewer.goto(data.path);
        await checkThread(viewer, data, "Check the route first.", false);
        await checkSavedRoute(viewer, false);
      }
      await editLinkedQuestion(author, reader, guest, data, shortcut ? "keyboard" : "save");
      if (shortcut) await editLinkedQuestion(author, reader, guest, data, "reopen");
    }
  });
});

test.runIf(!changed)(
  "Saving a question picks up an answer revised while the editor was open",
  async () => {
    await withReplyReaders(2852, async (staff, author, reader, _authorId, openViewer) => {
      const data = await seed(staff, author, reader, author.viewportSize()!.width);
      await author.goto(data.path);
      await checkThread(author, data, opener, false);
      const root = thread(author);
      const row = root.getByTestId("animated-comment").first();
      await row.getByTestId("more-button").first().getByRole("button").first().click();
      await row.getByRole("button", { name: "Edit", exact: true }).click();
      const form = row.getByTestId("form");
      const editor = form.getByTestId("editor");
      await checkCommentInput(editor, opener);
      await editor.fill(revision);

      const answer = "The Sunday crossing leaves at nine.";
      const update = await reader.request.put(membersComments + data.child + "/", {
        data: { comments: [{ id: data.child, html: html(answer) }] },
      });
      expect((await json(update, 200, "Revise the answer")).comments).toMatchObject([
        { id: data.child, parent_id: data.id, html: html(answer) },
      ]);
      expect(await root.getByText(reply, { exact: true }).isVisible()).toBe(true);
      const [response] = await Promise.all([
        author.waitForResponse(
          (res) =>
            res.request().method() === "PUT" &&
            new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments + data.id + "/",
        ),
        form.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      expect((await json(response, 200, "Save the question")).comments).toMatchObject([
        {
          id: data.id,
          html: html(revision),
          replies: [{ id: data.child, parent_id: data.id, html: html(answer) }],
        },
      ]);
      await form.waitFor({ state: "hidden" });
      await expect
        .poll(() => root.getByTestId("comment-content").allInnerTexts())
        .toEqual([revision, answer]);
      expect(await root.getByText("(edited)", { exact: true }).count()).toBe(2);
      expect(await root.getByTestId("count").innerText()).toBe("2 comments");
      await checkStored(await openViewer(), data, html(revision), true, answer);
    });
  },
);

test(
  "The author edits a saved question without disturbing another subscriber's reply",
  { timeout: 120_000 },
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
        for (const page of [author, reader]) await loadLocalComments(page, bundle);
        for (const viewport of viewports) {
          const data = await seed(staff, author, reader, viewport.width);
          for (const page of [author, reader]) {
            await page.setViewportSize(viewport);
            await page.goto(data.path);
            await thread(page).getByText(reply, { exact: true }).waitFor();
          }
          await compare(author, reader, guest, data);
        }
      },
      { port: 2808 },
    );
  },
);
