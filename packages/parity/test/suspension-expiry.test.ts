import { setTimeout as delay } from "node:timers/promises";
import type { Page } from "playwright";
import { expect, test } from "vitest";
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
const controls = ["like-button", "dislike-button", "reply-button"];
const signedIn = [...controls, "more-button"];
const unrestricted = {
  can_comment: true,
  commenting: { disabled: false, disabled_reason: null, disabled_until: null },
};

test("Resume commenting after a temporary suspension without a staff enable", async () => {
  await withReplyReaders(2971, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    await guest.setViewportSize(author.viewportSize()!);
    await loadLocalComments(guest, bundle);
    await identity(staff, false);
    const { child, postId, width, before, visit, readerId, path, publicPath, rows, row } =
      await reportedAnswer(staff, author, reader, authorId, guest);
    const [question] = before;
    const [answer, response] = question.replies;
    const answerRow = row.filter({ hasText: initialRoutes.text });
    const memberURL = admin + "members/" + readerId + "/";
    const reason = "Temporary hold on answer " + child;
    const readReport = async () =>
      json(
        await staff.request.get(adminComments + child + "/reports/"),
        200,
        "Read the original report",
      );
    const original = await readReport();
    expect(original.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);

    async function capture(page: Page, scene: string) {
      if (!changed)
        await page.screenshot({
          animations: "disabled",
          path: "test-results/suspension-expiry/" + [target, scene, width].join("-") + ".png",
        });
    }

    // The same subscribers visit a fresh article at each width. Overwrite the first
    // expired restriction with a different reason and deadline on the second article.
    const deadline = Date.now() + 15_000;
    const expires = new Date(deadline).toISOString();
    const stored = { disabled: true, disabled_reason: reason, disabled_until: expires };
    const disabled = await staff.request.post(memberURL + "commenting/disable/", {
      data: { reason, expires_at: expires, hide_comments: false },
    });
    const result = await json(disabled, 200, "Suspend only the answering subscriber");
    expect(result.members).toMatchObject([
      { id: readerId, can_comment: false, commenting: stored },
    ]);

    function checkPublicFields(data: unknown) {
      const raw = JSON.stringify(data);
      for (const field of [
        reason,
        expires,
        original.comment_reports[0].id,
        fixture.email,
        readerEmail,
        '"reports"',
        '"can_comment"',
        '"commenting"',
      ])
        expect(raw).not.toContain(field);
    }

    async function compare(expired: boolean) {
      const stage = expired ? "expired" : "active";
      const permission = { can_comment: expired, commenting: stored };
      const account = await json(await staff.request.get(memberURL), 200, "Admin member detail");
      const [member] = account.members;
      expect(member).toMatchObject({ id: readerId, name: readerName, can_comment: expired });
      expect
        .soft(
          changed ? { ...member.commenting, disabled_until: null } : member.commenting,
          "Saved expiry / " + stage + " at " + width,
        )
        .toEqual(stored);

      await staff.bringToFront();
      const [list] = await Promise.all([
        staff.waitForResponse((res) => new URL(res.url()).pathname === adminComments),
        staff.reload({ waitUntil: "domcontentloaded" }),
      ]);
      const { comments } = await json(list, 200, "Reload Admin Comments");
      for (const [message, owner, reports, direct] of [
        [question, { id: authorId, ...unrestricted }, 0, 1],
        [answer, { id: readerId, ...permission }, 1, 1],
        [response, { id: authorId, ...unrestricted }, 0, 0],
      ] as const) {
        expect(comments.find((item: { id: string }) => item.id === message.id)).toMatchObject({
          created_at: message.created_at,
          html: message.html,
          status: "published",
          parent_id: message.parent_id,
          in_reply_to_id: message.in_reply_to_id,
          member: owner,
          post: { id: postId },
          count: { reports, direct_replies: direct },
        });
      }
      await answerRow.waitFor();
      expect(await rows.count()).toBe(3);
      const indicator = "commenting-disabled-indicator";
      expect(await rows.getByTestId(indicator).count()).toBe(Number(!expired));
      expect(await answerRow.getByTestId(indicator).isVisible()).toBe(!expired);
      expect(await answerRow.getByRole("button", { name: "1", exact: true }).isVisible()).toBe(
        true,
      );
      expect(await answerRow.getByTestId("replies-metric").innerText()).toBe("1");
      await capture(staff, "owner-" + stage);
      await answerRow.getByRole("button", { name: "Comment actions" }).click();
      const items = staff.getByRole("menuitem");
      await items.last().waitFor();
      const menu = await items.allInnerTexts();
      expect
        .soft(changed ? menu.slice(0, 2) : menu, "Answer menu / " + stage + " at " + width)
        .toEqual([
          "View on post",
          "View member",
          expired ? "Disable commenting" : "Enable commenting",
        ]);
      await capture(staff, "menu-" + stage);
      await staff.keyboard.press("Escape");
      await items.last().waitFor({ state: "hidden" });
      expect(await readReport()).toEqual(original);
      const queue = await reportQueue(staff);
      expect(queue.find((item: { id: string }) => item.id === child)).toMatchObject({
        status: "published",
        html: answer.html,
        member: { id: readerId, ...permission },
        count: { reports: 1 },
      });

      for (const [page, name, label] of [
        [guest, "guest", "guest"],
        [author, authorName, "questioner"],
        [reader, readerName, "reader"],
      ] as const) {
        const suspended = page === reader && !expired;
        await page.bringToFront();
        const scene = label + "-" + stage;
        if (page === guest) {
          await identity(guest, false);
          await page.goto(path);
        } else {
          const current = await json(
            await page.request.get("/members/api/member/"),
            200,
            "Fresh member",
          );
          expect(current).toMatchObject({
            status: "free",
            name,
            commenting: page === reader ? stored : unrestricted.commenting,
          });
          expect
            .soft(
              changed && page === reader ? !current.can_comment : current.can_comment,
              "Member permission / " + scene + " at " + width,
            )
            .toBe(!suspended);
          await visit(page, suspended);
        }
        const root = thread(page);
        const buttons = page === guest ? controls : signedIn;
        await expect
          .poll(() => rowActions(root.getByTestId("animated-comment")))
          .toEqual(
            suspended ? [["more-button"], [], ["more-button"]] : [buttons, buttons, buttons],
          );
        expect(await root.getByTestId("count").innerText()).toBe("3 comments");
        expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual([
          "Which pier?",
          initialRoutes.text,
          "Thank you.",
        ]);
        if (page === guest) {
          // Ghost sizes its iframe after loading the thread. Center the populated
          // discussion so the guest captures include the count and the last reply.
          await expect
            .poll(
              async () => {
                await page
                  .locator(".gh-comments")
                  .evaluate((node) => node.scrollIntoView({ block: "center" }));
                const count = await root.getByTestId("count").boundingBox();
                const last = await root.getByTestId("comment-content").last().boundingBox();
                return (
                  !!count &&
                  count.y >= 0 &&
                  !!last &&
                  last.y + last.height <= page.viewportSize()!.height
                );
              },
              { message: "Guest sees the entire thread at " + width },
            )
            .toBe(true);
        } else if (suspended) {
          const notice = root.getByTestId("commenting-disabled-box");
          expect(await notice.getByRole("heading").innerText()).toBe("Commenting disabled");
          expect(
            await notice.getByRole("link", { name: "Contact support" }).getAttribute("href"),
          ).toBe("mailto:noreply@" + new URL(page.url()).hostname);
        }
        await capture(page, scene);
        const publicData = await json(await page.request.get(publicPath), 200, "Read the thread");
        expect(publicData.comments).toEqual(before);
        checkPublicFields(publicData);
      }
    }

    const html = "<p>Is there a later departure?</p>";
    const post = () =>
      reader.request.post(membersComments, { data: { comments: [{ post_id: postId, html }] } });
    await compare(false);
    const refused = await json(await post(), 403, "Attempt to post during suspension");
    expect(refused.errors).toMatchObject([
      {
        type: "NoPermissionError",
        message: "Your commenting ability has been disabled.",
        context: reason,
      },
    ]);
    expect(Date.now(), "Finish the active comparison before expiry").toBeLessThan(deadline);

    // Wait past the actual expiry on both servers. Never adjust the browser or server clock.
    await delay(deadline - Date.now() + 1000);
    expect(Date.now()).toBeGreaterThan(deadline);
    await compare(true);
    const added = await json(await post(), 201, "Repeat the same post after expiry");
    checkPublicFields(added);
    const [saved] = added.comments;
    const top = {
      id: expect.any(String),
      parent_id: null,
      in_reply_to_id: null,
      html,
      status: "published",
      member: { id: readerId, name: readerName },
    };
    expect(added.comments).toMatchObject([top]);
    for (const page of [guest, author, reader]) {
      const data = await json(await page.request.get(publicPath), 200, "Read both threads");
      checkPublicFields(data);
      const { comments } = data;
      expect(comments).toHaveLength(2);
      expect(comments.find((item: { id: string }) => item.id === question.id)).toEqual(question);
      const fresh = comments.find((item: { id: string }) => item.id === saved.id);
      expect
        .soft(
          changed && page === guest ? { ...fresh, parent_id: question.id } : fresh,
          "New top-level comment at " + width,
        )
        .toMatchObject({ ...top, id: saved.id });
    }
    expect(await readReport()).toEqual(original);
    const final = await json(await staff.request.get(memberURL), 200, "Restriction after posting");
    expect(final.members).toMatchObject([{ id: readerId, can_comment: true, commenting: stored }]);
  });
});
