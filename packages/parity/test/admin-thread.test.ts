import type { Locator, Request } from "playwright";
import { expect, test } from "vitest";
import { adminComments, authorName, json, readerEmail, readerName } from "../comment-fixture";
import { initialRoutes, reportedAnswer, reportQueue } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

test("The owner opens the direct reply thread of a reported answer", async () => {
  await withReplyReaders(2917, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const { id, child, postId, width, before, visit, queue, readerId, publicPath, rows, row } =
      await reportedAnswer(staff, author, reader, authorId, guest);
    const [question] = before;
    const [answer, response] = question.replies;
    const title = "Sunday crossing " + width;
    const listURL = new URL("/ghost/#/comments", staff.url()).href;
    const href = (key: string) => "#/comments?thread=is%3A" + key;
    const metrics =
      "member,post,count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to";
    const selectedPath =
      adminComments +
      child +
      "/?" +
      new URLSearchParams({
        include: metrics.replace("count.direct_replies", "count.replies,count.direct_replies"),
      });
    const repliesPath =
      adminComments +
      "?" +
      new URLSearchParams({
        limit: "100",
        order: "created_at asc",
        include: metrics,
        filter: "(parent_id:" + child + "+in_reply_to_id:null),in_reply_to_id:" + child,
      });
    const paths = [selectedPath, repliesPath];
    const read = async (path: string) =>
      json(await staff.request.get(path), 200, "Staff thread read");
    const reports = () => read(adminComments + child + "/reports/");
    const prior = await reports();
    expect(prior.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
    const post = {
      id: postId,
      uuid: queue.find((entry: { id: string }) => entry.id === child).post.uuid,
      title,
      url: new URL("/sunday-crossing-" + width + "/", staff.url()).href,
      excerpt: fixture.body,
      feature_image: null,
    };
    const member = (memberId: string, uuid: string, name: string, email: string) => ({
      id: memberId,
      uuid,
      name,
      email,
      expertise: null,
      avatar_image: null,
      can_comment: true,
      commenting: { disabled: false, disabled_reason: null, disabled_until: null },
    });
    const published = { status: "published", edited_at: null, pinned: false };
    const parent = {
      ...published,
      id,
      parent_id: null,
      in_reply_to_id: null,
      in_reply_to_snippet: null,
      html: question.html,
      created_at: question.created_at,
      member: null,
    };
    const shared = { ...published, parent_id: id, parent, post };
    const counts = { replies: 0, likes: 0, dislikes: 0 };
    // Ghost filters count.reports out of an explicit single-read include, even on a reported answer.
    const selected = {
      comments: [
        {
          ...shared,
          id: child,
          in_reply_to_id: null,
          in_reply_to_snippet: "Which pier?",
          html: initialRoutes.body,
          created_at: answer.created_at,
          member: member(readerId, answer.member.uuid, readerName, readerEmail),
          count: { ...counts, direct_replies: 1 },
        },
      ],
    };
    const replies = {
      comments: [
        {
          ...shared,
          id: response.id,
          in_reply_to_id: child,
          in_reply_to_snippet: initialRoutes.text,
          html: "<p>Thank you.</p>",
          created_at: response.created_at,
          member: member(authorId, question.member.uuid, authorName, fixture.email),
          count: { ...counts, direct_replies: 0, reports: 0 },
        },
      ],
      meta: { pagination: { page: 1, limit: 100, pages: 1, total: 1, next: null, prev: null } },
    };
    // With no allowed relations left, Ghost restores its default Admin includes.
    const detail = adminComments + child + "/";
    const defaults = await read(detail);
    expect(defaults.comments[0].count.reports).toBe(1);
    for (const include of ["count.reports", "replies.count.reports"]) {
      expect(await read(detail + "?include=" + include)).toEqual(defaults);
    }
    expect(await read(selectedPath)).toEqual(selected);
    expect(await read(repliesPath)).toEqual(replies);
    for (const page of [guest, author, reader]) {
      for (const path of paths) {
        const denial = await json(await page.request.get(path), 403, "Staff access required");
        expect(denial.errors).toMatchObject([
          { type: "NoPermissionError", message: "Authorization failed" },
        ]);
      }
    }

    const requests: Request[] = [];
    function observe(request: Request) {
      const { pathname } = new URL(request.url());
      if (
        pathname.startsWith(adminComments) ||
        (pathname.startsWith(admin + "members/") && request.method() !== "GET")
      )
        requests.push(request);
    }
    staff.on("request", observe);
    const zero = rows.filter({ hasText: "Thank you." }).getByTestId("replies-metric");
    const link = row.getByTestId("replies-metric");
    const flag = row.getByRole("button", { name: "1", exact: true });
    const panel = staff.getByRole("dialog", { name: "Thread", exact: true });
    const close = panel.getByRole("button", { name: "Close", exact: true });
    const focus = (el: Locator) =>
      expect.poll(() => el.evaluate((node) => node === document.activeElement)).toBe(true);
    const hint = (name: string) =>
      staff.getByRole("tooltip", { name, exact: true }).waitFor({ timeout: 4000 });
    const capture = async (scene: string) => {
      if (!changed)
        await staff.screenshot({
          animations: "disabled",
          path: "test-results/admin-thread/" + [target, scene, width].join("-") + ".png",
        });
    };
    async function checkThread() {
      await focus(close);
      await panel.getByText("Thank you.", { exact: true }).waitFor();
      await expect
        .poll(() => panel.boundingBox())
        .toEqual(
          width === 390
            ? { x: 97.5, y: 0, width: 292.5, height: 844 }
            : { x: 860, y: 0, width: 420, height: 800 },
        );
      expect(staff.url()).toBe(new URL(href(child), listURL).href);
      expect(await panel.getByRole("heading").allInnerTexts()).toEqual(["Thread", title]);
      expect(await panel.getByText(fixture.body, { exact: true }).isVisible()).toBe(true);
      expect(await panel.getByText("Just now", { exact: true }).count()).toBe(2);
      const root = panel.getByTestId("comment-thread-row-" + child);
      const last = panel.getByTestId("comment-thread-row-" + response.id);
      expect(await panel.locator('[data-testid^="comment-thread-row-"]').count()).toBe(2);
      expect(await root.getByText(readerName, { exact: true }).isVisible()).toBe(true);
      expect(await root.getByText(initialRoutes.text, { exact: true }).isVisible()).toBe(true);
      const context = panel.getByTestId("replied-to-link");
      expect(await context.innerText()).toBe("Which pier?");
      expect(await context.getAttribute("href")).toBe(href(id));
      const links = root.getByRole("link", { name: "the route", exact: true });
      expect(
        await links.evaluateAll((nodes) =>
          nodes.map((node) => [
            node.getAttribute("href"),
            node.getAttribute("target"),
            node.getAttribute("rel"),
          ]),
        ),
      ).toEqual(
        ["/maps/", "/updates/"].map((path) => [path, "_blank", "ugc noopener noreferrer nofollow"]),
      );
      expect(
        await links.first().evaluate((node) => getComputedStyle(node).textDecorationLine),
      ).toBe("underline");
      expect(await last.getByTestId("replied-to-link").count()).toBe(0);
      const responder = last.getByText(authorName, { exact: true });
      expect(await responder.isVisible()).toBe(true);
      expect(
        await responder.evaluate((node) => node.scrollWidth <= node.clientWidth),
        "Full responder name",
      ).toBe(true);
      expect(await last.getByText("Thank you.", { exact: true }).isVisible()).toBe(true);
      expect(await panel.getByTestId("replies-metric").allInnerTexts()).toEqual(["1", "0"]);
      expect(await panel.getByText("0", { exact: true }).count()).toBe(7);
      expect(await panel.innerText()).not.toContain("@example");
    }
    async function closed() {
      await panel.waitFor({ state: "hidden" });
      await focus(staff.locator("body"));
      expect(staff.url()).toBe(listURL);
      expect(await flag.innerText()).toBe("1");
      expect(await link.innerText()).toBe("1");
    }
    expect(await zero.innerText()).toBe("0");
    expect(await zero.evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
    await zero.hover();
    await hint("Replies");
    await capture("zero");
    await zero.click();
    await closed();
    expect(await link.getAttribute("href")).toBe(href(child));
    await link.hover();
    await hint("View replies");
    await capture("hover");
    expect(requests).toHaveLength(0);
    await link.click();
    await checkThread();
    await capture("open");
    expect(requests).toHaveLength(2);
    for (const [index, path] of paths.entries()) {
      const req = requests.find((r) => r.url() === new URL(path, listURL).href);
      expect(req?.method()).toBe("GET");
      const result = await json((await req!.response())!, 200, "Open the thread in Admin");
      expect(result).toEqual(index === 0 ? selected : replies);
      if (index === 1)
        expect
          .soft(changed ? id : result.comments[0].in_reply_to_id, "Direct reply target at " + width)
          .toBe(child);
    }
    await close.click();
    await closed();
    await staff.mouse.move(1, 1);
    await flag.focus();
    await staff.keyboard.press("Shift+Tab");
    await focus(link);
    await hint("View replies");
    expect(await link.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe("none");
    await capture("keyboard");
    await staff.keyboard.press("Enter");
    await checkThread();
    await capture("reopen");
    await staff.keyboard.press("Escape");
    await closed();
    await capture("closed");
    await link.click();
    await checkThread();
    await staff.mouse.click(6, 6);
    await closed();
    expect(requests).toHaveLength(2);
    // Closing replaces the thread URL. Back must not reopen the dismissed panel.
    await staff.goBack();
    await closed();
    expect(requests).toHaveLength(2);
    expect(await reports()).toEqual(prior);
    expect(await reportQueue(staff)).toEqual(queue);
    for (const page of [guest, author, reader]) {
      const discussion = await page.request.get(publicPath);
      const body = await json(discussion, 200, "Revisit the discussion");
      for (const value of [prior.comment_reports[0].id, fixture.email, readerEmail, '"reports"'])
        expect(await discussion.text()).not.toContain(value);
      if (page === guest) expect(body.comments).toEqual(before);
      else await visit(page, false);
    }
    staff.off("request", observe);
  });
});
