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
import { checkLanding } from "../comment-links";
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
  const direct = scene.startsWith("highlight-");
  // Preserve the landing position and let the temporary mark fade naturally.
  if (!direct)
    await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({
    // Finish the other subscriber's plain article fade before comparing it.
    animations: direct && new URL(page.url()).hash ? "allow" : "disabled",
    path: `test-results/edit-comment/${target}-${scene}-${page.viewportSize()?.width}.png`,
  });
}

async function seed(
  staff: Page,
  author: Page,
  reader: Page,
  width: number,
  question = html(opener),
  answer = html(reply),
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
  const child = await add(reader, answer, id);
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
          in_reply_to_id: null,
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

async function checkRoute(container: Locator, destinations = ["/maps/"]) {
  const links = container.locator("a");
  expect(await links.count()).toBe(destinations.length);
  for (const [index, href] of destinations.entries()) {
    await checkRouteLink(links.nth(index), href);
  }
}

async function checkRouteLink(link: Locator, href: string) {
  expect(await link.innerText()).toBe("the route");
  expect(await link.isVisible()).toBe(true);
  expect(await link.getAttribute("href")).toBe(href);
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

const firstLine = "Check the route first.";
const ticket = "Bring a ticket.";
const replaceEnding = { remove: "first.", type: "before boarding.", ending: "before boarding." };
const edits = {
  save: replaceEnding,
  answer: replaceEnding,
  keyboard: { remove: "", type: "", ending: "first.<br>" },
  reopen: { ...replaceEnding, ending: "before boarding.<br>" },
  append: { remove: "", type: ticket, ending: "first.<br>Bring a ticket." },
  revise: { remove: "ticket.", type: "pass.", ending: "first.<br>Bring a pass." },
};

type Timing = "during" | "after";
const timedPages = new WeakSet<Page>();

async function followLink(page: Page, path: string, id: string, timing: Timing, answer: boolean) {
  const scene = "highlight-" + (answer ? "answer-" : "question-") + timing;
  const address = new URL(path + "#ghost-comments-" + id, page.url()).href;
  const root = thread(page);
  const body = root.getByTestId("comment-content").nth(answer ? 1 : 0);
  const marks = root.locator("mark:visible");
  async function checkMark(text?: string) {
    expect(page.url()).toBe(address);
    expect(await marks.allInnerTexts()).toEqual(text ? [text] : []);
    if (text) await checkRoute(marks);
  }
  async function land(text: string) {
    await body.locator("mark").waitFor({ timeout: 5000 });
    await checkLanding(page, body);
    await checkMark(text);
  }
  async function fade() {
    await body.locator("mark").waitFor({ state: "detached", timeout: 5000 });
    await checkMark();
  }
  if (!timedPages.has(page)) {
    await page.clock.install();
    timedPages.add(page);
  }
  await page.goto(address);
  await land(firstLine);
  // Screenshots and keyboard input can outlast the three-second highlight on
  // a busy machine. Hold browser time only for the quick edit, then let the
  // original timeout remove the mark. The later edit waits for a real fade.
  if (timing === "during") await page.clock.pauseAt(await page.evaluate(() => Date.now() + 150));
  else await fade();
  await capture(page, scene + "-before");
  return {
    scene,
    async beforeEdit() {
      await checkMark(timing === "during" ? firstLine : undefined);
    },
    async editing() {
      if (timing === "during") await page.clock.runFor(100);
      await checkMark();
    },
    async saved() {
      await checkMark(timing === "during" ? "Check the route before boarding." : undefined);
      await capture(page, scene + "-saved");
      if (timing === "during") {
        await page.clock.resume();
        await fade();
      }
    },
    async reloaded(viewer: Page, text: string) {
      if (viewer === page) return land(text);
      expect(new URL(viewer.url()).hash).toBe("");
      expect(await thread(viewer).locator("mark").count()).toBe(0);
    },
  };
}

type DirectVisit = Awaited<ReturnType<typeof followLink>>;

async function openEdit(
  author: Page,
  reader: Page,
  guest: Page,
  id: string,
  answer = false,
  visit?: DirectVisit,
) {
  const endpoint = membersComments + id + "/";
  const row = thread(author)
    .getByTestId("animated-comment")
    .nth(answer ? 1 : 0);
  const form = row.getByTestId("form");
  const editor = form.getByTestId("editor");
  const requests: Request[] = [];
  function record(req: Request) {
    if (new URL(req.url()).pathname.startsWith(membersComments)) requests.push(req);
  }
  author.on("request", record);
  await row.getByTestId("more-button").first().getByRole("button").first().click();
  const edit = row.getByRole("button", { name: "Edit", exact: true });
  await edit.waitFor();
  expect(await row.getByRole("button", { name: "Delete", exact: true }).isVisible()).toBe(true);
  await visit?.beforeEdit();
  await edit.click();
  await author.mouse.move(0, 0);
  await editor.waitFor();
  await visit?.editing();
  expect(await editor.locator("mark").count()).toBe(0);
  expect(await form.getByRole("button", { name: "Cancel", exact: true }).isEnabled()).toBe(true);
  expect(await form.getByRole("button", { name: "Save", exact: true }).isEnabled()).toBe(true);

  async function save(
    body: string,
    mutation: { label: string; alter: (html: string) => string },
    shortcut = false,
  ) {
    const stored = body.replace("<br>", "<br />");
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
    expect(new URL(response.url()).search).toBe("");
    const sent = response.request().postDataJSON();
    if (changed) {
      const observed = sent.comments[0];
      observed.html = mutation.alter(observed.html);
    }
    expect.soft(sent, mutation.label).toEqual({ comments: [{ id, html: body }] });
    const { comments } = await json(response, 200, "Save the formatted comment");
    expect(comments).toMatchObject([{ id, html: stored, edited_at: expect.any(String) }]);
    await form.waitFor({ state: "hidden" });
    expect(await row.evaluate(() => document.activeElement === document.body)).toBe(true);
    await visit?.saved();
    for (const actor of [guest, reader]) {
      const denial = await actor.request.put(endpoint, {
        data: { comments: [{ id, html: html("Changed") }] },
      });
      expect(denial.status()).toBe(actor === guest ? 401 : 403);
    }
    expect(requests).toHaveLength(1);
    expect(requests[0]).toBe(response.request());
    return { comments, stored };
  }

  function checkWritesAfterReload() {
    author.off("request", record);
    expect(requests.filter((request) => request.method() !== "GET")).toHaveLength(1);
  }
  return { row, editor, save, checkWritesAfterReload };
}

async function editRoute(
  author: Page,
  reader: Page,
  guest: Page,
  id: string,
  action: keyof typeof edits,
  visit?: DirectVisit,
) {
  const shortcut = action === "keyboard";
  const { remove, type, ending } = edits[action];
  const hasBreak = ending.includes("<br>");
  const savedBreak = hasBreak && !shortcut;
  const scene = visit?.scene ?? "link-" + action;
  const original = firstLine + (action === "revise" ? ticket : "");
  const text = "Check the route " + ending.replace("<br>", "");
  const body = linked.replace("first.", ending);
  const { row, editor, save, checkWritesAfterReload } = await openEdit(
    author,
    reader,
    guest,
    id,
    action === "answer",
    visit,
  );
  await checkCommentInput(editor, original);
  await checkRoute(editor);
  expect(await breaksBeforeCaret(editor)).toBe(savedBreak ? 1 : 0);
  if (action === "answer") {
    expect(await row.getByText("Thank you.", { exact: true }).isVisible()).toBe(true);
  }
  if (visit || savedBreak || action === "answer") await capture(author, scene + "-opened");
  if (action === "reopen") {
    await author.keyboard.press("ArrowLeft");
    await checkCommentInput(editor, original);
    expect(await breaksBeforeCaret(editor)).toBe(0);
  }
  if (!shortcut) {
    for (let i = 0; i < remove.length; i++) await author.keyboard.press("Backspace");
    await author.keyboard.type(type);
    await checkCommentInput(editor, text);
    await checkRoute(editor);
    expect(await breaksBeforeCaret(editor)).toBe(
      action === "append" || action === "revise" ? 1 : 0,
    );
  }
  await capture(author, scene + "-editor");
  const { comments, stored } = await save(
    body,
    savedBreak
      ? {
          label: "Save keeps the existing break",
          alter: (value) => value.replace("<br>", ""),
        }
      : {
          label: "The submitted link keeps its destination",
          alter: (value) => value.replace("/maps/", "/other/"),
        },
    shortcut,
  );
  return { comments, text, stored, scene, hasBreak, checkWritesAfterReload };
}

async function editLinkedQuestion(
  author: Page,
  reader: Page,
  guest: Page,
  data: Discussion,
  action: Exclude<keyof typeof edits, "answer">,
  visit?: DirectVisit,
) {
  const { id, child } = data;
  const { comments, text, stored, scene, hasBreak, checkWritesAfterReload } = await editRoute(
    author,
    reader,
    guest,
    id,
    action,
    visit,
  );
  expect(comments).toMatchObject([{ replies: [{ id: child, parent_id: id, html: html(reply) }] }]);
  async function check(page: Page) {
    await checkThread(page, data, text, true);
    await checkSavedRoute(page, hasBreak);
    if (action === "append" || action === "revise") {
      expect(await thread(page).getByTestId("comment-content").first().innerText()).toBe(
        firstLine + "\n" + (action === "append" ? ticket : "Bring a pass."),
      );
    }
  }
  await check(author);
  if (!visit) await capture(author, scene + "-saved");
  await checkStored(guest, data, stored, true);
  for (const viewer of [author, reader]) {
    await viewer.reload();
    await check(viewer);
    await visit?.reloaded(viewer, text);
    await capture(viewer, scene + (viewer === author ? "-author" : "-reader"));
  }
  checkWritesAfterReload();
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

test("Edit words on a second line after a saved link", async () => {
  await withReplyReaders(2885, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    const data = await seed(staff, author, reader, author.viewportSize()!.width, linked);
    await checkStored(guest, data, linked, false);
    for (const viewer of [author, reader]) {
      await viewer.goto(data.path);
      await checkThread(viewer, data, firstLine, false);
      await checkSavedRoute(viewer, false);
    }
    for (const action of ["keyboard", "append", "revise"] as const)
      await editLinkedQuestion(author, reader, guest, data, action);
  });
});

test("Edit a linked question during and after its highlight", async () => {
  await withReplyReaders(2897, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    for (const timing of ["during", "after"] as const) {
      const data = await seed(staff, author, reader, author.viewportSize()!.width, linked);
      await checkStored(guest, data, linked, false);
      await reader.goto(data.path);
      await checkThread(reader, data, firstLine, false);
      const visit = await followLink(author, data.path, data.id, timing, false);
      await checkThread(author, data, firstLine, false);
      await editLinkedQuestion(author, reader, guest, data, "save", visit);
    }
  });
});

async function seedLinkedAnswer(
  staff: Page,
  author: Page,
  reader: Page,
  guest: Page,
  body: string,
) {
  const question = "Which pier?";
  const response = "Thank you.";
  const { path, postId, id, child } = await seed(
    staff,
    author,
    reader,
    author.viewportSize()!.width,
    html(question),
    body,
  );
  const nested = {
    parent_id: id,
    in_reply_to_id: child,
    html: html(response),
  };
  const [last] = (
    await json(
      await author.request.post(membersComments, {
        data: { comments: [{ post_id: postId, ...nested }] },
      }),
      201,
      "Respond to the linked answer",
    )
  ).comments;
  expect(last.id).toEqual(expect.any(String));
  expect(new Set([id, child, last.id]).size).toBe(3);
  const answer = {
    id: child,
    parent_id: id,
    in_reply_to_id: null,
    member: { name: readerName },
    status: "published",
    html: body,
    edited_at: null,
  };
  async function read(expected: object) {
    const result = await json(
      await guest.request.get(membersComments + "post/" + postId + "/"),
      200,
      "Read the public thread",
    );
    expect(result.comments).toMatchObject([
      {
        id,
        html: html(question),
        member: { name: authorName },
        status: "published",
        parent_id: null,
        edited_at: null,
        replies: [
          expected,
          {
            ...nested,
            id: last.id,
            member: { name: authorName },
            status: "published",
            edited_at: null,
          },
        ],
      },
    ]);
  }
  async function check(page: Page, text: string, edited: boolean, destinations?: string[]) {
    const root = thread(page);
    const bodies = root.getByTestId("comment-content");
    await expect.poll(() => bodies.allInnerTexts()).toEqual([question, text, response]);
    expect(await root.getByTestId("count").innerText()).toBe("3 comments");
    await checkRoute(bodies.nth(1), destinations);
    expect(await bodies.locator("br").count()).toBe(0);
    const rows = root.getByTestId("animated-comment");
    for (const [i, key] of [id, child, last.id].entries()) {
      const row = rows.nth(i);
      expect(await row.getByTestId("animated-comment").count()).toBe(2 - i);
      const link = row.locator('a[href="#ghost-comments-' + key + '"]');
      expect(await link.evaluate((el) => el.parentElement!.innerText.includes("(edited)"))).toBe(
        edited && i === 1,
      );
    }
  }
  await read(answer);
  return { path, child, answer, check, read };
}

async function editLinkedAnswer(
  staff: Page,
  author: Page,
  reader: Page,
  guest: Page,
  timing?: Timing,
) {
  const { path, child, answer, check, read } = await seedLinkedAnswer(
    staff,
    author,
    reader,
    guest,
    linked,
  );
  await author.goto(path);
  await check(author, firstLine, false);
  const visit = timing ? await followLink(reader, path, child, timing, true) : undefined;
  if (!visit) await reader.goto(path);
  await check(reader, firstLine, false);
  const { comments, text, stored, scene, checkWritesAfterReload } = await editRoute(
    reader,
    author,
    guest,
    child,
    "answer",
    visit,
  );
  const revised = { ...answer, html: stored, edited_at: expect.any(String) };
  expect(comments).toMatchObject([revised]);
  await check(reader, text, true);
  if (!visit) await capture(reader, scene + "-saved");
  await read(revised);
  for (const viewer of [author, reader]) {
    await viewer.reload();
    await check(viewer, text, true);
    await visit?.reloaded(viewer, text);
    await capture(viewer, scene + (viewer === author ? "-author" : "-reader"));
  }
  checkWritesAfterReload();
}

test("Edit words after a link in a direct answer with a response", async () => {
  await withReplyReaders(2887, async (staff, author, reader, _id, openViewer) => {
    await editLinkedAnswer(staff, author, reader, await openViewer());
  });
});

test("Edit a linked answer during and after its highlight", async () => {
  await withReplyReaders(2899, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    for (const timing of ["during", "after"] as const)
      await editLinkedAnswer(staff, author, reader, guest, timing);
  });
});

const destinations = ["/maps/", "/updates/"];
function twoRoutes(middle: string, end: string) {
  const link = (href: string) =>
    '<a target="_blank" rel="ugc noopener noreferrer nofollow" href="' + href + '">the route</a>';
  return {
    text: "Check the route " + middle + " and the route " + end,
    body: html("Check " + link("/maps/") + " " + middle + " and " + link("/updates/") + " " + end),
  };
}

const initialRoutes = twoRoutes("first", "again.");

async function editTwoLinks(
  writer: Page,
  other: Page,
  guest: Page,
  id: string,
  targetRow: "question" | "answer",
  check: (viewer: Page, text: string, edited: boolean) => Promise<void>,
  verify: (comments: unknown, stored: string) => Promise<void>,
) {
  let current = initialRoutes;
  for (const between of [true, false]) {
    const scene = "two-links-" + targetRow + (between ? "-between" : "-after");
    const next = twoRoutes("today", between ? "again." : "tomorrow.");
    const suffix = between ? " and the route again." : "";
    const remove = between ? "first" : "again.";
    const type = between ? "today" : "tomorrow.";
    await capture(writer, scene + "-before");
    const { row, editor, save, checkWritesAfterReload } = await openEdit(
      writer,
      other,
      guest,
      id,
      targetRow === "answer",
    );
    await checkCommentInput(editor, current.text);
    await checkRoute(editor, destinations);
    expect(
      await row
        .getByText(targetRow === "answer" ? "Thank you." : reply, { exact: true })
        .isVisible(),
    ).toBe(true);
    await capture(writer, scene + "-opened");
    for (let i = 0; i < suffix.length; i++) await writer.keyboard.press("ArrowLeft");
    await checkCommentInput(editor, current.text, current.text.length - suffix.length);
    for (let i = 0; i < remove.length; i++) await writer.keyboard.press("Backspace");
    await writer.keyboard.type(type);
    await checkCommentInput(editor, next.text, next.text.length - suffix.length);
    await checkRoute(editor, destinations);
    await capture(writer, scene + "-typed");
    const { comments, stored } = await save(next.body, {
      label: between
        ? "The first route still points to the map"
        : "The second route still points to updates",
      alter: (value) =>
        between ? value.replace("/maps/", "/updates/") : value.replace("/updates/", "/maps/"),
    });
    await check(writer, next.text, true);
    await capture(writer, scene + "-saved");
    await verify(comments, stored);
    for (const viewer of [writer, other]) {
      await viewer.reload();
      await check(viewer, next.text, true);
      await capture(viewer, scene + (viewer === writer ? "-writer" : "-other"));
    }
    checkWritesAfterReload();
    current = next;
  }
}

test("Edit between and after two links in a question", async () => {
  await withReplyReaders(2901, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    const data = await seed(
      staff,
      author,
      reader,
      author.viewportSize()!.width,
      initialRoutes.body,
    );
    const { id, child } = data;
    async function check(viewer: Page, text: string, edited: boolean) {
      await checkThread(viewer, data, text, edited);
      const row = thread(viewer).getByTestId("animated-comment").first();
      await checkRoute(row.getByTestId("comment-content").first(), destinations);
      expect(await row.getByTestId("animated-comment").count()).toBe(1);
    }
    await checkStored(guest, data, initialRoutes.body, false);
    for (const viewer of [author, reader]) {
      await viewer.goto(data.path);
      await check(viewer, initialRoutes.text, false);
    }
    await editTwoLinks(author, reader, guest, id, "question", check, async (comments, stored) => {
      expect(comments).toMatchObject([
        {
          parent_id: null,
          member: { name: authorName },
          status: "published",
          replies: [
            {
              id: child,
              parent_id: id,
              in_reply_to_id: null,
              html: html(reply),
              member: { name: readerName },
              edited_at: null,
            },
          ],
        },
      ]);
      await checkStored(guest, data, stored, true);
    });
  });
});

test("Edit between and after two links in a direct answer", async () => {
  await withReplyReaders(2903, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    const { path, child, answer, check, read } = await seedLinkedAnswer(
      staff,
      author,
      reader,
      guest,
      initialRoutes.body,
    );
    for (const viewer of [author, reader]) {
      await viewer.goto(path);
      await check(viewer, initialRoutes.text, false, destinations);
    }
    await editTwoLinks(
      reader,
      author,
      guest,
      child,
      "answer",
      (viewer, text, edited) => check(viewer, text, edited, destinations),
      async (comments, stored) => {
        const revised = { ...answer, html: stored, edited_at: expect.any(String) };
        expect(comments).toMatchObject([revised]);
        await read(revised);
      },
    );
  });
});

test("Save an unchanged link with a newline in its destination", async () => {
  await withReplyReaders(2905, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    const original = initialRoutes.body.replace("/maps/", "/ma&#10;ps/");
    const stored = original.replace("&#10;", "\n");
    const data = await seed(staff, author, reader, author.viewportSize()!.width, original);
    await checkStored(guest, data, stored, false);
    await author.goto(data.path);
    await checkThread(author, data, initialRoutes.text, false);
    const { editor, save, checkWritesAfterReload } = await openEdit(author, reader, guest, data.id);
    await checkCommentInput(editor, initialRoutes.text);
    await save(stored, {
      label: "A newline in the first destination stays inside the link",
      alter: (value) => value.replace("\n", "<br>"),
    });
    await checkStored(guest, data, stored, true);
    for (const viewer of [author, reader]) {
      await viewer.goto(data.path);
      await checkThread(viewer, data, initialRoutes.text, true);
      await checkRoute(thread(viewer).getByTestId("comment-content").first(), [
        "/ma\nps/",
        "/updates/",
      ]);
    }
    checkWritesAfterReload();
  });
});

const quote = "<blockquote><p>This is a quote</p><p>This is a new line</p></blockquote>";
const paragraph = "This is a new paragraph";

async function checkQuote(container: Locator, text: string) {
  const block = container.locator(":scope > blockquote");
  expect(await block.count()).toBe(1);
  expect(await block.locator(":scope > p").allInnerTexts()).toEqual([
    "This is a quote",
    "This is a new line",
  ]);
  expect(await container.locator(":scope > blockquote + p").allTextContents()).toEqual([text]);
  expect(
    await block.evaluate((el) => {
      const style = getComputedStyle(el);
      const first = el.firstElementChild!.getBoundingClientRect();
      const second = el.lastElementChild!.getBoundingClientRect();
      const after = el.nextElementSibling!.getBoundingClientRect();
      return [
        style.borderLeft,
        first.x - after.x,
        second.top - first.bottom,
        after.top - second.bottom,
      ];
    }),
  ).toEqual(["3px solid rgb(255, 26, 117)", 13, 12, 12]);
}

test("Edit the paragraph after a saved quote or save it unchanged", async () => {
  await withReplyReaders(2891, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    for (const revise of [false, true]) {
      const scene = revise ? "quote-revise" : "quote-unchanged";
      const original = quote + html(paragraph + "<br>");
      const data = await seed(staff, author, reader, author.viewportSize()!.width, original);
      const { id, child } = data;
      async function check(page: Page, text: string, edited: boolean) {
        await checkThread(page, data, text, edited);
        const row = thread(page).getByTestId("animated-comment").first();
        const question = row.getByTestId("comment-content").first();
        await checkQuote(question, text);
        expect(await question.innerHTML()).toBe(quote + html(text + "<br>"));
        expect(await row.getByTestId("animated-comment").count()).toBe(1);
      }
      await checkStored(guest, data, original.replace("<br>", "<br />"), false);
      for (const viewer of [author, reader]) {
        await viewer.goto(data.path);
        await check(viewer, paragraph, false);
      }
      await capture(author, scene + "-before");
      const { row, editor, save, checkWritesAfterReload } = await openEdit(
        author,
        reader,
        guest,
        id,
      );
      // On a phone the menu can leave the pointer over Cancel.
      await author.mouse.move(0, 0);
      const quotedText = "This is a quoteThis is a new line";
      await checkCommentInput(editor, quotedText + paragraph);
      await checkQuote(editor, paragraph);
      expect(await breaksBeforeCaret(editor)).toBe(1);
      expect(await row.getByText(reply, { exact: true }).isVisible()).toBe(true);
      await capture(author, scene + "-opened");
      const text = revise ? "This is a new message" : paragraph;
      if (revise) {
        await author.keyboard.press("ArrowLeft");
        await checkCommentInput(editor, quotedText + paragraph);
        expect(await breaksBeforeCaret(editor)).toBe(0);
        for (let i = 0; i < "paragraph".length; i++) await author.keyboard.press("Backspace");
        await author.keyboard.type("message");
        await checkCommentInput(editor, quotedText + text);
        expect(await breaksBeforeCaret(editor)).toBe(0);
        await checkQuote(editor, text);
        await capture(author, scene + "-typed");
      }
      const { comments, stored } = await save(quote + html(text + "<br>"), {
        label: "Save preserves the quote around both paragraphs",
        alter: (value) => value.replace("<blockquote>", "").replace("</blockquote>", ""),
      });
      expect(comments).toMatchObject([
        {
          id,
          parent_id: null,
          member: { name: authorName },
          status: "published",
          replies: [
            {
              id: child,
              parent_id: id,
              in_reply_to_id: null,
              html: html(reply),
              member: { name: readerName },
              edited_at: null,
            },
          ],
        },
      ]);
      await check(author, text, true);
      await capture(author, scene + "-saved");
      await checkStored(guest, data, stored, true);
      for (const viewer of [author, reader]) {
        await viewer.reload();
        await check(viewer, text, true);
        await capture(viewer, scene + (viewer === author ? "-author" : "-reader"));
      }
      checkWritesAfterReload();
    }
  });
});

// A stored link can have a non-clickable label in the discussion. Saving
// unchanged must not replace the stored destination with that display text.
test.runIf(worker && !changed)("An unchanged quote preserves a display-only link", async () => {
  await withReplyReaders(2893, async (staff, author, reader, _id, openViewer) => {
    const guest = await openViewer();
    const original =
      quote.replace(
        "a quote",
        '<a target="_blank" rel="ugc noopener noreferrer nofollow" href="tel:123">the office</a>',
      ) + html(paragraph + "<br />");
    const data = await seed(staff, author, reader, author.viewportSize()!.width, original);
    await checkStored(guest, data, original, false);
    await author.goto(data.path);
    await checkThread(author, data, paragraph, false);
    const row = thread(author).getByTestId("animated-comment").first();
    async function checkLabel() {
      expect(await row.locator("blockquote p").first().innerText()).toBe("This is the office");
      expect(await row.locator("blockquote a").count()).toBe(0);
    }
    await checkLabel();
    await row.getByTestId("more-button").first().getByRole("button").first().click();
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    const [response] = await Promise.all([
      author.waitForResponse(
        (res) =>
          res.request().method() === "PUT" &&
          new URL(res.url()).pathname === membersComments + data.id + "/",
      ),
      row.getByRole("button", { name: "Save", exact: true }).click(),
    ]);
    const { comments } = await json(response, 200, "Save without changing the quote");
    expect(comments[0].html).toBe(original);
    await checkStored(guest, data, original, true);
    await author.reload();
    await checkThread(author, data, paragraph, true);
    await checkLabel();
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
