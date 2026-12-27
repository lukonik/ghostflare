import { setTimeout as delay } from "node:timers/promises";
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
const middle = "Where do we board?";
const last = "Can I take a bike?";

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.locator(".gh-comments").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({
    animations: "disabled",
    path: `test-results/comment-sorting/${target}-${scene}-${page.viewportSize()?.width}.png`,
  });
}

async function discussion(staff: Page, page: Page, reader: Page) {
  const [post] = (
    await json(
      await staff.request.post(admin + "posts/", {
        data: {
          posts: [
            {
              title: "On the ferry " + page.viewportSize()?.width,
              html: fixture.html,
              status: "published",
            },
          ],
        },
        params: { source: "html" },
      }),
      201,
      "Publish article",
    )
  ).posts;
  expect(post.visibility).toBe("public");
  async function add(actor: Page, text: string, parent_id?: string) {
    const [entry] = (
      await json(
        await actor.request.post(membersComments, {
          data: { comments: [{ post_id: post.id, html: "<p>" + text + "</p>", parent_id }] },
        }),
        201,
        "Seed discussion",
      )
    ).comments;
    return { id: entry.id as string, time: Date.parse(entry.created_at), text };
  }
  const root = thread(page);
  const count = root.getByTestId("count");
  const form = root.getByTestId("main-form");
  const field = form.getByTestId("form-editor");
  const main = form.getByTestId("editor");
  const bodies = root.getByTestId("comment-content");
  const row = root.getByTestId("animated-comment").first();
  const sorting = root.getByTestId("comments-sorting-form");
  const trigger = sorting.getByRole("button");
  const menu = sorting.getByRole("menu");
  const items = menu.getByRole("menuitem");
  const path = membersComments + "post/" + post.id + "/";
  const reads: Record<string, string>[] = [];
  let countReads = 0;
  const writes: string[] = [];
  function record(req: Request) {
    const url = new URL(req.url());
    if (url.pathname.replace(/\/?$/, "/") === membersComments + "counts/") countReads++;
    if (url.pathname.replace(/\/?$/, "/") === path)
      reads.push(Object.fromEntries(url.searchParams));
    if (url.pathname.startsWith(membersComments) && req.method() !== "GET")
      writes.push(req.method());
  }
  page.on("request", record);
  const first = await add(page, opener);
  await page.goto("/" + post.slug + "/");
  await bodies.getByText(opener, { exact: true }).waitFor();
  await expect.poll(() => count.innerText()).toBe("1 comment");
  expect(await sorting.isVisible()).toBe(false);
  expect(await root.getByRole("combobox").count()).toBe(0);
  await capture(page, "single");
  const single = await row.boundingBox();
  const initial = await field.boundingBox();
  assert(single && initial);
  expect(single.y - initial.y - initial.height).toBeCloseTo(36);
  const child = await add(reader, reply, first.id);
  await page.reload();
  await bodies.getByText(reply, { exact: true }).waitFor();
  await expect.poll(() => count.innerText()).toBe("2 comments");
  await capture(page, "two");
  const label = root.getByText(/^Sort by:\s*Best$/);
  expect(await label.isVisible()).toBe(true);
  expect(await trigger.innerText()).toBe("Best");
  const box = await row.boundingBox();
  const composer = await field.boundingBox();
  const button = await trigger.boundingBox();
  const chevron = await trigger.locator("svg").boundingBox();
  assert(box && composer && button && chevron);
  expect(button.y - composer.y - composer.height).toBeCloseTo(48);
  expect(box.y - button.y - button.height).toBeCloseTo(28);
  expect(button.height).toBe(21);
  // Measure the gaps independently of the system font's glyph widths.
  const textWidth = (item: Locator) =>
    item.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.setEndBefore(el.firstElementChild!);
      return range.getBoundingClientRect().width;
    });
  expect(button.x - box.x - (await textWidth(label))).toBeCloseTo(6);
  expect(button.width - (await textWidth(trigger)) - chevron.width).toBeCloseTo(8);
  expect([chevron.width, chevron.height]).toEqual([8, 8]);
  expect(chevron.x + chevron.width).toBeCloseTo(button.x + button.width);
  const gap = box.y - composer.y - composer.height;
  expect(changed ? gap - 32 : gap, "Gap from composer to first question with sorting").toBeCloseTo(
    97,
  );

  const focused = (item: Locator) => item.evaluate((el) => el === document.activeElement);
  const labels = ["Best", "Newest", "Oldest"] as const;
  await trigger.press("Space");
  await menu.waitFor();
  expect(await focused(trigger)).toBe(true);
  expect(
    await trigger.evaluate((el) => {
      const style = getComputedStyle(el);
      return style.outlineStyle === "none" || style.outlineColor === "rgba(0, 0, 0, 0)";
    }),
    "Opening the menu leaves the choices visible without a second ring around the label",
  ).toBe(true);
  expect(await items.allInnerTexts()).toEqual(labels);
  const popup = await menu.boundingBox();
  const anchor = await trigger.boundingBox();
  assert(popup && anchor);
  expect([popup.width, popup.height]).toEqual([144, 107]);
  expect(popup.x - anchor.x).toBeCloseTo(-16);
  expect(popup.y - anchor.y - anchor.height).toBeCloseTo(6);
  await capture(page, "menu");
  await count.click();
  await menu.waitFor({ state: "hidden" });
  await trigger.click();
  await menu.waitFor();
  await page.locator(".gh-content").getByText(fixture.body, { exact: true }).click();
  await menu.waitFor({ state: "hidden" });
  // Ghost stores timestamps to the second. Verify distinct creation times before comparing orders.
  await delay(1100);
  const second = await add(page, middle);
  await delay(1100);
  const third = await add(page, last);
  expect(first.time).toBeLessThan(second.time);
  expect(second.time).toBeLessThan(third.time);
  expect((await reader.request.post(membersComments + second.id + "/like/")).status()).toBe(204);
  expect((await reader.request.post(membersComments + third.id + "/dislike/")).status()).toBe(204);
  await page.reload();
  await expect.poll(() => count.innerText()).toBe("4 comments");
  await bodies.getByText(last, { exact: true }).waitFor();
  const orders = {
    Best: { order: "count__net_score desc, created_at desc", entries: [second, first, third] },
    Newest: { order: "created_at desc", entries: [third, second, first] },
    Oldest: { order: "created_at asc", entries: [first, second, third] },
  };
  type Order = keyof typeof orders;
  const list = root.getByTestId("comment-elements");
  const question = list.getByTestId("animated-comment").filter({ hasText: opener });
  const answer = question.getByTestId("reply-form").getByTestId("editor");
  const draft = "When does it return?";
  const responseDraft = "Thanks for the details.";
  const opacity = () => list.evaluate((el) => getComputedStyle(el).opacity);
  const query = (label: Order) => ({ order: orders[label].order, page: "1", limit: "20" });
  const text = (editor: Locator) =>
    editor.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent));
  async function display(label: Order, drafts: boolean) {
    const expected = orders[label].entries.flatMap((entry) =>
      entry === first ? [opener, reply] : [entry.text],
    );
    await expect.poll(() => bodies.allInnerTexts()).toEqual(expected);
    await expect.poll(opacity).toBe("1");
    expect(await trigger.innerText()).toBe(label);
    expect(await count.innerText()).toBe("4 comments");
    expect(await question.getByTestId("comment-content").allInnerTexts()).toEqual([opener, reply]);
    expect(await text(main)).toBe(drafts ? draft : "");
    expect(await root.getByTestId("reply-form").count()).toBe(drafts ? 1 : 0);
    if (drafts) {
      expect(await answer.isVisible()).toBe(true);
      expect(await text(answer)).toBe(responseDraft);
    }
  }
  await display("Best", false);
  await capture(page, "best");
  expect(reads).toEqual([query("Best"), query("Best"), query("Best")]);
  const initialCounts = countReads;
  const match = (url: URL) => url.pathname.replace(/\/?$/, "/") === path;

  async function choose(label: Order, keyboard: boolean, drafts: boolean) {
    if (keyboard) await trigger.press("Enter");
    else await trigger.click();
    await menu.waitFor();
    expect(await focused(trigger)).toBe(true);
    const choice = menu.getByRole("menuitem", { name: label, exact: true });
    if (keyboard) {
      for (const option of labels) {
        await page.keyboard.press("Tab");
        expect(await focused(menu.getByRole("menuitem", { name: option, exact: true }))).toBe(true);
        if (option === label) break;
      }
    } else await choice.hover();
    await capture(page, label + (keyboard ? "-key" : "-pointer") + "-choice");
    const previous = await bodies.allInnerTexts();
    const before = reads.length;
    // Pause one real list request so loading can be checked before the result arrives.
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
        page.waitForRequest((req) => match(new URL(req.url()))),
        keyboard ? page.keyboard.press("Enter") : choice.click(),
      ]);
      expect(pending.method()).toBe("GET");
      await menu.waitFor({ state: "hidden" });
      await expect.poll(opacity).toBe("0.5");
      expect(await trigger.innerText()).toBe(label);
      expect(await trigger.isEnabled()).toBe(true);
      expect(await bodies.allInnerTexts()).toEqual(previous);
      await capture(page, label + (keyboard ? "-key" : "-pointer") + "-pending");
    } finally {
      release();
    }
    const res = await pending.response();
    assert(res);
    const result = await json(res, 200, "Sort by " + label);
    expect(result.comments.map((c: { id: string }) => c.id)).toEqual(
      orders[label].entries.map((entry) => entry.id),
    );
    expect(result.comments.find((c: { id: string }) => c.id === first.id).replies).toMatchObject([
      { id: child.id, parent_id: first.id, html: "<p>" + reply + "</p>" },
    ]);
    await display(label, drafts);
    expect(await trigger.evaluate(() => document.activeElement === document.body)).toBe(true);
    expect(reads.slice(before)).toEqual([query(label)]);
    await capture(page, label + (keyboard ? "-key" : "-pointer") + "-result");
  }

  await choose("Newest", false, false);
  await main.fill(draft);
  await question.getByTestId("reply-button").first().click();
  await answer.fill(responseDraft);
  await choose("Oldest", true, true);
  await choose("Best", false, true);
  await choose("Newest", true, true);
  expect(initialCounts).toBe(3);
  expect(countReads, "Sorting reuses the displayed comment count").toBe(initialCounts);
  if (worker) {
    // The Worker queues reads. A failed request must not undo a newer
    // selection, even when the reader picked the same option twice.
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      match,
      async (route) => {
        await blocked;
        await route.fulfill({ status: 503, json: { errors: [{ message: "Unavailable" }] } });
      },
      { times: 1 },
    );
    const chooseOldest = async () => {
      await trigger.click();
      await menu.getByRole("menuitem", { name: "Oldest" }).click();
    };
    const queued = reads.length;
    try {
      await chooseOldest();
      await expect.poll(opacity).toBe("0.5");
      await chooseOldest();
    } finally {
      release();
    }
    await display("Oldest", true);
    expect(reads.slice(queued)).toEqual([query("Oldest"), query("Oldest")]);
  }
  expect(countReads).toBe(initialCounts);
  const before = reads.length;
  await page.reload();
  await display("Best", false);
  expect(reads.slice(before)).toEqual([query("Best")]);
  expect(writes).toEqual([]);
  await capture(page, "reload");
  page.off("request", record);
}

test(
  "A subscriber sorts questions and keeps replies and unsent drafts with their question",
  { timeout: 120_000 },
  async () => {
    await withMemberPublication(
      async ({ page: staff, password, origin, openViewer, mailUrl }) => {
        await staffLogin(staff, fixture.email, password);
        await singlePostFixture(staff.request, origin);
        await setMode(staff, "all");
        const page = await openViewer();
        const reader = await openViewer();
        await signInReader(page, staff, mailUrl, fixture.email, authorName, 1);
        await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
        await loadLocalComments(page, bundle);
        for (const viewport of viewports) {
          await page.setViewportSize(viewport);
          await discussion(staff, page, reader);
        }
      },
      { port: 2810 },
    );
  },
);
