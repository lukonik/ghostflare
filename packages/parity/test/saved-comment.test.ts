import type { Locator, Page } from "playwright";
import { assert, expect, test } from "vitest";
import {
  authorName,
  json,
  loadLocalComments,
  membersComments,
  opener,
  postPath,
  readerEmail,
  readerName,
  setMode,
  setupDiscussion,
  signInReader,
  thread,
} from "../comment-fixture";
import { checkLanding } from "../comment-links";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";

const changed = import.meta.env.MODE === "changed";
// The published 1.6.0 bundle predates Copy link in the pinned 1.6.0 source.
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const packaged = !worker && !bundle;
const target = worker ? "worker" : packaged ? "packaged" : "ghost";
type Viewer = "guest" | "author" | "reader";

async function capture(page: Page, scene: string) {
  if (!changed)
    await page.screenshot({
      animations: "disabled",
      path: `test-results/saved-comment/${target}-${scene}-${page.viewportSize()?.width}.png`,
    });
}

async function savedRow(page: Page, role: Viewer, id: string) {
  const root = thread(page);
  const row = root.getByTestId("animated-comment");
  const guest = role === "guest";
  const phone = page.viewportSize()?.width === 390;
  const section = page.locator(".gh-comments");
  const avatar = row.getByTestId("avatar-background");
  const byline = row.getByText(authorName, { exact: true });
  const link = row.locator('a[href="#ghost-comments-' + id + '"]');
  const text = row.getByTestId("comment-content").getByText(opener, { exact: true });
  const like = row.getByRole("button", { name: "Like", exact: true });
  const more = row.getByTestId("more-button");
  await text.waitFor();
  await expect.poll(() => root.getByTestId("count").innerText()).toBe("1 comment");
  expect(await row.count()).toBe(1);
  expect(await root.getByTestId("main-form").isVisible()).toBe(!guest);
  expect(await root.getByTestId("cta-box").isVisible()).toBe(guest);
  if (guest) expect(await root.getByTestId("signup-button").innerText()).toBe("Sign up now");
  else expect(await root.getByTestId("submit-form-button").isDisabled()).toBe(true);
  expect(await avatar.innerText()).toBe("FP");
  expect(await avatar.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    "rgb(131, 104, 33)",
  );
  expect(await link.innerText()).toBe("·Just now");
  expect(await link.getAttribute("title")).toMatch(/^\d\d [A-Z][a-z]{2} \d{4} \d\d:\d\d$/);
  expect(await like.innerText()).toBe("0");
  expect(await row.getByRole("button", { name: "Dislike" }).isVisible()).toBe(true);
  expect(await row.getByRole("button", { name: "Reply", exact: true }).isVisible()).toBe(true);
  expect(await more.isVisible()).toBe(!guest);
  expect(await row.getByRole("button").count()).toBe(guest ? 3 : 4);
  expect(await row.getByRole("button", { name: /Edit|Delete|Report/ }).count()).toBe(0);

  await page.evaluate(() => document.fonts.ready.then(() => true));
  await section.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await capture(page, role);
  const end = await page
    .locator(".gh-content")
    .getByText(fixture.body, { exact: true })
    .boundingBox();
  const widget = await section.boundingBox();
  const next = await page.getByRole("heading", { name: /^Read more$/i }).boundingBox();
  const box = await row.boundingBox();
  const portrait = await avatar.boundingBox();
  const name = await byline.boundingBox();
  const body = await text.boundingBox();
  const vote = await like.boundingBox();
  assert(end && widget && next && box && portrait && name && body && vote);
  expect(widget.y - end.y - end.height).toBeCloseTo(48);
  expect(next.y - widget.y - widget.height).toBeCloseTo(120);
  expect(box.y - widget.y).toBeCloseTo(guest ? (phone ? 308 : 318.25) : phone ? 219 : 222);
  const expectedHeight = guest ? (phone ? 105.875 : 111) : phone ? 108.875 : 112.5;
  expect(changed ? box.height + 10 : box.height, role + " saved row height").toBeCloseTo(
    expectedHeight,
  );
  expect(Math.abs(widget.y + widget.height - box.y - box.height - 24)).toBeLessThan(1);
  expect([portrait.width, portrait.height, portrait.x - box.x, portrait.y - box.y]).toEqual([
    32, 32, 0, 0,
  ]);
  for (const item of [name, body, vote]) expect(item.x - box.x).toBeCloseTo(phone ? 40 : 44);
  expect(name.y - box.y).toBeCloseTo(2);
  expect(body.y - box.y).toBeCloseTo(phone ? 27.875 : 29.25);
  expect(vote.y - box.y).toBeCloseTo((phone ? 58.375 : 62) + (guest ? 0 : phone ? 1.5 : 0.75));
  for (const [element, size, weight] of [
    [byline, phone ? 13 : 14, 700],
    [link, phone ? 13 : 14, 400],
    [text, phone ? 15 : 16.5, 400],
  ] as const) {
    expect(
      await element.evaluate((el) => [
        getComputedStyle(el).fontSize,
        getComputedStyle(el).fontWeight,
      ]),
    ).toEqual([size + "px", String(weight)]);
  }
  console.log(target, role, page.viewportSize()?.width, {
    height: box.height,
    discussion: widget.height,
  });
}

async function focused(control: Locator) {
  await expect.poll(() => control.evaluate((el) => el === document.activeElement)).toBe(true);
}

async function authorActions(page: Page, guest: Page, id: string) {
  const row = thread(page).getByTestId("animated-comment");
  const more = row.getByTestId("more-button").getByRole("button").first();
  const menu = row.getByTestId("comment-context-menu-inner");
  const copy = menu.getByTestId("copy-link-button");
  const edit = menu.getByRole("button", { name: "Edit", exact: true });
  const remove = menu.getByRole("button", { name: "Delete", exact: true });
  const closed = () => menu.waitFor({ state: "hidden" });
  await page.bringToFront();
  await row.getByTestId("reply-button").focus();
  await page.keyboard.press("Tab");
  await focused(more);
  await page.keyboard.press("Space");
  await menu.waitFor();
  await focused(more);
  expect(await menu.getByRole("button").allTextContents()).toEqual(
    packaged ? ["Edit", "Delete"] : ["Copy link", "Edit", "Delete"],
  );
  const box = await menu.boundingBox();
  const trigger = await more.boundingBox();
  assert(box && trigger);
  expect([box.width, box.height]).toEqual([208, packaged ? 74 : 108]);
  expect(box.y + box.height).toBeLessThan(trigger.y);
  await capture(page, "keyboard");
  for (const control of packaged ? [edit, remove] : [copy, edit, remove]) {
    await page.keyboard.press("Tab");
    await focused(control);
  }
  await page.keyboard.press("Escape");
  await closed();
  expect(await row.evaluate(() => document.activeElement === document.body)).toBe(true);
  await more.click();
  await menu.waitFor();
  await more.click();
  await closed();
  await more.click();
  await menu.waitFor();
  await page.locator(".gh-content").getByText(fixture.body, { exact: true }).click();
  await closed();

  const address = new URL(page.url());
  const permalink = address.origin + postPath + "#ghost-comments-" + id;
  expect(address.search).toBe("?source=fixture");
  if (!packaged) {
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], { origin: address.origin });
    await more.click();
    await copy.click();
    await expect.poll(() => copy.innerText()).toBe("Link copied");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(permalink);
    await capture(page, "copied");
    await closed();
    await guest.goto("about:blank");
    await guest.goto(copied);
    const linked = thread(guest).getByTestId("animated-comment");
    const markedText = linked.locator("mark").filter({ hasText: opener });
    await markedText.waitFor();
    expect(await linked.locator('a[href="#ghost-comments-' + id + '"]').count()).toBe(1);
    await expect
      .poll(async () => {
        const bounds = await linked.boundingBox();
        return bounds && bounds.y > 0 && bounds.y + bounds.height < guest.viewportSize()!.height;
      })
      .toBe(true);
    expect(await linked.count()).toBe(1);
    expect(await linked.getByTestId("more-button").isVisible()).toBe(false);
    await capture(guest, "linked");
    await markedText.waitFor({ state: "hidden", timeout: 5000 });
    await linked.getByText(opener, { exact: true }).waitFor();
    await page.bringToFront();
    // Byline navigation stays on this article. Unlike a copied URL it keeps the query.
    await row.locator('a[href="#ghost-comments-' + id + '"]').click();
    await page.waitForURL(postPath + "?source=fixture#ghost-comments-" + id);
    const mark = row.locator("mark").filter({ hasText: opener });
    // Ghost highlights the comment as smooth scrolling starts. Let it settle before Back.
    await checkLanding(page, row.getByTestId("comment-content"));
    await mark.waitFor();
    await page.goBack();
    await page.waitForURL(address.href);
    await mark.waitFor({ state: "hidden", timeout: 1500 });
    await more.click();
    // A failed write must not confirm or dismiss the menu.
    await copy.evaluate((el) => {
      const clipboard = el.ownerDocument.defaultView!.navigator.clipboard;
      Object.defineProperty(clipboard, "writeText", {
        configurable: true,
        value: () => Promise.reject(new Error("Refused")),
      });
    });
    await copy.click();
    await expect.poll(() => copy.innerText()).toBe("Could not copy link");
    await capture(page, "refused");
    // Leave the refusal up for longer than the one-second success timeout.
    await expect(menu.waitFor({ state: "hidden", timeout: 1200 })).rejects.toThrow(/Timeout/);
    await page.keyboard.press("Escape");
    await closed();
  }
  await more.press("Enter");
  await menu.waitFor();
  if (!packaged) await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await focused(edit);
  await page.keyboard.press("Enter");
  await closed();
  const field = row.getByTestId("editor");
  await focused(field);
  expect(
    await field.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent)),
  ).toBe(opener);
  await row.getByRole("button", { name: "Cancel", exact: true }).click();
  await row.getByText(opener, { exact: true }).waitFor();
  await more.click();
  await remove.hover();
  await expect
    .poll(() => remove.evaluate((el) => getComputedStyle(el).color))
    .toBe("rgb(220, 38, 38)");
  await remove.click();
  await closed();
  const dialog = worker
    ? page.getByRole("dialog", { name: "Delete comment" })
    : page.frameLocator('iframe[title="deletePopup"]').getByTestId("delete-popup");
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await row.getByText(opener, { exact: true }).waitFor();
}

test(
  "Readers see the first saved comment and the author can open its actions",
  { timeout: 120_000 },
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, origin, openViewer, mailUrl }) => {
        const postId = await setupDiscussion(staff, origin, password);
        await json(
          await staff.request.post(admin + "posts/", {
            params: { source: "html" },
            data: {
              posts: [
                {
                  title: "Crossing times",
                  status: "published",
                  html: "<p>The return service starts at noon.</p>",
                },
              ],
            },
          }),
          201,
          "Publish a related article",
        );
        await setMode(staff, "all");
        const guest = await openViewer();
        const author = await openViewer();
        const reader = await openViewer();
        await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
        await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
        for (const page of [guest, author, reader]) await loadLocalComments(page, bundle);
        const html = "<p>" + opener + "</p>";
        const [comment] = (
          await json(
            await author.request.post(membersComments, {
              data: { comments: [{ post_id: postId, html }] },
            }),
            201,
            "Seed one public comment",
          )
        ).comments;
        const id: string = comment.id;
        assert(id);
        const writes: string[] = [];
        author.on("request", (request) => {
          if (
            new URL(request.url()).pathname.startsWith(membersComments) &&
            request.method() !== "GET"
          )
            writes.push(request.method());
        });
        for (const viewport of viewports) {
          for (const [role, page] of [
            ["guest", guest],
            ["author", author],
            ["reader", reader],
          ] as const) {
            await page.setViewportSize(viewport);
            await page.goto("about:blank");
            await page.clock.setFixedTime(new Date(comment.created_at));
            await page.goto(postPath + "?source=fixture#article");
            await savedRow(page, role, id);
            if (role === "reader") {
              const row = thread(page).getByTestId("animated-comment");
              const trigger = row.getByTestId("more-button").getByRole("button").first();
              await trigger.click();
              const menu = row.getByTestId("comment-context-menu-inner");
              await menu.waitFor();
              expect(await menu.getByRole("button", { name: /Edit|Delete|Hide/ }).count()).toBe(0);
              expect(await menu.getByRole("button", { name: /Report/ }).isVisible()).toBe(true);
              await trigger.click();
              await menu.waitFor({ state: "hidden" });
            }
            if (role === "author") await authorActions(author, guest, id);
          }
          for (const actor of [guest, reader]) {
            for (const change of [{ html: "<p>Changed</p>" }, { status: "deleted" }]) {
              const response = await actor.request.put(membersComments + id + "/", {
                data: { comments: [change] },
              });
              expect(response.status()).toBe(actor === guest ? 401 : 403);
            }
          }
          const fresh = await json(
            await guest.request.get(membersComments + "post/" + postId + "/"),
            200,
            "Read unchanged discussion",
          );
          expect(fresh.comments).toEqual([
            expect.objectContaining({ id, html, status: "published", parent_id: null }),
          ]);
        }
        expect(writes).toEqual([]);
        for (const [minutes, expected] of [
          [1, "One min ago"],
          [5, "5 mins ago"],
          [61, "One hour ago"],
        ] as const) {
          await reader.clock.setFixedTime(
            new Date(Date.parse(comment.created_at) + minutes * 60_000),
          );
          await reader.reload();
          const link = thread(reader)
            .getByTestId("animated-comment")
            .locator('a[href="#ghost-comments-' + id + '"]');
          expect(await link.innerText()).toBe("·" + expected);
        }
      },
      { port: 2806 },
    );
  },
);
