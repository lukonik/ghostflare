import type { Request } from "playwright";
import { expect, test } from "vitest";
import { type Listing, viewInAdmin } from "../admin-selection";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import { loadLocalComments, membersComments, thread } from "../comment-fixture";
import { initialRoutes } from "../discussion-fixture";
import { admin, identity } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const bundle = process.env.PARITY_COMMENTS_BUNDLE;

test("View in admin opens the individual Source reply and returns to it after Show all comments", async () => {
  // The phone visit reuses the publication, including the earlier desktop discussion.
  const previous: Listing = [];
  await withReplyReaders(2927, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const discussion = await adminThreads(staff, author, reader, authorId, guest);
    const {
      child,
      response,
      width,
      row,
      panel,
      answerThread,
      listing,
      verifyAccess,
      verifyPanel,
      verifyReads,
      verifyUnchanged,
    } = discussion;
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
    for (const name of ["answer", "response"] as const) {
      const answer = name === "answer";
      const key: string = answer ? child : response.id;
      const body = answer ? initialRoutes.text : "Thank you.";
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
        await viewInAdmin(
          article,
          [guest, author, reader],
          discussion,
          previous,
          name,
          "published",
        );
      } finally {
        await article.close();
      }
      await staff.bringToFront();
      await verifyPanel("answer");
      expect(writes).toEqual([]);
      expect(panelReads).toHaveLength(2);
    }
    previous.unshift(...listing);
    context.off("request", observe);
    stop();
    await verifyAccess(answerThread);
    await verifyUnchanged();
  });
});
