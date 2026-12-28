import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { type Listing, viewInAdmin } from "../admin-selection";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import {
  adminComments,
  json,
  loadLocalComments,
  membersComments,
  readerEmail,
  thread,
} from "../comment-fixture";
import { rowActions } from "../comment-links";
import { initialRoutes, reportQueue } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const messages = ["Which pier?", initialRoutes.text, "Thank you."];
const buttons = ["like-button", "dislike-button", "reply-button"];
const actions = [...buttons, "more-button"];

async function checkLinks(page: Page) {
  const links = thread(page).getByTestId("comment-content").getByRole("link");
  expect(await links.allInnerTexts()).toEqual(["the route", "the route"]);
  expect(
    await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))),
  ).toEqual(["/maps/", "/updates/"]);
}

test("Hide and restore a reply on Source from the Admin thread", () => moderate("response"));
test("Hide and restore a reported answer above a visible response", () => moderate("answer"));

test("View in admin from the hidden reported answer before restoring it on Source", () =>
  moderate("answer", "list"));
test("View in admin from the hidden response before restoring it on Source", () =>
  moderate("response", "list"));
test("Open the hidden answer thread in Admin and return to the selected reply", () =>
  moderate("answer", "thread"));

test("Restore a hidden answer from the Admin thread", () => moderate("answer", "restore"));

async function moderate(
  selection: "answer" | "response",
  openHidden?: "list" | "thread" | "restore",
) {
  const previous: Listing = [];
  const answer = selection === "answer";
  const index = answer ? 1 : 2;
  const restore = openHidden === "restore";
  const folder = restore ? "restore-thread" : answer ? "answer-moderation" : "source-moderation";
  const port = restore ? 2933 : openHidden === "thread" ? 2931 : openHidden ? 2929 : 2925;
  await withReplyReaders(port, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const discussion = await adminThreads(staff, author, reader, authorId, guest);
    const {
      id,
      child,
      response,
      width,
      row,
      panel,
      answerThread,
      read,
      verifyAccess,
      verifyPanel,
      verifyUnchanged,
    } = discussion;
    const context = staff.context();
    if (width === 1280) await loadLocalComments(context, bundle);
    await loadLocalComments(guest, bundle);
    await guest.setViewportSize(staff.viewportSize()!);
    await verifyAccess(answerThread);
    const { post, member, created_at, html } = answer
      ? answerThread.selected.comments[0]
      : answerThread.replies.comments[0];
    const reply = answer ? child : (response.id as string);
    const path = adminComments + reply + "/";
    const reports = adminComments + child + "/reports/";
    const report = await read(reports);
    expect(report.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
    const queue = await reportQueue(staff);
    const payload = (status: string) => ({ comments: [{ id: reply, status }] });
    const capture = async (page: Page, scene: string) => {
      if (!changed && (!openHidden || (restore && scene.startsWith("owner-"))))
        await page.screenshot({
          animations: "disabled",
          path: "test-results/" + folder + "/" + [target, scene, width].join("-") + ".png",
        });
    };
    async function freshViews(stage: string, hidden: boolean) {
      const hideAnswer = hidden && answer;
      const hideResponse = hidden && !answer;
      for (const [label, page] of [
        ["guest", guest],
        ["author", author],
        ["reader", reader],
      ] as const) {
        const denied = await json(
          await page.request.put(path, { data: payload(hidden ? "published" : "hidden") }),
          403,
          "Reader cannot moderate",
        );
        expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
        const listing = await json(
          await page.request.get(membersComments + "post/" + post.id + "/"),
          200,
          "Public discussion",
        );
        const first = {
          id: child,
          parent_id: id,
          in_reply_to_id: null,
          in_reply_to_snippet: null,
          status: hideAnswer ? "hidden" : "published",
          html: hideAnswer ? null : initialRoutes.body,
          count: { direct_replies: hideResponse ? 0 : 1 },
        };
        const last = {
          id: response.id,
          parent_id: id,
          in_reply_to_id: child,
          in_reply_to_snippet: hideAnswer ? "[removed]" : initialRoutes.text,
          status: hideResponse ? "hidden" : "published",
          html: hideResponse ? null : "<p>Thank you.</p>",
        };
        expect(listing.comments).toMatchObject([
          {
            id,
            count: { replies: hidden ? 1 : 2, direct_replies: hideAnswer ? 0 : 1 },
            replies: hideResponse ? [first] : [first, last],
          },
        ]);
        const reads = [listing];
        for (const item of [first, last]) {
          const detail = await json(
            await page.request.get(membersComments + item.id + "/"),
            200,
            "Public reply",
          );
          expect(detail.comments).toMatchObject([item]);
          reads.push(detail);
        }
        const raw = JSON.stringify(reads);
        for (const value of [
          fixture.email,
          readerEmail,
          report.comment_reports[0].id,
          '"reports"',
          '"can_comment"',
        ])
          expect(raw).not.toContain(value);
        await page.bringToFront();
        const doc = await page.goto(post.url);
        expect(doc?.status()).toBe(200);
        if (hidden) {
          const source = await doc!.text();
          for (const value of answer ? ["the route", "/maps/", "/updates/"] : ["Thank you."]) {
            expect(raw).not.toContain(value);
            expect(source).not.toContain(value);
          }
        }
        const root = thread(page);
        const texts = messages.filter((_, i) => !hidden || i !== index);
        await expect.poll(() => root.getByTestId("comment-content").allInnerTexts()).toEqual(texts);
        expect(await root.getByTestId("count").innerText()).toBe(texts.length + " comments");
        expect(await root.getByTestId("main-form").count()).toBe(page === guest ? 0 : 1);
        const controls = page === guest ? buttons : actions;
        expect(await rowActions(root.getByTestId("animated-comment"))).toEqual(
          hideAnswer ? [controls, [], controls] : texts.map(() => controls),
        );
        expect(await root.getByTestId("blank-avatar").count()).toBe(Number(hideAnswer));
        expect(
          await root.getByText("This comment has been hidden.", { exact: true }).isVisible(),
        ).toBe(hideAnswer);
        if (hideAnswer) {
          expect(await root.getByTestId("comment-content").getByRole("link").count()).toBe(0);
        } else await checkLinks(page);
        await page
          .locator(".gh-comments")
          .evaluate((node) => node.scrollIntoView({ block: "center" }));
        await capture(page, label + "-" + stage);
      }
      expect(await read(reports)).toEqual(report);
      expect(await reportQueue(staff)).toEqual(
        queue.map((item: { id: string }) =>
          hideAnswer && item.id === child ? { ...item, status: "hidden" } : item,
        ),
      );
    }
    const panelReads = watchComments(staff);
    await row.getByTestId("replies-metric").click();
    await verifyPanel("answer");
    await discussion.verifyReads("answer", panelReads.requests);
    await panel
      .getByRole("button", { name: "Comment actions" })
      .nth(index - 1)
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
      expect(await mark.innerText()).toBe(messages[index]);
      await mark.waitFor({ state: "hidden", timeout: 5000 });
      const rows = root.getByTestId("animated-comment");
      const selected = rows.nth(index);
      const menu = root.getByTestId("comment-context-menu-inner");
      const requests: Request[] = [];
      await expect.poll(() => rowActions(rows)).toEqual([actions, actions, actions]);
      article.on("request", (r) => {
        const { pathname } = new URL(r.url());
        if (
          r.isNavigationRequest() ||
          pathname.startsWith(adminComments) ||
          (r.method() !== "GET" &&
            (pathname.startsWith(membersComments) || pathname.startsWith(admin)))
        )
          requests.push(r);
      });
      const stages = restore
        ? ["before", "hidden", "return", "reload"]
        : ["before", "hidden", "restored"];
      let staleCount: string | undefined;
      for (const stage of stages) {
        // Show in Admin refreshes the discussion for readers, but the existing Source tab keeps its local state.
        const hidden = stage === "hidden" || stage === "return";
        if (stage !== "return" && stage !== "reload") await freshViews(stage, hidden);
        await article.bringToFront();
        await identity(article, false);
        expect(article.url()).toBe(post.url + "#ghost-comments-" + reply);
        expect(await root.getByTestId("signup-button").innerText()).toBe("Sign up now");
        expect(await root.getByTestId("main-form").count()).toBe(0);
        expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual(messages);
        await checkLinks(article);
        const count = await root.getByTestId("count").innerText();
        if (stage === "return") staleCount = count;
        expect
          .soft(
            changed && stage === "reload"
              ? staleCount
              : changed && stage === "hidden"
                ? "3 comments"
                : count,
            "Owner count at " + width + " / " + stage,
          )
          .toBe(hidden ? "2 comments" : "3 comments");
        expect(await rowActions(rows)).toEqual(
          messages.map((_, i) => (hidden && i === index ? ["more-button"] : actions)),
        );
        expect(await selected.getByText("Hidden for members", { exact: true }).isVisible()).toBe(
          hidden,
        );
        expect(await selected.locator('a[href="#ghost-comments-' + reply + '"]').isVisible()).toBe(
          true,
        );
        // Ghost dims a wrapper, while Source dims the content itself.
        const opacity = await root.getByTestId("comment-content").evaluateAll((nodes) =>
          nodes.map((node) => {
            let value = 1;
            for (let el: Element | null = node; el; el = el.parentElement)
              value *= Number(getComputedStyle(el).opacity);
            return value;
          }),
        );
        expect(opacity).toEqual(messages.map((_, i) => (hidden && i === index ? 0.3 : 1)));
        await capture(article, "owner-" + stage);
        await root.getByTestId("more-button").nth(index).locator("button").click();
        const command = hidden ? "Show comment" : "Hide comment";
        await expect
          .poll(() => menu.innerText())
          .toBe(
            (hidden || target === "packaged" ? "" : "Copy link\n") + "View in admin\n" + command,
          );
        expect(await menu.getByRole("link").getAttribute("href")).toBe(
          new URL("/ghost/#/comments/?id=is:" + reply, post.url).href,
        );
        const action = menu.getByRole("button", { name: command });
        expect(await action.isEnabled(), command).toBe(true);
        await capture(article, "menu-" + stage);
        if (stage === "restored" || stage === "reload") break;
        if (stage === "return") {
          expect(requests.map((r) => r.method())).toEqual(["PUT"]);
          const nav = await article.reload();
          expect(nav?.status()).toBe(200);
          await mark.waitFor();
          expect(await mark.innerText()).toBe(messages[index]);
          await mark.waitFor({ state: "hidden", timeout: 5000 });
          await expect.poll(() => rowActions(rows)).toEqual([actions, actions, actions]);
          continue;
        }
        if (hidden && openHidden) {
          if (restore) await verifyModeration(requests[0], "hidden");
          await viewInAdmin(
            article,
            [guest, author, reader],
            discussion,
            previous,
            selection,
            "hidden",
            openHidden === "thread" || restore
              ? {
                  verifyAfterThread: () => freshViews("after-thread", !restore),
                  verifyShow: restore ? (req) => verifyModeration(req, "published") : undefined,
                }
              : undefined,
          );
          await article.bringToFront();
          if (restore) continue;
          await root.getByTestId("more-button").nth(index).locator("button").click();
          await action.waitFor();
        }
        if (width === 390) await action.press("Enter");
        else await action.click();
        await menu.waitFor({ state: "hidden" });
        await expect
          .poll(() => selected.getByText("Hidden for members", { exact: true }).isVisible())
          .toBe(!hidden);
        expect(requests.map((r) => r.method())).toEqual(hidden ? ["PUT", "PUT", "GET"] : ["PUT"]);
      }
      if (restore) {
        // Ignore child-frame navigations made by the embedded Ghost client on reload.
        const after = requests
          .slice(1)
          .filter((r) => !r.isNavigationRequest() || r.frame() === article.mainFrame());
        const browse = new URL(adminComments + "post/" + post.id + "/", post.url);
        browse.search = new URLSearchParams({
          limit: "20",
          page: "1",
          order: "count__net_score desc, created_at desc",
        }).toString();
        expect(after.map((r) => [r.method(), r.url()])).toEqual([
          ["GET", post.url],
          ["GET", browse.href],
        ]);
        expect(after[1].postData()).toBeNull();
        const result = await json((await after[1].response())!, 200, "Reload staff discussion");
        expect(result.comments).toMatchObject([
          {
            id,
            status: "published",
            html: "<p>Which pier?</p>",
            count: { replies: 2, direct_replies: 1 },
            replies: [
              {
                id: child,
                parent_id: id,
                status: "published",
                html,
                count: { direct_replies: 1, reports: 1 },
              },
              {
                id: response.id,
                parent_id: id,
                in_reply_to_id: child,
                in_reply_to_snippet: initialRoutes.text,
                status: "published",
                html: "<p>Thank you.</p>",
                count: { direct_replies: 0, reports: 0 },
              },
            ],
          },
        ]);
        expect(result.meta.pagination).toEqual({
          page: 1,
          limit: 20,
          pages: 1,
          total: 1,
          next: null,
          prev: null,
        });
        for (const viewer of [guest, author, reader]) {
          const denied = await json(
            await viewer.request.get(browse.href),
            403,
            "Staff discussion requires staff sign-in",
          );
          expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
        }
        // The secondary staff browse can fail after the role lookup succeeds.
        // Public permalink rows and staff controls should still be available.
        await article.route(
          browse.href,
          (route) => route.fulfill({ status: 500, json: { errors: [{ message: "Unavailable" }] } }),
          { times: 1 },
        );
        const [failed, retry] = await Promise.all([
          article.waitForResponse(browse.href, { timeout: 10000 }),
          article.reload(),
        ]);
        expect(retry?.status()).toBe(200);
        expect(failed.status()).toBe(500);
        await expect.poll(() => rowActions(rows)).toEqual([actions, actions, actions]);
        await mark.waitFor({ state: "hidden", timeout: 5000 });
        expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual(messages);
        expect(await root.getByTestId("count").innerText()).toBe("3 comments");
        await checkLinks(article);
        expect(requests.filter((r) => r.method() !== "GET")).toHaveLength(1);
      } else {
        expect(requests).toHaveLength(3);
        await verifyModeration(requests[0], "hidden");
        await verifyModeration(requests[1], "published");
        await verifyModeration(requests[2], "published", true);
      }

      async function verifyModeration(
        req: Request,
        status: "hidden" | "published",
        detail = false,
      ) {
        expect(req.method()).toBe(detail ? "GET" : "PUT");
        expect(req.url()).toBe(new URL(path, post.url).href);
        if (!detail) {
          expect(req.headers()["content-type"]).toBe("application/json");
          expect(req.postDataJSON()).toEqual(payload(status));
        } else expect(req.postData()).toBeNull();
        const res = (await req.response())!;
        const result = await json(res, 200, "Staff " + req.method() + " " + status);
        if (!detail) {
          const base = "/api/members/comments/";
          expect(res.headers()["x-cache-invalidate"]).toBe(
            [base + "post/" + post.id + "/", base + id + "/replies/", base + reply + "/"].join(
              ", ",
            ),
          );
        }
        expect(result).toEqual({
          comments: [
            {
              id: reply,
              parent_id: id,
              in_reply_to_id: answer ? null : child,
              in_reply_to_snippet: answer ? null : initialRoutes.text,
              status,
              html,
              created_at,
              edited_at: null,
              pinned: false,
              member,
              replies: [],
              liked: false,
              disliked: false,
              count: {
                replies: 0,
                direct_replies: answer ? 1 : 0,
                likes: 0,
                ...(detail ? { dislikes: 0, reports: answer ? 1 : 0 } : {}),
              },
            },
          ],
        });
      }
    } finally {
      await article.close();
    }
    await verifyAccess(answerThread);
    expect(panelReads.requests).toHaveLength(2);
    panelReads.stop();
    await verifyUnchanged();
    previous.unshift(...discussion.listing);
  });
}
