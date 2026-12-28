import type { Locator, Page, Request } from "playwright";
import { expect } from "vitest";
import type { adminThreads } from "./admin-thread-fixture";
import { adminComments, authorName, json, readerName, thread } from "./comment-fixture";
import { initialRoutes } from "./discussion-fixture";
import { worker } from "./member-helpers";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";

export type Listing = Awaited<ReturnType<typeof adminThreads>>["listing"];

async function opacity(item: Locator) {
  return item.evaluate((node) => {
    let value = 1;
    for (let el: Element | null = node; el; el = el.parentElement)
      value *= Number(getComputedStyle(el).opacity);
    return value;
  });
}

export async function viewInAdmin(
  article: Page,
  viewers: Page[],
  discussion: Awaited<ReturnType<typeof adminThreads>>,
  previous: Listing,
  name: "answer" | "response",
  status: "published" | "hidden",
  visit?: {
    revisit?: boolean;
    verifyAfterThread: () => Promise<void>;
    verifyShow?: (request: Request) => Promise<void>;
  },
) {
  const { id, child, response, listURL, title, width, listing } = discussion;
  const address = article.url();
  const context = article.context();
  const hidden = status === "hidden";
  const folder = visit?.revisit
    ? "revisit-answer"
    : visit?.verifyShow
      ? "restore-thread"
      : visit
        ? "hidden-thread"
        : hidden
          ? "hidden-in-admin"
          : "view-in-admin";
  const answer = name === "answer";
  const key: string = answer ? child : response.id;
  // Staff retain all three rows, including the original HTML, counts and reply context.
  const selectedRow = { ...listing[answer ? 1 : 0], status };
  const all = [...listing.map((row) => (row.id === key ? selectedRow : row)), ...previous];
  const browseURL = (filter: string) =>
    new URL(
      adminComments +
        "?" +
        new URLSearchParams({
          limit: "100",
          order: "created_at desc",
          include:
            "member,post,count.replies,count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to",
          filter,
        }),
      listURL,
    ).href;
  async function checkList(request: Request, url: string, comments: typeof all) {
    expect(request.method()).toBe("GET");
    expect(request.url()).toBe(url);
    expect(request.postData()).toBeNull();
    const result = await json((await request.response())!, 200, "Read the Admin list");
    expect(result).toEqual({
      comments,
      meta: {
        pagination: {
          page: 1,
          limit: 100,
          pages: 1,
          total: comments.length,
          next: null,
          prev: null,
        },
      },
    });
    return result.comments[0].id as string;
  }

  const singleURL = browseURL("id:'" + key + "'");
  const body = answer ? initialRoutes.text : "Thank you.";
  const capture = async (page: Page, scene: string) => {
    if (!changed)
      await page.screenshot({
        animations: "disabled",
        path: "test-results/" + folder + "/" + [target, name, scene, width].join("-") + ".png",
      });
  };

  const root = thread(article);
  const menu = root.getByTestId("comment-context-menu-inner");
  const view = menu.getByRole("link", { name: "View in admin" });
  await view.waitFor();
  const selected = listURL + "/?id=is:" + key;
  expect(await view.getAttribute("href")).toBe(selected);
  expect(await view.getAttribute("target")).toBe("_blank");
  expect(await view.getAttribute("rel")).toBe("noopener noreferrer");
  await capture(article, "menu");
  const reads: Request[] = [];
  function observeList(request: Request) {
    if (new URL(request.url()).pathname.startsWith(adminComments)) reads.push(request);
  }
  context.on("request", observeList);
  const [page] = await Promise.all([
    context.waitForEvent("page"),
    width === 390 ? view.press("Enter") : view.click(),
  ]);
  try {
    await page.setViewportSize(article.viewportSize()!);
    await page.bringToFront();
    const rows = page.getByTestId("comment-list-row");
    const show = page.getByRole("button", { name: "Show all comments" });
    await rows.first().waitFor({ timeout: 10000 });
    expect(context.pages()).toHaveLength(3);
    expect(await page.evaluate(() => [window.opener === null, document.referrer])).toEqual([
      true,
      "",
    ]);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const threadLink = (value: string) => "#/comments/?id=is%3A" + key + "&thread=is%3A" + value;
    const snippet = rows.getByTestId("replied-to-link");
    const replies = rows.getByTestId("replies-metric");
    async function checkSelected(scene: string, url = selected, isHidden = hidden) {
      expect(page.url()).toBe(url);
      expect(await rows.count(), "Only the selected reply").toBe(1);
      expect(
        await rows.getByText(answer ? readerName : authorName, { exact: true }).isVisible(),
      ).toBe(true);
      expect(await rows.innerText()).toContain(title);
      expect(await rows.getByText(body, { exact: true }).isVisible()).toBe(true);
      expect(await snippet.innerText()).toBe(answer ? "Which pier?" : initialRoutes.text);
      expect(await snippet.getAttribute("href")).toBe(threadLink(answer ? id : child));
      expect(
        await rows
          .getByRole("link", { name: "the route", exact: true })
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))),
      ).toEqual(answer ? ["/maps/", "/updates/"] : []);
      expect(await replies.innerText()).toBe(answer ? "1" : "0");
      for (const metric of ["likes", "dislikes"])
        expect(await rows.getByTestId(metric + "-metric").innerText()).toBe("0");
      expect(await replies.getAttribute("href")).toBe(answer ? threadLink(child) : null);
      expect(await rows.getByRole("button", { name: "1", exact: true }).count()).toBe(
        Number(answer),
      );
      for (const label of [isHidden ? "Show" : "Hide", "Comment actions"]) {
        const button = rows.getByRole("button", { name: label, exact: true });
        expect(await button.isVisible()).toBe(true);
        expect(await button.isEnabled()).toBe(true);
      }
      expect(await page.getByRole("dialog", { name: "Thread", exact: true }).count()).toBe(0);
      expect(await page.getByRole("combobox", { name: /Status/ }).count()).toBe(0);
      expect(await page.getByRole("button", { name: /^Filter|^Analytics$/ }).count()).toBe(0);
      expect(await show.isVisible()).toBe(true);
      expect(await show.isEnabled()).toBe(true);
      expect(await show.boundingBox()).toMatchObject({ y: 273.5, height: 32 });
      await checkVisibility(rows, isHidden);
      await capture(page, scene);
    }
    await checkSelected("selected");
    expect(reads).toHaveLength(1);
    const observed = await checkList(reads[0], singleURL, [selectedRow]);
    expect
      .soft(
        changed ? (answer ? response.id : child) : observed,
        [name, "selected ID at", width].join(" "),
      )
      .toBe(key);
    for (const viewer of viewers) {
      const denied = await json(
        await viewer.request.get(singleURL),
        403,
        "Staff list requires staff sign-in",
      );
      expect(denied.errors).toMatchObject([
        { type: "NoPermissionError", message: "Authorization failed" },
      ]);
    }
    if (visit) {
      const panel = page.getByRole("dialog", { name: "Thread", exact: true });
      const close = panel.getByRole("button", { name: "Close", exact: true });
      const focus = (item: Locator) =>
        expect.poll(() => item.evaluate((node) => node === document.activeElement)).toBe(true);
      const historyLength = () => page.evaluate(() => history.length);
      const initial = await historyLength();
      if (width === 390) await replies.press("Enter");
      else await replies.click();
      await discussion.verifyPanel("answer", page, threadLink);
      await focus(close);
      expect(await historyLength()).toBe(initial + 1);
      expect(reads).toHaveLength(3);
      const { answerThread } = discussion;
      const hiddenThread = {
        ...answerThread,
        selected: { comments: [{ ...answerThread.selected.comments[0], status: "hidden" }] },
      };
      await discussion.verifyReads("answer", reads.slice(1), hiddenThread);
      await discussion.verifyAccess(hiddenThread);
      await capture(page, "thread");
      await checkAnswerPanel(panel, threadLink(child), width, true);
      if (visit.verifyShow) {
        const toggle = panel
          .getByTestId("comment-thread-list")
          .getByRole("button")
          .filter({ hasText: /^Show$/ });
        if (width === 390) await toggle.press("Enter");
        else await toggle.click();
        await toggle.waitFor({ state: "hidden" });
        await expect.poll(() => reads.length).toBe(7);
        await visit.verifyShow(reads[3]);
        // The single selection and both open thread queries refresh after the PUT.
        const refreshed = reads.slice(4);
        const list = refreshed.find((r) => r.url() === singleURL)!;
        await checkList(list, singleURL, [listing[1]]);
        await discussion.verifyReads(
          "answer",
          refreshed.filter((r) => r !== list),
        );
        await discussion.verifyPanel("answer", page, threadLink);
        await focus(panel);
        await checkAnswerPanel(panel, threadLink(child), width, false);
        expect(await historyLength()).toBe(initial + 1);
        await capture(page, "restored");
      }
      if (width === 390) await page.keyboard.press("Escape");
      else await close.click();
      await panel.waitFor({ state: "hidden" });
      await focus(page.locator("body"));
      expect(await historyLength()).toBe(initial + 1);
      // Closing replaces the thread entry and encodes the original ID parameter.
      await checkSelected("closed", listURL + "/?id=is%3A" + child, !visit.verifyShow);
      await page.goBack();
      await focus(page.locator("body"));
      await checkSelected("back", selected, !visit.verifyShow);
      await visit.verifyAfterThread();
      expect(reads).toHaveLength(visit.verifyShow ? 7 : 3);
    } else {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const from = new Date(today.getTime() - 3659 * 86400000).toISOString();
      const until = new Date(today.getTime() + 86400000).toISOString();
      const allURL = browseURL("created_at:>='" + from + "'+created_at:<'" + until + "'");
      if (width === 390) await show.press("Enter");
      else await show.click();
      await expect.poll(() => rows.count()).toBe(all.length);
      expect(page.url()).toBe(listURL + "/");
      expect(await show.count()).toBe(0);
      expect(reads).toHaveLength(2);
      await checkList(reads[1], allURL, all);
      expect(
        await rows.filter({ hasText: title }).getByTestId("replied-to-link").allInnerTexts(),
      ).toEqual([initialRoutes.text, "Which pier?"]);
      const current = rows.filter({ hasText: title });
      await checkVisibility(current.nth(answer ? 1 : 0));
      expect(await rows.getByText("Hidden", { exact: true }).count()).toBe(Number(hidden));
      await capture(page, "all");
      await page.goBack();
      await show.waitFor();
      await checkSelected("back");
      expect(reads).toHaveLength(2);
    }
  } finally {
    context.off("request", observeList);
    await page.close();
  }
  expect(article.url()).toBe(address);
  expect(await view.count()).toBe(0);

  async function checkVisibility(row: Locator, isHidden = hidden) {
    expect(await row.getByRole("button", { name: "0", exact: true }).count()).toBe(0);
    const badge = row.getByText("Hidden", { exact: true });
    expect(await badge.count()).toBe(Number(isHidden));
    const toggle = row.getByRole("button", { name: isHidden ? "Show" : "Hide", exact: true });
    expect(await toggle.isEnabled()).toBe(true);
    expect(
      await row.getByRole("button", { name: isHidden ? "Hide" : "Show", exact: true }).count(),
    ).toBe(0);
    if (!isHidden && !visit?.verifyShow) return;
    const parts = {
      portrait: row.getByText(answer ? "HR" : "FP", { exact: true }),
      author: row.getByText(answer ? readerName : authorName, { exact: true }),
      title: row.getByText(title, { exact: true }),
      context: row.getByTestId("replied-to-link"),
      body: row.getByText(body, { exact: true }),
    };
    for (const [label, item] of Object.entries(parts))
      expect(await opacity(item), "Selected reply " + label).toBe(isHidden ? 0.5 : 1);
    for (const item of [
      ...(isHidden ? [badge] : []),
      toggle,
      row.getByTestId("replies-metric"),
      row.getByRole("button", { name: "Comment actions" }),
    ]) {
      expect(await item.isVisible()).toBe(true);
      expect(await opacity(item)).toBe(1);
    }
  }
}

async function checkAnswerPanel(panel: Locator, href: string, width: number, hidden: boolean) {
  const times = panel.getByText("Just now", { exact: true });
  const response = panel.getByText("Thank you.", { exact: true });
  const badge = panel.getByText("Hidden", { exact: true });
  expect(await badge.count()).toBe(Number(hidden));
  if (hidden) {
    const badgeBox = (await badge.boundingBox())!;
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(width);
  }
  for (const name of [readerName, authorName])
    expect(
      await panel
        .getByText(name, { exact: true })
        .evaluate((node) => node.scrollWidth <= node.clientWidth),
      "Full thread author at " + width,
    ).toBe(true);
  const actions = panel.getByRole("button", { name: "Comment actions" });
  const replies = panel.getByTestId("replies-metric");
  const toggles = panel
    .getByTestId("comment-thread-list")
    .getByRole("button")
    .filter({ hasText: /^(Show|Hide)$/ });
  expect(await toggles.allTextContents()).toEqual([hidden ? "Show" : "Hide", "Hide"]);
  expect(await actions.count()).toBe(2);
  expect(await replies.first().getAttribute("href")).toBe(href);
  expect(await replies.last().getAttribute("href")).toBeNull();
  // The detail omits the report total, unlike the selected list. Both flags show an inactive zero.
  expect(await panel.getByText("0", { exact: true }).count()).toBe(7);
  expect(await panel.getByRole("button", { name: "0", exact: true }).count()).toBe(0);
  for (const metric of ["likes", "dislikes"])
    expect(await panel.getByTestId(metric + "-metric").allInnerTexts()).toEqual(["0", "0"]);
  for (const [label, item] of Object.entries({
    portrait: panel.getByText("HR", { exact: true }),
    author: panel.getByText(readerName, { exact: true }),
    time: times.first(),
    context: panel.getByTestId("replied-to-link"),
    body: panel.getByText(initialRoutes.text, { exact: true }),
  })) {
    // Substitute the published response's measured opacity for the hidden answer's.
    const observed = await opacity(changed && hidden && label === "body" ? response : item);
    expect
      .soft(observed, (hidden ? "Hidden" : "Restored") + " thread " + label + " at " + width)
      .toBe(hidden ? 0.5 : 1);
  }
  for (const item of [
    ...(hidden ? [badge] : []),
    panel.getByText("FP", { exact: true }),
    panel.getByText(authorName, { exact: true }),
    times.last(),
    response,
    ...(await replies.all()),
  ]) {
    expect(await item.isVisible()).toBe(true);
    expect(await opacity(item)).toBe(1);
  }
  for (const button of [...(await toggles.all()), ...(await actions.all())]) {
    expect(await button.isEnabled()).toBe(true);
    expect(await opacity(button)).toBe(1);
  }
  const top = async (item: Locator) => (await item.boundingBox())!.y;
  for (const i of [0, 1]) {
    const toggle = toggles.nth(i);
    expect(await toggle.locator("span").isVisible()).toBe(width !== 390);
    const y = await top(toggle);
    const row = i === 0 ? "Answer" : "Response";
    expect((await top(replies.nth(i))) - y > 20, row + " counts wrap at " + width).toBe(
      width === 390 && (!hidden || i === 1),
    );
    expect((await top(actions.nth(i))) - y > 20, row + " menu wraps at " + width).toBe(
      width === 390 || i === 1,
    );
  }
}
