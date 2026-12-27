import type { Locator, Page, Request } from "playwright";
import { assert, expect, test } from "vitest";
import {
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
const start = "Start the conversation";
const join = "Join the discussion";
const isWrite = (request: Request) =>
  request.method() === "POST" &&
  new URL(request.url()).pathname.replace(/\/$/, "") === membersComments.slice(0, -1);

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({
    animations: "disabled",
    path: `test-results/first-comment/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
  });
}

function controls(page: Page) {
  const root = thread(page);
  const main = root.getByTestId("main-form");
  const editor = main.getByTestId("editor");
  const submit = main.getByTestId("submit-form-button");
  const header = main.getByTestId("form-header");
  const phone = page.viewportSize()?.width === 390;

  async function check(text: string, focused: boolean, saved = false) {
    const prompt = saved ? join : start;
    await expect
      .poll(() => editor.evaluate((input) => input === document.activeElement))
      .toBe(focused);
    await expect
      .poll(() =>
        editor.evaluate((input) =>
          input instanceof HTMLTextAreaElement ? input.value : input.textContent,
        ),
      )
      .toBe(text);
    const open = focused || !!text;
    await header.waitFor({ state: open ? "visible" : "hidden" });
    if (open) {
      expect(await header.getByText(readerName, { exact: true }).isVisible()).toBe(true);
      expect(await header.getByText(/Add your expertise/).isVisible()).toBe(true);
    }
    const placeholder = () =>
      worker
        ? editor.evaluate((input: HTMLTextAreaElement) =>
            input.matches(":placeholder-shown") ? input.placeholder : null,
          )
        : editor
            .locator("[data-placeholder]")
            .evaluateAll((items) => items[0]?.getAttribute("data-placeholder") ?? null);
    await expect.poll(placeholder).toBe(text ? null : prompt);
    await expect.poll(() => submit.isDisabled()).toBe(!text);
    const label = phone ? "Comment" : "Add comment";
    expect(await main.getByRole("button", { name: label, exact: true }).isVisible(), label).toBe(
      true,
    );
    await expect
      .poll(() => submit.evaluate((button) => getComputedStyle(button).backgroundColor))
      .toBe(text ? "rgb(255, 26, 117)" : "rgba(0, 0, 0, 0.05)");
    await expect
      .poll(() => root.getByTestId("count").innerText())
      .toBe(saved ? "1 comment" : "0 comments");
  }

  async function empty() {
    await editor.waitFor();
    const disabled = await submit.isDisabled();
    expect(changed ? !disabled : disabled, "Empty first comment has an inactive button").toBe(true);
    await check("", false);
    const avatar = main.getByTestId("avatar-background");
    expect(await avatar.innerText()).toBe("HR");
    expect(
      await avatar.evaluate((node) => {
        const { width, height } = node.getBoundingClientRect();
        return [width, height, getComputedStyle(node).backgroundColor];
      }),
    ).toEqual([32, 32, "rgb(58, 159, 40)"]);
    const field = main.getByTestId("form-editor");
    expect(await field.evaluate((node) => node.getBoundingClientRect().height)).toBe(120);
    await expect
      .poll(() =>
        page.locator(".gh-comments").evaluate((node) => node.getBoundingClientRect().height),
      )
      .toBe(phone ? 243 : 246);
    const discussion = await page.locator(".gh-comments").boundingBox();
    const box = await field.boundingBox();
    assert(discussion && box);
    expect
      .soft(box.y - discussion.y, "Editor below discussion heading")
      .toBeCloseTo(phone ? 63 : 66, 0);
  }

  return { editor, submit, empty, check, main, root };
}

async function clear(editor: Locator) {
  await editor.press("Control+a");
  await editor.press("Backspace");
}

// Hold one real request long enough to observe the form before the server responds.
async function send(page: Page, action: () => Promise<void>, expected: string, scene: string) {
  const { main, editor, submit } = controls(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const match = (url: URL) =>
    url.origin === new URL(page.url()).origin &&
    url.pathname.replace(/\/$/, "") === membersComments.slice(0, -1);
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
    const [request] = await Promise.all([page.waitForRequest(isWrite), action()]);
    pending = request;
    expect(request.postDataJSON().comments[0].html, scene).toBe(expected);
    await main.getByTestId("button-spinner").waitFor();
    await expect
      .poll(() =>
        editor.evaluate((input) =>
          input instanceof HTMLTextAreaElement
            ? input.readOnly
            : input.getAttribute("contenteditable") === "false",
        ),
      )
      .toBe(true);
    expect(await submit.isEnabled()).toBe(true);
    await capture(page, scene + "-sending");
  } finally {
    release();
  }
  const response = await pending.response();
  assert(response);
  return response;
}

test(
  "A subscriber starts a discussion with the button or Ctrl+Enter",
  { timeout: 150_000 },
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, origin, openViewer, mailUrl }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        await setMode(staff, "all");
        const page = await openViewer();
        await loadLocalComments(page);
        const id = await signInReader(page, staff, mailUrl, readerEmail, readerName, 1);
        let writes = 0;
        page.on("request", (request) => {
          if (isWrite(request)) writes++;
        });
        for (const viewport of viewports) {
          await page.setViewportSize(viewport);
          for (const method of ["button", "shortcut", "empty-shortcut"]) {
            const title = `Sunday ferry ${viewport.width} ${method}`;
            const [post] = (
              await json(
                await staff.request.post(admin + "posts/", {
                  data: { posts: [{ title, html: fixture.html, status: "published" }] },
                  params: { source: "html" },
                }),
                201,
                "Publish a fresh article",
              )
            ).posts;
            const read = async () =>
              (
                await json(
                  await page.request.get(membersComments + "post/" + post.id + "/"),
                  200,
                  "Read discussion",
                )
              ).comments;
            await page.goto("/" + post.slug + "/");
            const { editor, submit, empty, check, root, main } = controls(page);
            await empty();
            let before = writes;
            if (method === "button") {
              await capture(page, "empty");
              await page.keyboard.press("c");
              await check("", true);
              await capture(page, "focused");
              await editor.press("Escape");
              await check("", false);
              const avatar = main.getByTestId("avatar-background");
              await avatar.scrollIntoViewIfNeeded();
              const portrait = await avatar.boundingBox();
              assert(portrait);
              await page.mouse.click(
                portrait.x + portrait.width / 2,
                portrait.y + portrait.height / 2,
              );
              await check("", true);
              await capture(page, "portrait");
              await page.keyboard.type("   ");
              await check("   ", true);
              await capture(page, "spaces");
              await clear(editor);
              await check("", true);
              await editor.fill(opener);
              await check(opener, true);
              await editor.press("Escape");
              await check(opener, false);
              await capture(page, "blurred");
              await clear(editor);
              await check("", true);
              await capture(page, "cleared");
              expect(writes).toBe(before);
              await page.keyboard.type("   ");
              await check("   ", true);
              const refusal = await send(page, () => submit.click(), "<p>   </p>", "spaces");
              expect(refusal.status()).toBe(422);
              expect(await read()).toEqual([]);
              before++;
              expect(writes).toBe(before);
              // Separate the saved result from G15d's unresolved refusal recovery.
              if (worker) {
                await main
                  .getByRole("alert")
                  .filter({ hasText: "The body of a comment cannot be empty" })
                  .waitFor();
                expect(await editor.isEditable()).toBe(true);
                expect(await editor.inputValue()).toBe("   ");
                expect(await main.getByTestId("button-spinner").isVisible()).toBe(false);
              } else {
                expect(await editor.getAttribute("contenteditable")).toBe("false");
                expect(await editor.textContent()).toBe("   ");
                expect(await main.getByTestId("button-spinner").isVisible()).toBe(true);
              }
              await capture(page, "refused");
              await page.reload();
              await empty();
            }
            const text = method === "empty-shortcut" ? "" : opener;
            await editor.focus();
            if (text) await page.keyboard.type(text);
            await check(text, true);
            await capture(page, method + "-ready");
            // Ghost's hard-break extension handles Ctrl+Enter before the window shortcut.
            const br = method !== "button";
            const response = await send(
              page,
              () => (br ? editor.press("Control+Enter") : submit.click()),
              `<p>${text}${br ? "<br>" : ""}</p>`,
              method,
            );
            const [saved] = (await json(response, 201, "First comment")).comments;
            expect(saved).toMatchObject({
              parent_id: null,
              member: { id, name: readerName },
              status: "published",
              html: `<p>${text}${br ? "<br />" : ""}</p>`,
            });
            for (const scene of ["saved", "reloaded"]) {
              if (scene === "reloaded") await page.reload();
              const row = root.getByTestId("animated-comment");
              await row.waitFor();
              await row.getByText(readerName, { exact: true }).waitFor();
              if (text) await row.getByText(text, { exact: true }).waitFor();
              await check("", false, true);
              expect(await read()).toEqual([
                expect.objectContaining({ id: saved.id, html: saved.html }),
              ]);
              expect(writes).toBe(before + 1);
              await capture(page, method + "-" + scene);
            }
          }
        }
        expect(writes).toBe(8);
      },
      { port: 2724 },
    );
  },
);
