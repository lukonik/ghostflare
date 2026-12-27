import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import {
  adminComments,
  authorName,
  json,
  loadLocalComments,
  membersComments,
  readerName,
  thread,
} from "../comment-fixture";
import { initialRoutes } from "../discussion-fixture";
import { admin, identity, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";

test("View in admin opens the individual Source reply and returns to it after Show all comments", async () => {
  // The phone visit reuses the publication, including the earlier desktop discussion.
  const all: Awaited<ReturnType<typeof adminThreads>>["listing"] = [];
  await withReplyReaders(2927, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const {
      id,
      child,
      response,
      width,
      row,
      title,
      panel,
      listURL,
      answerThread,
      listing,
      verifyAccess,
      verifyPanel,
      verifyReads,
      verifyUnchanged,
    } = await adminThreads(staff, author, reader, authorId, guest);
    all.unshift(...listing);
    const context = staff.context();
    if (width === 1280) await loadLocalComments(context, bundle);
    await verifyAccess(answerThread);
    await identity(staff, false);
    const { requests: panelReads, stop } = watchComments(staff);
    await row.getByTestId("replies-metric").click();
    await verifyPanel("answer");
    await verifyReads("answer", panelReads);
    const writes: string[] = [];
    function observe(request: Request) {
      const { pathname } = new URL(request.url());
      if (
        request.method() !== "GET" &&
        (pathname.startsWith(admin) || pathname.startsWith(membersComments))
      )
        writes.push(pathname);
    }
    context.on("request", observe);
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
    for (const name of ["answer", "response"]) {
      const answer = name === "answer";
      const key: string = answer ? child : response.id;
      const singleURL = browseURL("id:'" + key + "'");
      const body = answer ? initialRoutes.text : "Thank you.";
      const capture = async (page: Page, scene: string) => {
        if (!changed)
          await page.screenshot({
            animations: "disabled",
            path: "test-results/view-in-admin/" + [target, name, scene, width].join("-") + ".png",
          });
      };
      await panel
        .getByRole("button", { name: "Comment actions" })
        .nth(answer ? 0 : 1)
        .click();
      const [article] = await Promise.all([
        context.waitForEvent("page"),
        staff.getByRole("menuitem", { name: "View on post" }).click(),
      ]);
      try {
        await article.setViewportSize(staff.viewportSize()!);
        await article.bringToFront();
        const root = thread(article);
        const mark = root.getByTestId("comment-content").locator("mark");
        await mark.waitFor();
        expect(await mark.innerText()).toBe(body);
        await mark.waitFor({ state: "hidden", timeout: 5000 });
        const address = answerThread.selected.comments[0].post.url + "#ghost-comments-" + key;
        expect(article.url()).toBe(address);
        await identity(article, false);
        await root
          .getByTestId("more-button")
          .nth(answer ? 1 : 2)
          .locator("button")
          .click();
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
          await page.setViewportSize(staff.viewportSize()!);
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
          const threadLink = (value: string) =>
            "#/comments/?id=is%3A" + key + "&thread=is%3A" + value;
          const snippet = rows.getByTestId("replied-to-link");
          const replies = rows.getByTestId("replies-metric");
          async function checkSelected(scene: string) {
            expect(page.url()).toBe(selected);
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
            for (const label of ["Hide", "Comment actions"]) {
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
            await capture(page, scene);
          }
          await checkSelected("selected");
          expect(reads).toHaveLength(1);
          const observed = await checkList(reads[0], singleURL, [listing[answer ? 1 : 0]]);
          expect
            .soft(
              changed ? (answer ? response.id : child) : observed,
              [name, "selected ID at", width].join(" "),
            )
            .toBe(key);
          for (const viewer of [guest, author, reader]) {
            const denied = await json(
              await viewer.request.get(singleURL),
              403,
              "Staff list requires staff sign-in",
            );
            expect(denied.errors).toMatchObject([
              { type: "NoPermissionError", message: "Authorization failed" },
            ]);
          }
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
          await capture(page, "all");
          await page.goBack();
          await show.waitFor();
          await checkSelected("back");
          expect(reads).toHaveLength(2);
        } finally {
          context.off("request", observeList);
          await page.close();
        }
        expect(article.url()).toBe(address);
        expect(await view.count()).toBe(0);
      } finally {
        await article.close();
      }
      await staff.bringToFront();
      await verifyPanel("answer");
      expect(writes).toEqual([]);
      expect(panelReads).toHaveLength(2);
    }
    context.off("request", observe);
    stop();
    await verifyAccess(answerThread);
    await verifyUnchanged();
  });
});
