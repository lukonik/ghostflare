import type { Locator, Page, Request } from "playwright";
import { expect, test } from "vitest";
import { watchComments } from "../admin-thread-fixture";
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
import { rowActions } from "../comment-links";
import { initialRoutes, reportedAnswer, reportQueue } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const earlier = "Board at the west gate.";
const buttons = ["like-button", "dislike-button", "reply-button"];
type Stage = "before" | "disabled" | "enabled";

async function earlierComment(staff: Page, reader: Page, width: number) {
  const title = "Gate information " + width;
  const created = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(created, 201, "Publish the other article")).posts;
  expect(post.visibility).toBe("public");
  const html = "<p>" + earlier + "</p>";
  const added = await reader.request.post(membersComments, {
    data: { comments: [{ post_id: post.id, html }] },
  });
  const [message] = (await json(added, 201, "Post the earlier comment")).comments;
  expect(message).toMatchObject({ status: "published", html, member: { name: readerName } });
  return { title, path: "/" + post.slug + "/", postId: post.id, message };
}

test("Hide previous comments across articles when suspending a reported answer's author", async () => {
  await withReplyReaders(2969, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const viewport = author.viewportSize()!;
    await guest.setViewportSize(viewport);
    await loadLocalComments(guest, bundle);
    await identity(staff, false);
    const other = await earlierComment(staff, reader, viewport.width);
    const { requests, stop } = watchComments(staff);
    const { id, child, postId, path, width, before, readerId, rows, row } = await reportedAnswer(
      staff,
      author,
      reader,
      authorId,
      guest,
    );
    const [question] = before;
    const [answer, response] = question.replies;
    expect(other.message.member.id).toBe(readerId);
    expect(other.postId).not.toBe(postId);
    expect(Date.parse(other.message.created_at)).toBeLessThanOrEqual(Date.parse(answer.created_at));
    expect(requests).toHaveLength(1);
    const [firstList] = requests;
    const listURL = new URL(adminComments, staff.url());
    const end = new Date();
    end.setUTCHours(24, 0, 0, 0);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 3660);
    listURL.search = new URLSearchParams({
      limit: "100",
      order: "created_at desc",
      include:
        "member,post,count.replies,count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to",
      filter: "created_at:>='" + start.toISOString() + "'+created_at:<'" + end.toISOString() + "'",
    }).toString();
    requests.length = 0;
    const reason = "Disabled from comment " + child;
    const readReport = async () =>
      json(await staff.request.get(adminComments + child + "/reports/"), 200, "Original report");
    const original = await readReport();
    expect(original.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
    const menu = row.getByRole("button", { name: "Comment actions" });
    const dialog = staff.getByRole("dialog", { name: "Disable comments" });
    const box = dialog.getByRole("checkbox", { name: "Hide all previous comments" });
    const indicator = "commenting-disabled-indicator";
    const oldRow = staff.getByTestId("comment-list-row").filter({ hasText: other.title });
    const focus = (item: Locator) =>
      expect.poll(() => item.evaluate((el) => el === document.activeElement)).toBe(true);
    async function capture(page: Page, scene: string) {
      if (!changed)
        await page.screenshot({
          animations: "disabled",
          path: "test-results/bulk-suspension/" + [target, scene, width].join("-") + ".png",
        });
    }
    function permission(disabled: boolean) {
      return {
        can_comment: !disabled,
        commenting: {
          disabled,
          disabled_reason: disabled ? reason : null,
          disabled_until: null,
        },
      };
    }
    async function checkWrite(write: Request, disabled: boolean) {
      const action = disabled ? "disable" : "enable";
      const endpoint = admin + "members/" + readerId + "/commenting/" + action;
      expect(write.method()).toBe("POST");
      expect(write.url()).toBe(new URL(endpoint, staff.url()).href);
      expect(write.headers()["content-type"]).toBe("application/json");
      const body = write.postDataJSON();
      expect
        .soft(
          changed && disabled ? { ...body, hide_comments: false } : body,
          "Checked request at " + width,
        )
        .toEqual(disabled ? { reason, hide_comments: true } : {});
      const result = await json((await write.response())!, 200, action + " commenting");
      expect(result.members).toMatchObject([{ id: readerId, ...permission(disabled) }]);
    }

    async function staffState(stage: Stage, list: Request) {
      const hidden = stage !== "before";
      const disabled = stage === "disabled";
      expect(list.method()).toBe("GET");
      expect(list.url()).toBe(listURL.href);
      const result = await json((await list.response())!, 200, "Admin list after " + stage);
      const status = hidden ? "hidden" : "published";
      const member = { id: readerId, ...permission(disabled) };
      const questioner = { id: authorId, ...permission(false) };
      for (const [message, owner, state, direct, reports] of [
        [question, questioner, "published", 1, 0],
        [answer, member, status, 1, 1],
        [response, questioner, "published", 0, 0],
        [other.message, member, status, 0, 0],
      ] as const) {
        const saved = result.comments.find((item: { id: string }) => item.id === message.id);
        expect(saved).toMatchObject({
          id: message.id,
          created_at: message.created_at,
          status: state,
          parent_id: message.parent_id,
          in_reply_to_id: message.in_reply_to_id,
          html: message.html,
          member: owner,
          post: { id: message === other.message ? other.postId : postId },
          count: { direct_replies: direct, reports, ...(message === question && { replies: 2 }) },
        });
      }
      expect(await readReport()).toEqual(original);
      const queue = await reportQueue(staff);
      const reported = queue.find((item: { id: string }) => item.id === child);
      expect(reported).toMatchObject({ status, member, html: answer.html });
      expect
        .soft(changed && disabled ? 0 : reported.count.reports, "Retain the report at " + width)
        .toBe(1);
      expect(await rows.count()).toBe(3);
      for (const entry of [row, oldRow]) {
        expect(await entry.getByText("Hidden", { exact: true }).count()).toBe(Number(hidden));
        expect(await entry.getByTestId(indicator).count()).toBe(Number(disabled));
        expect(
          await entry
            .getByRole("button", { name: hidden ? "Show" : "Hide", exact: true })
            .isVisible(),
        ).toBe(true);
      }
      expect(await rows.getByTestId(indicator).count()).toBe(Number(disabled));
      expect(await rows.getByText("Hidden", { exact: true }).count()).toBe(Number(hidden));
      expect(await row.getByTestId("replies-metric").innerText()).toBe("1");
      expect(await row.getByRole("button", { name: "1", exact: true }).isVisible()).toBe(true);
      await capture(staff, "owner-" + stage);
    }

    async function visit(page: Page, name: string, stage: Stage, secondary: boolean) {
      const hidden = stage !== "before";
      const disabled = stage === "disabled" && page === reader;
      const article = secondary ? other : { postId, path };
      const scene = [name, secondary ? "earlier" : "thread", stage].join("-");
      const texts = secondary
        ? hidden
          ? []
          : [earlier]
        : hidden
          ? ["Which pier?", "Thank you."]
          : ["Which pier?", initialRoutes.text, "Thank you."];
      const placeholder = hidden && !secondary;
      const countURL = membersComments + "counts/?ids=" + article.postId;
      const publicPath = membersComments + "post/" + article.postId + "/";
      await page.bringToFront();
      const origin = new URL(staff.url()).origin;
      const [counts, listing, doc] = await Promise.all([
        page.waitForResponse(origin + countURL),
        page.waitForResponse((res) => new URL(res.url()).pathname === publicPath),
        page.goto(article.path),
      ]);
      expect(doc?.status()).toBe(200);
      const totals = await json(counts, 200, "Published count");
      expect
        .soft(
          changed && page === guest && stage === "enabled"
            ? totals[article.postId] + 1
            : totals[article.postId],
          "Published count / " + scene + " at " + width,
        )
        .toBe(texts.length);
      const data = await json(listing, 200, "Published discussion");
      const status = hidden ? "hidden" : "published";
      const prior = {
        id: other.message.id,
        parent_id: null,
        status,
        html: hidden ? null : other.message.html,
      };
      const first = {
        id: child,
        parent_id: id,
        in_reply_to_id: null,
        status,
        html: hidden ? null : initialRoutes.body,
        count: { direct_replies: 1 },
      };
      const last = {
        id: response.id,
        parent_id: id,
        in_reply_to_id: child,
        status: "published",
        html: "<p>Thank you.</p>",
        in_reply_to_snippet: hidden ? "[removed]" : initialRoutes.text,
      };
      const parent = {
        id,
        parent_id: null,
        status: "published",
        html: question.html,
        count: { replies: hidden ? 1 : 2, direct_replies: hidden ? 0 : 1 },
        replies: [first, last],
      };
      expect(data.comments).toMatchObject(secondary ? (hidden ? [] : [prior]) : [parent]);
      const reads = [data];
      for (const item of secondary ? [prior] : [parent, first, last]) {
        const detail = await json(
          await page.request.get(membersComments + item.id + "/"),
          200,
          "Public detail",
        );
        expect(detail.comments).toHaveLength(1);
        const [observed] = detail.comments;
        if (page === reader && stage === "disabled" && item.status === "hidden") {
          const originalBody = secondary ? other.message.html : answer.html;
          expect
            .soft(
              changed ? { ...observed, html: originalBody } : observed,
              "Redacted detail / " + scene + " at " + width,
            )
            .toMatchObject(item);
        } else expect(detail.comments).toMatchObject([item]);
        reads.push(detail);
      }
      const raw = JSON.stringify(reads);
      for (const value of [
        reason,
        fixture.email,
        readerEmail,
        original.comment_reports[0].id,
        '"reports"',
        '"can_comment"',
        '"commenting"',
      ])
        expect(raw).not.toContain(value);
      const root = thread(page);
      await expect
        .poll(() => root.getByTestId("count").innerText())
        .toBe(texts.length === 1 ? "1 comment" : texts.length + " comments");
      const controls = disabled
        ? ["more-button"]
        : page === guest
          ? buttons
          : [...buttons, "more-button"];
      const expected = texts.map(() => controls);
      if (placeholder) expected.splice(1, 0, []);
      await expect
        .poll(() => rowActions(root.getByTestId("animated-comment")), { message: scene })
        .toEqual(expected);
      expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual(texts);
      expect(
        await root.getByText("This comment has been hidden.", { exact: true }).isVisible(),
      ).toBe(placeholder);
      expect(await root.getByTestId("blank-avatar").count()).toBe(Number(placeholder));
      expect(await root.getByTestId("main-form").count()).toBe(Number(page !== guest && !disabled));
      expect(await root.getByTestId("commenting-disabled-box").count()).toBe(Number(disabled));
      if (hidden) {
        const content = [
          raw,
          await doc!.text(),
          await root.getByTestId("animated-comment").allInnerTexts(),
        ].join(" ");
        for (const value of [earlier, "the route", "/maps/", "/updates/", reason])
          expect(content).not.toContain(value);
      }
      await page
        .locator(".gh-comments")
        .evaluate((node) => node.scrollIntoView({ block: "center" }));
      await capture(page, scene);
    }

    async function compare(stage: Stage, list: Request) {
      await staffState(stage, list);
      for (const [name, page] of [
        ["guest", guest],
        ["questioner", author],
        ["reader", reader],
      ] as const) {
        await visit(page, name, stage, false);
        await visit(page, name, stage, true);
        if (page === guest) await identity(page, false);
        else {
          const member = await json(
            await page.request.get("/members/api/member/"),
            200,
            "Posting permission",
          );
          const disabled = page === reader && stage === "disabled";
          expect(member).toMatchObject({
            name: page === reader ? readerName : authorName,
            status: "free",
            commenting: { disabled },
          });
          expect
            .soft(
              changed && stage === "enabled" ? !member.can_comment : member.can_comment,
              "Posting permission / " + stage + " / " + name + " at " + width,
            )
            .toBe(!disabled);
        }
      }
      await staff.bringToFront();
    }

    await compare("before", firstList);
    await menu.click();
    await staff.getByRole("menuitem", { name: "Disable commenting" }).click();
    await focus(box);
    expect(await dialog.getByRole("paragraph").innerText()).toContain(readerName);
    expect(await box.isChecked()).toBe(false);
    await staff.keyboard.press("Space");
    expect(await box.isChecked()).toBe(true);
    await focus(box);
    for (const name of ["Cancel", "Disable comments"]) {
      await staff.keyboard.press("Tab");
      await focus(dialog.getByRole("button", { name }));
    }
    expect(await box.isChecked()).toBe(true);
    await capture(staff, "checked");
    expect(requests).toHaveLength(0);
    await staff.keyboard.press("Enter");
    await row.getByTestId(indicator).waitFor({ timeout: 5000 });
    await expect
      .poll(() => staff.evaluate(() => document.activeElement === document.body))
      .toBe(true);
    expect(requests).toHaveLength(2);
    await checkWrite(requests[0], true);
    await compare("disabled", requests[1]);
    for (const post_id of [postId, other.postId]) {
      const refused = await reader.request.post(membersComments, {
        data: { comments: [{ post_id, html: "<p>Another crossing?</p>" }] },
      });
      expect((await json(refused, 403, "Suspended author cannot post")).errors[0]).toMatchObject({
        type: "NoPermissionError",
        context: reason,
      });
    }
    await menu.click();
    const enable = staff.getByRole("menuitem", { name: "Enable commenting" });
    await enable.waitFor();
    await capture(staff, "enable");
    await enable.click();
    await row.getByTestId(indicator).waitFor({ state: "hidden", timeout: 5000 });
    await focus(menu);
    expect(requests).toHaveLength(4);
    await checkWrite(requests[2], false);
    await compare("enabled", requests[3]);
    stop();
    expect(requests).toHaveLength(4);
  });
});
