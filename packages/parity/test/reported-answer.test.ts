import type { Locator, Page, Request } from "playwright";
import { expect, test } from "vitest";
import { authorName, json, membersComments, readerName, thread } from "../comment-fixture";
import { checkReport, initialRoutes, reportQueue, seedDiscussion } from "../discussion-fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const packaged = !worker && !process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : packaged ? "packaged" : "ghost";
const question = "<p>Which pier?</p>";
const focused = (item: Locator) => item.evaluate((el) => el === document.activeElement);

test("Moderate the author of a reported direct answer without hiding comments", async () => {
  await withReplyReaders(2913, async (staff, author, reader, authorId, openViewer) => {
    const viewport = author.viewportSize()!;
    const { width } = viewport;
    await staff.setViewportSize(viewport);
    const { path, postId, id, child } = await seedDiscussion(
      staff,
      author,
      reader,
      width,
      question,
      initialRoutes.body,
    );
    const nested = { parent_id: id, in_reply_to_id: child, html: "<p>Thank you.</p>" };
    const last = (
      await json(
        await author.request.post(membersComments, {
          data: { comments: [{ post_id: postId, ...nested }] },
        }),
        201,
        "Reply to the answer",
      )
    ).comments[0].id;
    const guest = await openViewer();
    const publicPath = membersComments + "post/" + postId + "/";
    const before = (await json(await guest.request.get(publicPath), 200, "Read the thread"))
      .comments;
    const readerId = before[0].replies[0].member.id;
    const reason = "Disabled from comment " + child;
    async function capture(scene: string, page: Page = staff) {
      if (!changed)
        await page.screenshot({
          animations: "disabled",
          path: "test-results/reported-answer/" + [target, scene, width].join("-") + ".png",
        });
    }
    async function visit(page: Page, suspended: boolean) {
      await page.goto(path);
      const root = thread(page);
      await expect
        .poll(() => root.getByTestId("comment-content").allInnerTexts())
        .toEqual(["Which pier?", initialRoutes.text, "Thank you."]);
      expect(await root.getByTestId("commenting-disabled-box").count()).toBe(Number(suspended));
      expect(await root.getByTestId("main-form").count()).toBe(suspended ? 0 : 1);
      for (const action of ["like-button", "dislike-button", "reply-button"]) {
        expect(await root.getByTestId(action).count(), action).toBe(suspended ? 0 : 3);
      }
      expect(await root.getByTestId("more-button").count()).toBe(suspended ? 2 : 3);
      await page
        .locator(".gh-comments")
        .evaluate((node) => node.scrollIntoView({ block: "center" }));
    }
    await visit(reader, false);
    await author.bringToFront();
    await visit(author, false);
    const root = thread(author);
    await root.getByTestId("more-button").nth(1).getByRole("button").first().click();
    await root
      .getByTestId("comment-context-menu-inner")
      .getByRole("button", { name: /^Report/ })
      .click();
    const popup = worker
      ? author.getByRole("dialog")
      : author.frameLocator('iframe[title="reportPopup"]');
    const report = popup.getByRole("button", { name: "Report", exact: true });
    const reportURL = membersComments + child + "/report/";
    const [request] = await Promise.all([
      author.waitForRequest((req) => new URL(req.url()).pathname === reportURL),
      report.click(),
    ]);
    await checkReport(request);
    await popup
      .getByRole("heading", { name: "Report this comment?" })
      .waitFor({ state: "hidden", timeout: 4000 });
    const queue = await reportQueue(staff);
    await staff.bringToFront();
    // A second visit to the same hash would leave the desktop discussion in the Admin list.
    await staff.goto("about:blank");
    await staff.goto("/ghost/#/comments", { waitUntil: "domcontentloaded" });
    const row = staff
      .getByTestId("comment-list-row")
      .filter({ hasText: "Sunday crossing " + width })
      .filter({ hasText: readerName });
    const menu = row.getByRole("button", { name: "Comment actions" });
    const indicator = row.getByTestId("commenting-disabled-indicator");
    const dialog = staff.getByRole("dialog", { name: "Disable comments" });
    const box = dialog.getByRole("checkbox", { name: "Hide all previous comments" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const disable = dialog.getByRole("button", { name: "Disable comments" });
    const items = staff.getByRole("menuitem");
    const writes: Request[] = [];
    function observe(req: Request) {
      if (req.method() !== "GET" && new URL(req.url()).pathname.startsWith(admin)) writes.push(req);
    }
    await staff.getByTestId("comments-list").waitFor({ timeout: 10000 });
    staff.on("request", observe);
    const bodyFocused = () => staff.evaluate(() => document.activeElement === document.body);
    const reports = worker
      ? row.getByRole("group", { name: "Reports" })
      : row.getByRole("button", { name: "1", exact: true });
    const directReplies = worker
      ? row.getByRole("group", { name: "Replies" })
      : row.getByTestId("replies-metric");
    const phone = width === 390;
    const permission = admin + "members/" + readerId + "/commenting/";
    const press = (key: string) => staff.keyboard.press(key);
    const checkFocus = (item: Locator) => expect.poll(() => focused(item)).toBe(true);
    const checkMenu = async (command: string) => {
      await expect
        .poll(() => items.allInnerTexts())
        .toEqual(["View on post", "View member", command]);
      const bounds = await staff.getByRole("menu").boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThan(width + 1);
    };
    async function checkDialog() {
      await checkFocus(box);
      expect(await box.isChecked()).toBe(false);
      expect(await dialog.getByRole("paragraph").innerText()).toBe(
        readerName +
          " won't be able to comment in the future. You can re-enable commenting anytime.",
      );
      await expect
        .poll(() => dialog.boundingBox())
        .toEqual(
          phone
            ? { x: 0, y: 31.1875, width: 390, height: 230 }
            : { x: 384, y: 64, width: 512, height: 198 },
        );
      expect(await box.boundingBox()).toMatchObject({ width: 16, height: 16 });
      expect(await disable.boundingBox()).toMatchObject({ y: phone ? 173.1875 : 206, height: 32 });
      expect(await cancel.boundingBox()).toMatchObject({ y: phone ? 205.1875 : 206, height: 32 });
    }
    async function checkState(suspended: boolean) {
      const response = await guest.request.get(publicPath);
      const discussion = (await json(response, 200, "Guest revisits the thread")).comments;
      expect(await response.text()).not.toContain(reason);
      expect(discussion[0].replies[0].count).not.toHaveProperty("reports");
      expect(discussion).toEqual(before);
      expect(await reportQueue(staff)).toEqual(
        queue.map((entry: { id: string }) =>
          expect.objectContaining({
            id: entry.id,
            status: "published",
            html: initialRoutes.body,
            member: expect.objectContaining({ id: readerId, can_comment: !suspended }),
            count: expect.objectContaining({ reports: 1 }),
          }),
        ),
      );
      expect(await reports.innerText()).toBe("1");
      expect(await directReplies.innerText()).toBe("1");
      expect(await indicator.count()).toBe(Number(suspended));
      expect(await staff.getByTestId("commenting-disabled-indicator").count()).toBe(
        suspended ? queue.length : 0,
      );
    }
    async function checkWrite(suspended: boolean) {
      const action = suspended ? "disable" : "enable";
      const write = writes[suspended ? 0 : 1];
      expect(write.method()).toBe("POST");
      expect(write.url()).toBe(new URL(permission + action, staff.url()).href);
      expect(write.headers()["content-type"]).toBe("application/json");
      const data = write.postDataJSON();
      if (suspended) {
        expect
          .soft(
            changed ? { ...data, reason: "Disabled from comment " + id } : data,
            "Suspension reason at " + width,
          )
          .toEqual({ reason, hide_comments: false });
      } else expect(data).toEqual({});
      const response = await write.response();
      expect((await json(response!, 200, action + " commenting")).members).toMatchObject([
        {
          id: readerId,
          can_comment: !suspended,
          commenting: {
            disabled: suspended,
            disabled_reason: suspended ? reason : null,
            disabled_until: null,
          },
        },
      ]);
    }
    expect(readerId).not.toBe(authorId);
    expect(queue).toHaveLength(phone ? 2 : 1);
    expect(queue).toContainEqual(expect.objectContaining({ id: child, parent_id: id }));
    const published = { status: "published", edited_at: null };
    const byAuthor = { ...published, member: { id: authorId, name: authorName } };
    expect(before).toMatchObject([
      {
        ...byAuthor,
        id,
        html: question,
        parent_id: null,
        replies: [
          {
            ...published,
            id: child,
            parent_id: id,
            in_reply_to_id: null,
            html: initialRoutes.body,
            member: { name: readerName },
          },
          { ...byAuthor, ...nested, id: last },
        ],
      },
    ]);
    await row.waitFor();
    expect(await row.innerText()).toContain(initialRoutes.text);
    const shadow = () => menu.evaluate((el) => getComputedStyle(el).boxShadow);
    const idle = await shadow();
    await capture("before");
    await checkState(false);
    await menu.click();
    await checkMenu("Disable commenting");
    await capture("actions");
    await items.last().click();
    await checkDialog();
    await box.click();
    expect(await box.isChecked()).toBe(true);
    await capture("checked");
    await cancel.click();
    await dialog.waitFor({ state: "hidden" });
    await expect.poll(bodyFocused).toBe(true);
    await checkState(false);
    expect(writes).toHaveLength(0);

    await staff.mouse.move(1, 1);
    await row.getByRole("button", { name: "Hide", exact: true }).focus();
    // The Worker displays both counts. Opening their details is still separate G15d work.
    for (const stop of worker ? [menu] : [directReplies, reports, menu]) {
      await press("Tab");
      await checkFocus(stop);
    }
    await press("Enter");
    await checkMenu("Disable commenting");
    await checkFocus(items.first());
    for (const index of [1, 2]) {
      await press("ArrowDown");
      await checkFocus(items.nth(index));
    }
    await capture("keyboard");
    await press("Enter");
    await checkDialog();
    await capture("reopen");
    for (const button of [cancel, disable]) {
      await press("Tab");
      await checkFocus(button);
    }
    await capture("confirm");
    expect(writes).toHaveLength(0);
    await press("Enter");
    await indicator.waitFor({ timeout: 5000 });
    await expect.poll(bodyFocused).toBe(true);
    expect(writes).toHaveLength(1);
    await checkWrite(true);
    await checkState(true);
    await capture("disabled");
    await indicator.hover();
    await staff.getByRole("tooltip", { name: "Comments disabled" }).waitFor({ timeout: 3500 });
    await staff.mouse.move(1, 1);
    await visit(reader, true);
    await capture("reader", reader);
    const refused = await reader.request.post(membersComments, {
      data: { comments: [{ post_id: postId, parent_id: id, html: "<p>New reply</p>" }] },
    });
    expect((await json(refused, 403, "Suspended author cannot reply")).errors[0]).toMatchObject({
      type: "NoPermissionError",
      context: reason,
    });
    await visit(author, false);
    await capture("questioner", author);
    const answerLike = membersComments + child + "/like/";
    expect((await author.request.post(answerLike)).status()).toBe(204);
    expect((await author.request.delete(answerLike)).status()).toBe(204);
    await checkState(true);
    await staff.bringToFront();
    await menu.click();
    await checkMenu("Enable commenting");
    await capture("enable");
    await items.last().click();
    await indicator.waitFor({ state: "hidden", timeout: 5000 });
    await checkFocus(menu);
    expect(writes).toHaveLength(2);
    await checkWrite(false);
    await checkState(false);
    await expect
      .poll(shadow, { message: "Focus ring on the restored menu trigger" })
      .not.toBe(idle);
    await capture("restored");
    await visit(reader, false);
    await visit(author, false);
    const like = membersComments + id + "/like/";
    expect((await reader.request.post(like)).status()).toBe(204);
    expect((await reader.request.delete(like)).status()).toBe(204);
    await checkState(false);
    expect(writes).toHaveLength(2);
    staff.off("request", observe);
  });
});
