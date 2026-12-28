import type { Locator, Page, Request } from "playwright";
import { expect, test } from "vitest";
import { type Listing, viewInAdmin } from "../admin-selection";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import {
  adminComments,
  authorName,
  json,
  loadLocalComments,
  membersComments,
  readerEmail,
  readerName,
  thread,
} from "../comment-fixture";
import { bodyOpacities, checkLanding, rowActions } from "../comment-links";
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
const unavailableMessage = "The linked comment is no longer available.";

async function checkLinks(page: Page) {
  const links = thread(page).getByTestId("comment-content").getByRole("link");
  expect(await links.allInnerTexts()).toEqual(["the route", "the route"]);
  expect(
    await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))),
  ).toEqual(["/maps/", "/updates/"]);
}

async function checkQuestionByline(question: Locator) {
  // The questioner also wrote the nested response. That byline alone is insufficient.
  const names = question.getByText(authorName, { exact: true });
  expect(await names.count()).toBe(2);
  expect(await names.first().isVisible()).toBe(true);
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

test("Revisit a hidden Source answer as a staff owner", () => moderate("answer", "revisit"));

test("Show a hidden answer from its reloaded Source link", () => moderate("answer", "show"));

test("Hide and show a question on Source", () => moderate("question"));

test("Return to a hidden question on the plain article and choose Show comment", () =>
  moderate("question", "show-plain"));
test("Return to a hidden question by reloading its link and choose Show comment", () =>
  moderate("question", "show"));
test("Return to a hidden last reply on the plain article and choose Show comment", () =>
  moderate("response", "show-plain"));
test("Reload the hidden last reply link before and after Show on the plain article", () =>
  moderate("response", "show-link"));

async function moderate(
  selection: "question" | "answer" | "response",
  openHidden?: "list" | "thread" | "restore" | "revisit" | "show" | "show-plain" | "show-link",
) {
  const previous: Listing = [];
  const answer = selection === "answer";
  const question = selection === "question";
  const index = question ? 0 : answer ? 1 : 2;
  const revisit = openHidden === "revisit";
  const restore = openHidden === "restore" || revisit;
  const replyLink = openHidden === "show-link";
  const plainVisit = openHidden === "show-plain" || replyLink;
  const show = openHidden === "show" || plainVisit;
  const checkReads = plainVisit && selection === "response";
  const folders = {
    "show-link": "show-response-link",
    "show-plain": question ? "show-question-plain" : "show-response-plain",
    show: question ? "show-question-link" : "show-answer",
    revisit: "revisit-answer",
    restore: "restore-thread",
  };
  const ports = {
    "show-link": 2961,
    "show-plain": question ? 2941 : 2959,
    show: question ? 2943 : 2937,
    revisit: 2935,
    restore: 2933,
    thread: 2931,
    list: 2929,
  };
  const captures = {
    question: "question-moderation",
    answer: "answer-moderation",
    response: "source-moderation",
  };
  const folder =
    openHidden && openHidden !== "thread" && openHidden !== "list"
      ? folders[openHidden]
      : captures[selection];
  const port = openHidden ? ports[openHidden] : question ? 2939 : 2925;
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
      questionThread,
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
    const ownerThread = question ? questionThread : answerThread;
    await verifyAccess(ownerThread);
    const {
      id: selectedId,
      post,
      member,
      created_at,
      html,
    } = selection === "response"
      ? answerThread.replies.comments[0]
      : ownerThread.selected.comments[0];
    const path = adminComments + selectedId + "/";
    const browse = new URL(adminComments + "post/" + post.id + "/", post.url);
    browse.search = new URLSearchParams({
      limit: "20",
      page: "1",
      order: "count__net_score desc, created_at desc",
    }).toString();
    const reports = adminComments + child + "/reports/";
    const report = await read(reports);
    expect(report.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
    const queue = await reportQueue(staff);
    const payload = (status: string) => ({ comments: [{ id: selectedId, status }] });
    const capture = async (page: Page, scene: string) => {
      if (!changed && (show || revisit || !openHidden || (restore && scene.startsWith("owner-"))))
        await page.screenshot({
          animations: scene === "owner-highlight" ? "allow" : "disabled",
          path: "test-results/" + folder + "/" + [target, scene, width].join("-") + ".png",
        });
    };
    async function freshViews(stage: string, hidden: boolean) {
      const hideAnswer = hidden && answer;
      const hideResponse = hidden && selection === "response";
      const hideQuestion = hidden && question;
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
        if (stage === "revisited") {
          const refused = await json(
            await page.request.get(browse.href),
            403,
            "Hidden staff discussion",
          );
          expect(refused.errors).toMatchObject([{ type: "NoPermissionError" }]);
        }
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
        const parent = {
          id,
          status: hideQuestion ? "hidden" : "published",
          html: hideQuestion ? null : "<p>Which pier?</p>",
          count: {
            replies: hideAnswer || hideResponse ? 1 : 2,
            direct_replies: hideAnswer ? 0 : 1,
          },
          replies: hideResponse ? [first] : [first, last],
        };
        expect(listing.comments).toMatchObject([parent]);
        const reads = [listing];
        for (const item of question ? [parent, first, last] : [first, last]) {
          const detail = await json(
            await page.request.get(membersComments + item.id + "/"),
            200,
            "Public comment",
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
        const direct = replyLink && (stage === "revisited" || stage === "restored");
        // A fragment-only navigation would reuse the discussion from before the write.
        if (direct) await page.goto("about:blank");
        const address = post.url + (direct ? "#ghost-comments-" + selectedId : "");
        const doc = await page.goto(address);
        expect(doc?.status()).toBe(200);
        if (hidden) {
          const source = await doc!.text();
          for (const value of answer ? ["the route", "/maps/", "/updates/"] : [messages[index]]) {
            expect(raw).not.toContain(value);
            expect(source).not.toContain(value);
          }
        }
        const root = thread(page);
        const texts = messages.filter((_, i) => !hidden || i !== index);
        await expect.poll(() => root.getByTestId("comment-content").allInnerTexts()).toEqual(texts);
        if (direct) {
          const notice = root.getByText(unavailableMessage, { exact: true });
          const mark = root.getByTestId("comment-content").locator("mark");
          await (hidden ? notice : mark).waitFor({ timeout: 5000 });
          expect(page.url()).toBe(address);
          expect(await notice.isVisible()).toBe(hidden);
          expect(await mark.allInnerTexts()).toEqual(hidden ? [] : [messages[index]]);
        }
        expect(await root.getByTestId("count").innerText()).toBe(texts.length + " comments");
        expect(await root.getByTestId("main-form").count()).toBe(page === guest ? 0 : 1);
        const controls = page === guest ? buttons : actions;
        const placeholder = hideQuestion || hideAnswer;
        const visibleRows = placeholder ? messages : texts;
        expect(await rowActions(root.getByTestId("animated-comment"))).toEqual(
          visibleRows.map((_, i) => (placeholder && i === index ? [] : controls)),
        );
        expect(await root.getByTestId("blank-avatar").count()).toBe(Number(placeholder));
        expect(
          await root.getByText("This comment has been hidden.", { exact: true }).isVisible(),
        ).toBe(placeholder);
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
        queue.map((item: { id: string; parent: object }) => {
          if (item.id !== child) return item;
          if (hideQuestion) return { ...item, parent: { ...item.parent, status: "hidden" } };
          return hideAnswer ? { ...item, status: "hidden" } : item;
        }),
      );
    }
    const panelReads = watchComments(staff);
    const panelName = question ? "question" : "answer";
    await row.getByTestId(question ? "replied-to-link" : "replies-metric").click();
    await verifyPanel(panelName);
    await discussion.verifyReads(panelName, panelReads.requests);
    await panel
      .getByRole("button", { name: "Comment actions" })
      .nth(selection === "response" ? 1 : 0)
      .click();
    const [linked] = await Promise.all([
      context.waitForEvent("page"),
      staff.getByRole("menuitem", { name: "View on post" }).click(),
    ]);
    async function openPlainTab() {
      const [tab] = await Promise.all([
        context.waitForEvent("page"),
        staff.evaluate(() => {
          window.open("about:blank", "_blank", "noopener");
        }),
      ]);
      await tab.setViewportSize(staff.viewportSize()!);
      return tab;
    }
    // Keep the original link open for a real reload after Show in a separate tab.
    const plain = replyLink ? await openPlainTab() : undefined;
    try {
      await linked.setViewportSize(staff.viewportSize()!);
      await linked.bringToFront();
      const initial = thread(linked);
      const arrival = initial.getByTestId("comment-content").locator("mark");
      await arrival.waitFor();
      expect(await arrival.innerText()).toBe(messages[index]);
      await arrival.waitFor({ state: "hidden", timeout: 5000 });
      const requests: Request[] = [];
      const initialReads: Request[] = [];
      await expect
        .poll(() => rowActions(initial.getByTestId("animated-comment")))
        .toEqual([actions, actions, actions]);
      function observeOwner(r: Request) {
        const { pathname } = new URL(r.url());
        if (
          checkReads &&
          r.method() === "GET" &&
          (pathname.startsWith(membersComments) || pathname === admin + "users/me/")
        )
          initialReads.push(r);
        if (
          r.isNavigationRequest() ||
          pathname.startsWith(adminComments) ||
          (r.method() !== "GET" &&
            (pathname.startsWith(membersComments) || pathname.startsWith(admin)))
        )
          requests.push(r);
      }
      linked.on("request", observeOwner);
      plain?.on("request", observeOwner);
      async function verifyInitialReads(page: Page, hidden: boolean) {
        // The owner's public list also omits a hidden last reply. Only the staff read adds it.
        const roles = admin + "users/me/";
        const counts = membersComments + "counts/";
        const list = membersComments + "post/" + post.id + "/";
        const detail = membersComments + selectedId + "/";
        const fragment = replyLink && page === linked;
        const reads = initialReads.splice(0);
        expect(reads.map((r) => new URL(r.url()).pathname).sort()).toEqual(
          [roles, counts, list, ...(fragment ? [detail] : [])].sort(),
        );
        for (const req of reads) {
          expect(req.frame().page() === page).toBe(true);
          const url = new URL(req.url());
          const res = (await req.response())!;
          expect(res.status()).toBe(200);
          if (url.pathname === roles) expect(url.search).toBe("?include=roles");
          else if (url.pathname === counts) {
            expect(url.search).toBe("?ids=" + post.id);
            expect((await res.json())[post.id]).toBe(hidden ? 2 : 3);
          } else if (url.pathname === detail) {
            expect(url.search).toBe("");
            const body = await res.json();
            expect(body.comments).toMatchObject([
              {
                id: selectedId,
                parent_id: id,
                in_reply_to_id: child,
                status: hidden ? "hidden" : "published",
                html: hidden ? null : html,
              },
            ]);
            if (hidden) expect(JSON.stringify(body)).not.toContain(messages[index]);
          } else {
            expect([...url.searchParams].sort()).toEqual([...browse.searchParams].sort());
            const replies = hidden ? [{ id: child }] : [{ id: child }, { id: response.id }];
            expect((await res.json()).comments).toMatchObject([{ id, replies }]);
          }
        }
      }
      const stages = show
        ? ["before", "hidden", "restored", "reload"]
        : restore
          ? ["before", "hidden", "return", "reload"]
          : ["before", "hidden", "restored"];
      let staleCount: string | undefined;
      for (const stage of stages) {
        const article = stage === "restored" && plain ? plain : linked;
        const root = thread(article);
        const rows = root.getByTestId("animated-comment");
        const selected = rows.nth(index);
        const menu = root.getByTestId("comment-context-menu-inner");
        const mark = root.getByTestId("comment-content").locator("mark");
        const notice = root.getByText(unavailableMessage, { exact: true });
        // Show in Admin refreshes the discussion for readers, but the existing Source tab keeps its local state.
        const hidden = stage === "hidden" || stage === "return";
        const afterShow = show && (stage === "restored" || stage === "reload");
        const unavailable = show && !plainVisit && stage === "restored";
        if (afterShow) {
          const reload = stage === "reload";
          const highlight = reload && openHidden !== "show-plain";
          if (reload) {
            // Show must not supply any of the public reads expected from the reload.
            expect(initialReads).toHaveLength(0);
            await article.bringToFront();
            const doc = await article.reload();
            expect(doc?.status()).toBe(200);
            if (highlight) await mark.waitFor({ timeout: 5000 });
            // With no highlight to wait for, let Ghost finish fading in the three rows.
            else await expect.poll(() => bodyOpacities(article)).toEqual([1, 1, 1]);
          }
          const marks = await mark.allInnerTexts();
          expect
            .soft(
              changed ? (highlight ? [] : [messages[index]]) : marks,
              "Restored highlight / " + stage,
            )
            .toEqual(highlight ? [messages[index]] : []);
          if (highlight) {
            if (replyLink) {
              await expect.poll(() => bodyOpacities(article)).toEqual([1, 1, 1]);
              await checkLanding(article, selected.getByTestId("comment-content"));
              expect(await mark.allInnerTexts()).toEqual([messages[index]]);
            }
            await capture(article, "owner-highlight");
            await mark.waitFor({ state: "hidden", timeout: 5000 });
          }
          await expect.poll(() => rowActions(rows)).toEqual([actions, actions, actions]);
          if (reload && checkReads) await verifyInitialReads(article, false);
          const visible = await notice.isVisible();
          expect.soft(changed ? !visible : visible, "Restored notice / " + stage).toBe(unavailable);
          expect(
            await rows
              .nth(1)
              .getByTestId("animated-comment")
              .getByTestId("comment-content")
              .allInnerTexts(),
          ).toEqual(["Thank you."]);
          expect(await rows.nth(1).getByText(readerName, { exact: true }).isVisible()).toBe(true);
          expect(await mark.count()).toBe(0);
          await article
            .locator(".gh-comments")
            .evaluate((el) => el.scrollIntoView({ block: "center" }));
        }
        if (stage !== "return" && stage !== "reload") await freshViews(stage, hidden);
        await article.bringToFront();
        await identity(article, false);
        const withoutFragment = article === plain || (afterShow && openHidden === "show-plain");
        expect(article.url()).toBe(
          post.url + (withoutFragment ? "" : "#ghost-comments-" + selectedId),
        );
        expect(await root.getByTestId("signup-button").innerText()).toBe("Sign up now");
        expect(await root.getByTestId("main-form").count()).toBe(0);
        expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual(messages);
        await checkLinks(article);
        const count = await root.getByTestId("count").innerText();
        if (stage === "return") staleCount = count;
        expect
          .soft(
            changed && stage === "reload" && !show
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
        expect(
          await selected.locator('a[href="#ghost-comments-' + selectedId + '"]').isVisible(),
        ).toBe(true);
        // Ghost dims a wrapper, while Source dims the content itself.
        const opacity = await bodyOpacities(article);
        const observed = changed && question && hidden ? [0.3, 0.3, 0.3] : opacity;
        expect
          .soft(observed, "Only the selected message dims at " + width)
          .toEqual(messages.map((_, i) => (hidden && i === index ? 0.3 : 1)));
        if (question) {
          await checkQuestionByline(selected);
          const nested = selected.getByTestId("animated-comment");
          expect(
            await nested
              .first()
              .getByTestId("animated-comment")
              .getByTestId("comment-content")
              .allInnerTexts(),
          ).toEqual([messages[2]]);
          expect(await mark.count()).toBe(0);
          expect(await notice.isVisible()).toBe(unavailable);
        }
        await capture(article, "owner-" + stage);
        await root.getByTestId("more-button").nth(index).locator("button").click();
        const command = hidden ? "Show comment" : "Hide comment";
        await expect
          .poll(() => menu.innerText())
          .toBe(
            (hidden || target === "packaged" ? "" : "Copy link\n") +
              "View in admin\n" +
              (question ? "Pin comment\n" : "") +
              command,
          );
        expect(await menu.getByRole("link").getAttribute("href")).toBe(
          new URL("/ghost/#/comments/?id=is:" + selectedId, post.url).href,
        );
        const action = menu.getByRole("button", { name: command });
        expect(await action.isEnabled(), command).toBe(true);
        await capture(article, "menu-" + stage);
        if (stage === "restored" && show) {
          expect(await notice.isVisible()).toBe(unavailable);
          expect(await mark.count()).toBe(0);
          continue;
        }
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
        if (hidden && show) {
          await verifyModeration(requests[0], "hidden");
          if (plain) await revisitComment(linked, "fragment");
          const visit = plain ?? article;
          await revisitComment(visit, plainVisit ? "plain" : "fragment");
          if (checkReads) await verifyInitialReads(visit, true);
          await freshViews("revisited", true);
          await visit.bringToFront();
          expect(
            await thread(visit).getByText(unavailableMessage, { exact: true }).isVisible(),
          ).toBe(!plainVisit);
          expect(await thread(visit).getByTestId("comment-content").allInnerTexts()).toEqual(
            messages.filter((_, i) => plainVisit || i !== index),
          );
        } else if (hidden && openHidden && !question) {
          if (restore) await verifyModeration(requests[0], "hidden");
          if (revisit) {
            const plain = await openPlainTab();
            try {
              await revisitComment(plain, "plain");
              await plain.route(
                browse.href,
                (route) =>
                  route.fulfill({ status: 500, json: { errors: [{ message: "Unavailable" }] } }),
                { times: 1 },
              );
              await revisitComment(plain, "failed");
            } finally {
              await plain.close();
            }
            await revisitComment(article, "fragment");
            await freshViews("revisited", true);
            await article.bringToFront();
          }
          await viewInAdmin(
            article,
            [guest, author, reader],
            discussion,
            previous,
            selection,
            "hidden",
            openHidden === "thread" || restore
              ? {
                  revisit,
                  verifyAfterThread: () => freshViews("after-thread", !restore),
                  verifyShow: restore ? (req) => verifyModeration(req, "published") : undefined,
                }
              : undefined,
          );
          await article.bringToFront();
          if (revisit) break;
          if (restore) continue;
          await root.getByTestId("more-button").nth(index).locator("button").click();
          await action.waitFor();
        }
        const current = hidden && plain ? thread(plain) : root;
        const popup = current.getByTestId("comment-context-menu-inner");
        const button = popup.getByRole("button", { name: command });
        if (width === 390) await button.press("Enter");
        else await button.click();
        await popup.waitFor({ state: "hidden" });
        await expect
          .poll(() =>
            current
              .getByTestId("animated-comment")
              .nth(index)
              .getByText("Hidden for members", { exact: true })
              .isVisible(),
          )
          .toBe(!hidden);
        if (show && hidden) {
          // Navigation discards response bodies. Inspect both Show responses before reloading.
          const changes = requests.filter((r) => !r.isNavigationRequest()).slice(plain ? 3 : 2);
          expect(changes.map((r) => r.method())).toEqual(["PUT", "GET"]);
          await verifyModeration(changes[0], "published");
          await verifyModeration(changes[1], "published", true);
        } else
          expect(requests.map((r) => r.method())).toEqual(hidden ? ["PUT", "PUT", "GET"] : ["PUT"]);
      }
      if (show) {
        expect(initialReads).toHaveLength(0);
        const events = requests.filter(
          (r) =>
            !r.isNavigationRequest() ||
            r.frame() === linked.mainFrame() ||
            r.frame() === plain?.mainFrame(),
        );
        const detail = new URL(path, post.url).href;
        expect(events.map((r) => [r.method(), r.url()])).toEqual([
          ["PUT", detail],
          ...(plain
            ? [
                ["GET", post.url],
                ["GET", browse.href],
              ]
            : []),
          ["GET", post.url],
          ["GET", browse.href],
          ["PUT", detail],
          ["GET", detail],
          ["GET", post.url],
          ["GET", browse.href],
        ]);
        await verifyStaffPage(events.at(-1)!, "published");
      } else if (revisit) {
        expect(requests.filter((r) => r.method() !== "GET")).toHaveLength(1);
      } else if (restore) {
        // Ignore child-frame navigations made by the embedded Ghost client on reload.
        const after = requests
          .slice(1)
          .filter((r) => !r.isNavigationRequest() || r.frame() === linked.mainFrame());
        expect(after.map((r) => [r.method(), r.url()])).toEqual([
          ["GET", post.url],
          ["GET", browse.href],
        ]);
        await verifyStaffPage(after[1], "published");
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
        const article = linked;
        const root = thread(article);
        const rows = root.getByTestId("animated-comment");
        const mark = root.getByTestId("comment-content").locator("mark");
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

      async function revisitComment(page: Page, label: "plain" | "fragment" | "failed") {
        const fragment = label === "fragment";
        const full = label === "plain";
        const reads: Request[] = [];
        const observe = (r: Request) => {
          const path = new URL(r.url()).pathname;
          if (path.startsWith(admin) || (path.startsWith(membersComments) && r.method() !== "GET"))
            reads.push(r);
        };
        page.on("request", observe);
        try {
          await page.bringToFront();
          const doc = full ? await page.goto(post.url) : await page.reload();
          expect(doc?.status()).toBe(200);
          const source = await doc!.text();
          const privateBody = answer ? ["the route", "/maps/", "/updates/"] : [messages[index]];
          for (const value of [...privateBody, fixture.email, readerEmail])
            expect(source).not.toContain(value);
          await identity(page, false);
          const discussion = page.locator(".gh-comments");
          if (!fragment) await discussion.evaluate((el) => el.scrollIntoView({ block: "center" }));
          const view = thread(page);
          const items = view.getByTestId("animated-comment");
          const hiddenRow = items.nth(index);
          const absent = fragment && replyLink;
          const bodies = view.getByTestId("comment-content");
          const notice = view.getByText(unavailableMessage, { exact: true });
          await expect
            .poll(() => rowActions(items), {
              timeout: 7000,
              message: "Moderator controls on a hidden " + selection,
            })
            .toEqual(
              absent
                ? [actions, actions]
                : messages.map((_, i) => (i === index ? ["more-button"] : actions)),
            );
          if (fragment) await notice.waitFor({ timeout: 5000 });
          expect(page.url()).toBe(post.url + (fragment ? "#ghost-comments-" + selectedId : ""));
          expect(await view.getByTestId("count").innerText()).toBe("2 comments");
          expect(await view.getByTestId("signup-button").innerText()).toBe("Sign up now");
          expect(await view.getByTestId("main-form").count()).toBe(0);
          expect(await view.getByTestId("blank-avatar").count()).toBe(0);
          expect(await view.locator("mark").count()).toBe(0);
          const visible = await notice.isVisible();
          expect
            .soft(changed ? !visible : visible, "Hidden " + selection + " notice / " + label)
            .toBe(fragment);
          const texts = await bodies.allInnerTexts();
          const redacted = messages.filter((_, i) => i !== index);
          expect
            .soft(
              changed ? (full ? redacted : messages) : texts,
              "Hidden " + selection + " text / " + label,
            )
            .toEqual(full ? messages : redacted);
          if (absent) {
            await verifyInitialReads(page, true);
            await expect.poll(() => bodyOpacities(page)).toEqual([1, 1]);
            await checkLinks(page);
            expect(await view.getByTestId("more-button").count()).toBe(2);
            expect(await view.getByText("Hidden for members", { exact: true }).count()).toBe(0);
            expect(await view.locator('a[href="#ghost-comments-' + selectedId + '"]').count()).toBe(
              0,
            );
            expect(await view.getByText(messages[index], { exact: true }).count()).toBe(0);
            // Check the untouched landing before centering the thread for the second capture.
            // On the short phone article the browser reaches the top before it can center the loader.
            if (width === 390) await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
            else await checkLanding(page);
            const banner = await notice.boundingBox();
            expect(banner).not.toBeNull();
            expect(banner!.x).toBeGreaterThanOrEqual(0);
            expect(banner!.y).toBeGreaterThanOrEqual(0);
            expect(banner!.x + banner!.width).toBeLessThanOrEqual(width);
            expect(banner!.y + banner!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
            await capture(page, "owner-fragment");
            await discussion.evaluate((el) => el.scrollIntoView({ block: "center" }));
            await capture(page, "owner-fragment-rows");
            return await verifyRevisitReads();
          }
          const rendered = await hiddenRow.innerHTML();
          for (const value of [fixture.email, readerEmail, report.comment_reports[0].id])
            expect(rendered).not.toContain(value);
          if (!full) for (const value of privateBody) expect(rendered).not.toContain(value);
          if (question || full) await checkLinks(page);
          else expect(await bodies.getByRole("link").count()).toBe(0);
          if (question) await checkQuestionByline(hiddenRow);
          else {
            const name = answer ? readerName : authorName;
            expect(await hiddenRow.getByText(name, { exact: true }).isVisible()).toBe(true);
          }
          expect(await hiddenRow.getByText("Hidden for members", { exact: true }).isVisible()).toBe(
            true,
          );
          expect(
            await hiddenRow.locator('a[href="#ghost-comments-' + selectedId + '"]').isVisible(),
          ).toBe(true);
          expect(
            await items
              .nth(1)
              .getByTestId("animated-comment")
              .getByTestId("comment-content")
              .allInnerTexts(),
          ).toEqual(["Thank you."]);
          await expect
            .poll(() => bodyOpacities(page))
            .toEqual(full ? messages.map((_, i) => (i === index ? 0.3 : 1)) : [1, 1]);
          await discussion.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await capture(page, "owner-" + label);
          await view.getByTestId("more-button").nth(index).locator("button").click();
          const popup = view.getByTestId("comment-context-menu-inner");
          expect(await popup.innerText()).toBe(
            "View in admin\n" + (question ? "Pin comment\n" : "") + "Show comment",
          );
          expect(await popup.getByRole("link").getAttribute("href")).toBe(
            new URL("/ghost/#/comments/?id=is:" + selectedId, post.url).href,
          );
          expect(await popup.getByRole("button", { name: "Show comment" }).isEnabled()).toBe(true);
          await capture(page, "owner-" + label + "-menu");
          await verifyRevisitReads();
        } finally {
          page.off("request", observe);
        }
        async function verifyRevisitReads() {
          expect(reads.map((r) => [r.method(), r.url()])).toEqual([
            ["GET", new URL(admin + "users/me/?include=roles", post.url).href],
            ["GET", browse.href],
          ]);
          expect((await reads[0].response())?.status()).toBe(200);
          if (label === "failed") expect((await reads[1].response())?.status()).toBe(500);
          else await verifyStaffPage(reads[1], "hidden");
        }
      }

      async function verifyStaffPage(request: Request, status: "hidden" | "published") {
        expect(request.method()).toBe("GET");
        expect(request.url()).toBe(browse.href);
        expect(request.postData()).toBeNull();
        const result = await json((await request.response())!, 200, "Reload staff discussion");
        expect(result.comments).toMatchObject([
          {
            id,
            status: question ? status : "published",
            html: "<p>Which pier?</p>",
            count: { replies: 2, direct_replies: 1 },
            replies: [
              {
                id: child,
                parent_id: id,
                status: answer ? status : "published",
                html: initialRoutes.body,
                count: { direct_replies: 1, reports: 1 },
              },
              {
                id: response.id,
                parent_id: id,
                in_reply_to_id: child,
                in_reply_to_snippet: initialRoutes.text,
                status: selection === "response" ? status : "published",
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
            [
              base + "post/" + post.id + "/",
              ...(question ? [] : [base + id + "/replies/"]),
              base + selectedId + "/",
            ].join(", "),
          );
        }
        const replies = question
          ? [answerThread.selected.comments[0], answerThread.replies.comments[0]].map(
              (item, i) => ({
                id: item.id,
                parent_id: id,
                in_reply_to_id: item.in_reply_to_id,
                in_reply_to_snippet: i === 0 ? null : initialRoutes.text,
                status: "published",
                html: item.html,
                created_at: item.created_at,
                edited_at: null,
                pinned: false,
                member: item.member,
                liked: false,
                disliked: false,
                count: {
                  direct_replies: i === 0 ? 1 : 0,
                  likes: 0,
                  ...(detail ? { dislikes: 0, reports: i === 0 ? 1 : 0 } : {}),
                },
              }),
            )
          : [];
        if (question && detail) {
          const observed = changed
            ? []
            : result.comments[0].replies.map((r: { id: string }) => r.id);
          expect
            .soft(observed, "Show returned the answer and response at " + width)
            .toEqual([child, response.id]);
        }
        expect(result).toEqual({
          comments: [
            {
              id: selectedId,
              parent_id: question ? null : id,
              in_reply_to_id: selection === "response" ? child : null,
              in_reply_to_snippet: selection === "response" ? initialRoutes.text : null,
              status,
              html,
              created_at,
              edited_at: null,
              pinned: false,
              member,
              replies,
              liked: false,
              disliked: false,
              count: {
                replies: question ? 2 : 0,
                direct_replies: selection === "response" ? 0 : 1,
                likes: 0,
                ...(detail ? { dislikes: 0, reports: answer ? 1 : 0 } : {}),
              },
            },
          ],
        });
      }
    } finally {
      await plain?.close();
      await linked.close();
    }
    await verifyAccess(ownerThread);
    expect(panelReads.requests).toHaveLength(2);
    panelReads.stop();
    await verifyUnchanged();
    previous.unshift(...discussion.listing);
  });
}
