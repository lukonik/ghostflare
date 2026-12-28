import { setTimeout as delay } from "node:timers/promises";
import type { Page, Request } from "playwright";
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
import { bodyOpacities, rowActions } from "../comment-links";
import { initialRoutes, reportedAnswer, reportQueue } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const buttons = ["like-button", "dislike-button", "reply-button"];
const actions = [...buttons, "more-button"];

test("Pin a question in Best and unpin it from the menu and the byline", async () => {
  await withReplyReaders(2949, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const { id, child, postId, width, before, queue, publicPath } = await reportedAnswer(
      staff,
      author,
      reader,
      authorId,
      guest,
    );
    await guest.setViewportSize(staff.viewportSize()!);
    if (width === 1280) await loadLocalComments(staff, bundle);
    await loadLocalComments(guest, bundle);
    const url = new URL("/sunday-crossing-" + width + "/", staff.url()).href;
    const path = adminComments + id + "/";
    const discussion = "post/" + postId + "/";
    const browse =
      adminComments +
      discussion +
      "?" +
      new URLSearchParams({
        limit: "20",
        page: "1",
        order: "count__net_score desc, created_at desc",
      });
    const reports = async () =>
      json(await staff.request.get(adminComments + child + "/reports/"), 200, "Reported answer");
    const report = await reports();
    expect(report.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
    // Both questions have zero votes. Separate their timestamps for the Best tie-break.
    await delay(1100);
    const added = await reader.request.post(membersComments, {
      data: { comments: [{ post_id: postId, html: "<p>Which day?</p>" }] },
    });
    const [other] = (await json(added, 201, "Newer question")).comments;
    expect(Date.parse(other.created_at)).toBeGreaterThan(Date.parse(before[0].created_at));
    const newer = {
      id: other.id,
      parent_id: null,
      pinned: false,
      html: "<p>Which day?</p>",
      member: { name: readerName },
      status: "published",
      replies: [],
    };
    const responseId = before[0].replies[1].id;
    function questions(pinned: boolean) {
      const selected = {
        id,
        pinned,
        parent_id: null,
        html: "<p>Which pier?</p>",
        status: "published",
        member: { name: authorName },
        created_at: before[0].created_at,
        replies: [
          {
            id: child,
            parent_id: id,
            in_reply_to_id: null,
            status: "published",
            html: initialRoutes.body,
            member: { name: readerName },
          },
          {
            id: responseId,
            parent_id: id,
            in_reply_to_id: child,
            status: "published",
            html: "<p>Thank you.</p>",
            member: { name: authorName },
          },
        ],
      };
      return pinned ? [selected, newer] : [newer, selected];
    }
    const payload = (pinned: boolean) => ({ comments: [{ id, pinned }] });
    const requests: Request[] = [];
    let changing = false;
    function observe(req: Request) {
      const { pathname } = new URL(req.url());
      if (
        pathname.startsWith(admin) ||
        (pathname.startsWith(membersComments) && (changing || req.method() !== "GET"))
      )
        requests.push(req);
    }
    async function capture(page: Page, scene: string) {
      if (!changed)
        await page.screenshot({
          animations: "disabled",
          path: "test-results/pin-question/" + [target, scene, width].join("-") + ".png",
        });
    }
    const root = thread(staff);
    const label = root.getByTestId("pinned-comment-label");
    const menu = root.getByTestId("comment-context-menu-inner");
    async function view(page: Page, scene: string, pinned: boolean) {
      const owner = page === staff;
      const frame = thread(page);
      const rows = frame.getByTestId("animated-comment");
      const earlier = ["Which pier?", initialRoutes.text, "Thank you."];
      const order = pinned ? [...earlier, "Which day?"] : ["Which day?", ...earlier];
      const texts = frame.getByTestId("comment-content");
      await expect
        .poll(() => texts.allInnerTexts(), { message: "Best / " + scene, timeout: 8000 })
        .toEqual(order);
      if (scene === "owner-pinned" || scene === "owner-reloaded-unpinned")
        expect
          .soft(
            changed ? order.slice().reverse() : await texts.allInnerTexts(),
            "Best order / " + scene,
          )
          .toEqual(order);
      const controls = order.map(() => (page === guest ? buttons : actions));
      if (pinned && owner) controls[0] = ["pinned-comment-label", ...actions];
      await expect.poll(() => rowActions(rows)).toEqual(controls);
      await expect.poll(() => bodyOpacities(page)).toEqual([1, 1, 1, 1]);
      expect(page.url()).toBe(url);
      expect(await frame.getByTestId("count").innerText()).toBe("4 comments");
      expect(await frame.getByTestId("comments-sorting-form").getByRole("button").innerText()).toBe(
        "Best",
      );
      expect(await frame.getByTestId("main-form").isVisible()).toBe(!owner && page !== guest);
      const question = rows.nth(pinned ? 0 : 1);
      expect(await question.getByTestId("animated-comment").count()).toBe(2);
      expect(await question.locator('a[href="#ghost-comments-' + id + '"]').isVisible()).toBe(true);
      expect(await question.getByText(authorName, { exact: true }).count()).toBe(2);
      expect(await question.getByText(readerName, { exact: true }).isVisible()).toBe(true);
      const links = question.getByTestId("comment-content").getByRole("link");
      expect(await links.allInnerTexts()).toEqual(["the route", "the route"]);
      expect(await links.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")))).toEqual([
        "/maps/",
        "/updates/",
      ]);
      const badge = frame.getByTestId("pinned-comment-label");
      expect(await badge.count()).toBe(Number(pinned));
      const unpin = frame.getByRole("button", { name: "Unpin comment", exact: true });
      expect(await unpin.count()).toBe(Number(owner && pinned));
      if (pinned) {
        expect(await question.getByTestId("pinned-comment-label").isVisible()).toBe(true);
        expect(await badge.innerText()).toContain("Pinned");
        if (!owner) expect(await badge.evaluate((el) => el.tagName)).toBe("SPAN");
      }
      if (scene === "guest-pinned")
        expect.soft(changed ? 0 : await badge.count(), "Guest label").toBe(1);
      const content = await frame.getByTestId("comment-elements").innerHTML();
      for (const field of [fixture.email, readerEmail, report.comment_reports[0].id])
        expect(content).not.toContain(field);
      await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView({ block: "center" }));
      await capture(page, scene);
    }
    async function readers(stage: string, pinned: boolean) {
      for (const [name, page] of [
        ["guest", guest],
        ["author", author],
        ["reader", reader],
      ] as const) {
        await page.bringToFront();
        const denied = await json(
          await page.request.put(path, { data: payload(!pinned) }),
          403,
          "Reader cannot change pin",
        );
        expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
        const listing = await json(await page.request.get(publicPath), 200, "Public Best order");
        expect(listing.comments).toMatchObject(questions(pinned));
        expect(listing.meta.pagination.total).toBe(2);
        const detail = await json(
          await page.request.get(membersComments + id + "/"),
          200,
          "Public question",
        );
        expect(detail.comments).toMatchObject([
          { id, pinned, status: "published", html: "<p>Which pier?</p>" },
        ]);
        if (stage === "pinned" && page === reader)
          expect
            .soft(changed ? false : detail.comments[0].pinned, "Subscriber pin detail")
            .toBe(true);
        const raw = JSON.stringify([listing, detail]);
        for (const field of [
          fixture.email,
          readerEmail,
          report.comment_reports[0].id,
          '"reports"',
          '"can_comment"',
        ])
          expect(raw).not.toContain(field);
        if (page !== guest) {
          const member = await json(
            await page.request.get("/members/api/member/"),
            200,
            "Posting permission",
          );
          expect(member).toMatchObject({
            name: page === author ? authorName : readerName,
            status: "free",
            can_comment: true,
            commenting: { disabled: false },
          });
        }
        expect((await page.goto(url))?.status()).toBe(200);
        await view(page, name + "-" + stage, pinned);
      }
      expect(await reports()).toEqual(report);
      expect(await reportQueue(staff)).toEqual(
        queue.map((entry: { id: string; parent: object }) =>
          entry.id === child ? { ...entry, parent: { ...entry.parent, pinned } } : entry,
        ),
      );
    }
    async function checkRequests(pinned: boolean, visit: boolean) {
      expect(requests).toHaveLength(visit ? 2 : 3);
      const [first, ...reads] = requests.splice(0);
      expect([first.method(), first.url()]).toEqual(
        visit
          ? ["GET", new URL(admin + "users/me/?include=roles", url).href]
          : ["PUT", new URL(path, url).href],
      );

      const response = (await first.response())!;
      expect(response.status()).toBe(200);
      if (!visit) {
        expect(first.postDataJSON()).toEqual(payload(pinned));
        expect(response.headers()["x-cache-invalidate"]).toBe(
          "/api/members/comments/" + discussion + ", /api/members/comments/" + id + "/",
        );
        const saved = await json(response, 200, "Save question pin");
        expect(saved.comments).toMatchObject([
          { id, pinned, status: "published", html: "<p>Which pier?</p>" },
        ]);
        expect
          .soft(changed ? !pinned : saved.comments[0].pinned, "Saved pin / " + pinned)
          .toBe(pinned);
      }
      // Both Ghost builds browse the same first page twice after each pin change.
      for (const list of reads) {
        expect([list.method(), list.url()]).toEqual(["GET", new URL(browse, url).href]);
        const refreshed = await json((await list.response())!, 200, "Staff Best order");
        expect(refreshed.comments).toMatchObject(questions(pinned));
        expect(refreshed.meta.pagination).toEqual({
          page: 1,
          limit: 20,
          total: 2,
          pages: 1,
          prev: null,
          next: null,
        });
      }
    }
    async function visit(stage: string, pinned: boolean) {
      await staff.bringToFront();
      const response = stage === "before" ? await staff.goto(url) : await staff.reload();
      expect(response?.status()).toBe(200);
      await identity(staff, false);
      await view(staff, "owner-" + stage, pinned);
      await checkRequests(pinned, true);
    }
    async function change(stage: string, pinned: boolean, byline = false) {
      await staff.bringToFront();
      let action = label;
      if (byline) {
        if (width === 390) {
          await staff.mouse.move(0, 0);
          const colors = () =>
            label.evaluate((el) => {
              const { backgroundColor, borderColor } = getComputedStyle(el);
              return [backgroundColor, borderColor];
            });
          const rest = await colors();
          await root.locator('a[href="#ghost-comments-' + id + '"]').press("Tab");
          expect(await label.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
          expect(await colors(), "Keyboard focus retains pin colors").toEqual(rest);
        } else await label.hover();
        await expect
          .poll(() =>
            label
              .getByText("Unpin", { exact: true })
              .evaluate((el) => getComputedStyle(el).opacity),
          )
          .toBe("1");
        await capture(staff, "unpin-label");
      } else {
        await root
          .getByTestId("more-button")
          .nth(pinned ? 1 : 0)
          .getByRole("button")
          .click();
        const text = pinned ? "Pin comment" : "Unpin comment";
        expect(await menu.innerText()).toBe(
          (target === "packaged" ? "" : "Copy link\n") +
            "View in admin\n" +
            text +
            "\nHide comment",
        );
        expect(await menu.getByRole("link").getAttribute("href")).toBe(
          new URL("/ghost/#/comments/?id=is:" + id, url).href,
        );
        action = menu.getByRole("button", { name: text, exact: true });
        await capture(staff, "menu-" + stage);
      }
      expect(await action.isEnabled(), "Enabled / " + stage).toBe(true);
      changing = true;
      if (width === 390) await action.press("Enter");
      else await action.click();
      await menu.waitFor({ state: "hidden" });
      await view(staff, "owner-" + stage, pinned);
      await checkRequests(pinned, false);
      changing = false;
    }
    staff.on("request", observe);
    try {
      await visit("before", false);
      await readers("before", false);
      await change("pinned", true);
      await readers("pinned", true);
      await visit("reloaded-pinned", true);
      await change("unpinned", false);
      await readers("unpinned", false);
      await visit("reloaded-unpinned", false);
      await change("repinned", true);
      await change("byline", false, true);
      await readers("byline", false);
      await visit("final", false);
      expect(requests).toHaveLength(0);
    } finally {
      staff.off("request", observe);
      await guest.close();
    }
  });
});
