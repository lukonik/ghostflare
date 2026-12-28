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

test("Pin a question in Best and unpin it from the menu and the byline", () => comparePin("unpin"));
test("Hide a pinned question in Best and show it on a fresh visit", () => comparePin("hide"));
test("Change the pin on a hidden question in Best and show it again", () =>
  comparePin("change-hidden"));

test("Repeat the first of two published pins in Best and remove both", { timeout: 120_000 }, () =>
  comparePin("two"),
);
test("Sort a hidden pin by Newest, Oldest and Best before showing it", { timeout: 120_000 }, () =>
  comparePin("sort"),
);

type Question = "older" | "newer";
const orders = {
  Best: "count__net_score desc, created_at desc",
  Newest: "created_at desc",
  Oldest: "created_at asc",
};
type Order = keyof typeof orders;
// Expected pins in display order, most recently set first.
type Pins = readonly Question[];

function olderLeads(pins: Pins, label: Order) {
  return pins.length ? pins[0] === "older" : label === "Oldest";
}

function comparePin(flow: "hide" | "unpin" | "change-hidden" | "two" | "sort") {
  const { folder, port } = {
    sort: { folder: "sort-hidden-pin", port: 2957 },
    two: { folder: "two-pins", port: 2955 },
    unpin: { folder: "pin-question", port: 2949 },
    hide: { folder: "hidden-pin", port: 2951 },
    "change-hidden": { folder: "change-hidden-pin", port: 2953 },
  }[flow];
  return withReplyReaders(port, async (staff, author, reader, authorId, openViewer) => {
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
    const discussion = "post/" + postId + "/";
    const best = { limit: "20", page: "1", order: orders.Best };
    const browse = adminComments + discussion + "?" + new URLSearchParams(best);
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
      created_at: other.created_at,
      html: "<p>Which day?</p>",
      member: { name: readerName },
      status: "published",
      replies: [],
    };
    const responseId = before[0].replies[1].id;
    const ids = { older: id, newer: other.id };
    function questions(pins: Pins, hidden = false, publicRead = false, label: Order = "Best") {
      const selected = {
        id,
        pinned: pins.includes("older"),
        parent_id: null,
        html: hidden && publicRead ? null : "<p>Which pier?</p>",
        status: hidden ? "hidden" : "published",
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
            in_reply_to_snippet: initialRoutes.text,
            status: "published",
            html: "<p>Thank you.</p>",
            member: { name: authorName },
          },
        ],
      };
      const later = { ...newer, pinned: pins.includes("newer") };
      return olderLeads(pins, label) ? [selected, later] : [later, selected];
    }
    const path = (which: Question) => adminComments + ids[which] + "/";
    const payload = (which: Question, pinned: boolean) => ({
      comments: [{ id: ids[which], pinned }],
    });
    const visibility = (hidden: boolean) => ({
      comments: [{ id, status: hidden ? "hidden" : "published" }],
    });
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
          path: "test-results/" + folder + "/" + [target, scene, width].join("-") + ".png",
        });
    }
    const root = thread(staff);
    const menu = root.getByTestId("comment-context-menu-inner");
    async function view(
      page: Page,
      scene: string,
      pins: Pins,
      hidden = false,
      sort: Order = "Best",
    ) {
      const pinned = pins.includes("older");
      const olderFirst = olderLeads(pins, sort);
      const owner = page === staff;
      const placeholder = hidden && !owner;
      const frame = thread(page);
      const rows = frame.getByTestId("animated-comment");
      const earlier = ["Which pier?", initialRoutes.text, "Thank you."];
      if (placeholder) earlier.shift();
      const order = olderFirst ? [...earlier, "Which day?"] : ["Which day?", ...earlier];
      const texts = frame.getByTestId("comment-content");
      await expect
        .poll(() => texts.allInnerTexts(), { message: sort + " / " + scene, timeout: 8000 })
        .toEqual(order);
      if (
        [
          "owner-both",
          "owner-repeat",
          "guest-repeat",
          "owner-remaining",
          "owner-pinned",
          "owner-reloaded-unpinned",
          "owner-return",
          "guest-hidden",
          "owner-unpinned-hidden",
          "owner-repinned-hidden",
        ].includes(scene)
      )
        expect
          .soft(
            changed ? order.slice().reverse() : await texts.allInnerTexts(),
            "Best order / " + scene,
          )
          .toEqual(order);
      const controls = order.map(() => (page === guest ? buttons : actions));
      const index = olderFirst ? 0 : 1;
      if (placeholder) controls.splice(index, 0, []);
      const laterIndex = olderFirst ? 3 : 0;
      if (owner && hidden) controls[index] = ["more-button"];
      if (owner && pinned) controls[index] = ["pinned-comment-label", ...controls[index]];
      if (owner && pins.includes("newer"))
        controls[laterIndex] = ["pinned-comment-label", ...controls[laterIndex]];
      await expect
        .poll(() => rowActions(rows), { message: "Controls / " + scene })
        .toEqual(controls);
      const opacity = order.map((): number => 1);
      if (owner && hidden) opacity[index] = 0.3;
      await expect.poll(() => bodyOpacities(page)).toEqual(opacity);
      expect(page.url()).toBe(url);
      expect(await frame.getByTestId("count").innerText()).toBe(
        hidden ? "3 comments" : "4 comments",
      );
      expect(await frame.getByTestId("comments-sorting-form").getByRole("button").innerText()).toBe(
        sort,
      );
      expect(await frame.getByTestId("main-form").isVisible()).toBe(!owner && page !== guest);
      const question = rows.nth(index);
      expect(await question.getByTestId("animated-comment").count()).toBe(2);
      expect(await question.getByText("Hidden for members", { exact: true }).isVisible()).toBe(
        hidden && owner,
      );
      expect(
        await question.getByText("This comment has been hidden.", { exact: true }).isVisible(),
      ).toBe(placeholder);
      expect(await question.getByTestId("blank-avatar").count()).toBe(Number(placeholder));
      expect(await question.locator('a[href="#ghost-comments-' + id + '"]').isVisible()).toBe(
        !placeholder,
      );
      const answer = question.getByTestId("animated-comment").first();
      expect(
        await answer.getByTestId("animated-comment").getByTestId("comment-content").allInnerTexts(),
      ).toEqual(["Thank you."]);
      expect(await question.getByText(authorName, { exact: true }).count()).toBe(
        placeholder ? 1 : 2,
      );
      expect(await question.getByText(readerName, { exact: true }).isVisible()).toBe(true);
      const links = question.getByTestId("comment-content").getByRole("link");
      expect(await links.allInnerTexts()).toEqual(["the route", "the route"]);
      expect(await links.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")))).toEqual([
        "/maps/",
        "/updates/",
      ]);
      const badge = frame.getByTestId("pinned-comment-label");
      expect(await badge.count()).toBe(pins.length);
      const unpin = { name: "Unpin comment", exact: true };
      expect(await frame.getByRole("button", unpin).count()).toBe(owner ? pins.length : 0);
      const later = rows.nth(laterIndex);
      expect(await later.getByText(readerName, { exact: true }).isVisible()).toBe(true);
      expect(await later.locator('a[href="#ghost-comments-' + other.id + '"]').isVisible()).toBe(
        true,
      );
      for (const [which, row] of [
        ["older", question],
        ["newer", later],
      ] as const) {
        const label = row.getByTestId("pinned-comment-label");
        expect(await label.count(), which + " / " + scene).toBe(Number(pins.includes(which)));
        if (!pins.includes(which)) continue;
        expect(await label.isVisible()).toBe(true);
        expect(await label.innerText()).toContain("Pinned");
        if (owner) expect(await row.getByRole("button", unpin).isEnabled()).toBe(true);
        else expect(await label.evaluate((el) => el.tagName)).toBe("SPAN");
      }
      if (["owner-both", "owner-repeat", "reader-repeat"].includes(scene))
        expect.soft(changed ? 1 : await badge.count(), "Both pins / " + scene).toBe(2);
      if (
        ["owner-return", "guest-return", "owner-repinned-hidden", "guest-repinned-hidden"].includes(
          scene,
        )
      )
        expect
          .soft(changed ? Number(!pinned) : await badge.count(), "Hidden pin label / " + scene)
          .toBe(Number(pinned));
      if (scene === "guest-pinned")
        expect.soft(changed ? 0 : await badge.count(), "Guest label").toBe(1);
      const content = await frame.getByTestId("comment-elements").innerHTML();
      if (placeholder) expect(content).not.toContain("Which pier?");
      for (const field of [fixture.email, readerEmail, report.comment_reports[0].id])
        expect(content).not.toContain(field);
      await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView({ block: "center" }));
      await capture(page, scene);
    }
    async function readers(stage: string, staffPins: Pins, hidden = false) {
      const pins = hidden ? [] : staffPins;
      const checked: Question[] = flow === "two" ? ["older", "newer"] : ["older"];
      for (const [name, page] of [
        ["guest", guest],
        ["author", author],
        ["reader", reader],
      ] as const) {
        await page.bringToFront();
        for (const which of checked) {
          const denied = await json(
            await page.request.put(path(which), {
              data: payload(which, !staffPins.includes(which)),
            }),
            403,
            "Reader cannot change pin",
          );
          expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
        }
        if (hidden) {
          const refused = await json(
            await page.request.put(path("older"), { data: visibility(false) }),
            403,
            "Reader cannot restore",
          );
          expect(refused.errors).toMatchObject([{ type: "NoPermissionError" }]);
          const privatePage = await json(
            await page.request.get(browse),
            403,
            "No reader access to the staff discussion",
          );
          expect(privatePage.errors).toMatchObject([{ type: "NoPermissionError" }]);
        }
        const listing = await json(await page.request.get(publicPath), 200, "Public default order");
        const expected = questions(pins, hidden, true);
        expect(listing.comments).toMatchObject(expected);
        expect(listing.meta.pagination.total).toBe(2);
        const details = [];
        for (const which of checked) {
          const detail = await json(
            await page.request.get(membersComments + ids[which] + "/"),
            200,
            "Public question",
          );
          const question = expected.find((entry) => entry.id === ids[which]);
          expect(detail.comments).toMatchObject([question]);
          if (stage === "pinned" && page === reader)
            expect
              .soft(changed ? false : detail.comments[0].pinned, "Subscriber pin detail")
              .toBe(true);
          if (stage === "repeat" && page === reader)
            expect
              .soft(changed ? false : detail.comments[0].pinned, "Subscriber repeat / " + which)
              .toBe(true);
          details.push(detail);
        }
        const raw = JSON.stringify([listing, ...details]);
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
        // With equal scores the default order can look just like Best. Check the browser query too.
        const reads: Request[] = [];
        function record(req: Request) {
          if (new URL(req.url()).pathname.replace(/\/?$/, "/") === publicPath) reads.push(req);
        }
        page.on("request", record);
        try {
          const doc = await page.goto(url);
          expect(doc?.status()).toBe(200);
          if (hidden) {
            expect(raw).not.toContain("Which pier?");
            expect(await doc!.text()).not.toContain("Which pier?");
          }
          await view(page, name + "-" + stage, pins, hidden);
        } finally {
          page.off("request", record);
        }
        expect(reads.map((req) => req.method())).toEqual(["GET"]);
        expect(Object.fromEntries(new URL(reads[0].url()).searchParams)).toEqual(best);
        const result = await json((await reads[0].response())!, 200, "Public Best order");
        expect(result.comments).toMatchObject(expected);
        expect(result.meta.pagination.total).toBe(2);
      }
      expect(await reports()).toEqual(report);
      expect(await reportQueue(staff)).toEqual(
        queue.map((entry: { id: string; parent: object }) =>
          entry.id === child
            ? {
                ...entry,
                parent: {
                  ...entry.parent,
                  pinned: staffPins.includes("older"),
                  status: hidden ? "hidden" : "published",
                },
              }
            : entry,
        ),
      );
    }
    async function savedPin(
      response: Parameters<typeof json>[0],
      which: Question,
      pins: Pins,
      hidden = false,
    ) {
      const pinned = pins.includes(which);
      expect(response.headers()["x-cache-invalidate"]).toBe(
        "/api/members/comments/" + discussion + ", /api/members/comments/" + ids[which] + "/",
      );
      const saved = await json(response, 200, "Save question pin");
      expect(saved.comments).toMatchObject([
        {
          id: ids[which],
          pinned,
          status: hidden ? "hidden" : "published",
          html: which === "older" ? "<p>Which pier?</p>" : newer.html,
        },
      ]);
      expect
        .soft(changed ? !pinned : saved.comments[0].pinned, "Saved pin / " + pinned)
        .toBe(pinned);
    }
    async function checkRequests(
      pins: Pins,
      visit: boolean,
      hidden = false,
      which: Question = "older",
    ) {
      expect(requests).toHaveLength(visit ? 2 : 3);
      const [first, ...reads] = requests.splice(0);
      expect([first.method(), first.url()]).toEqual(
        visit
          ? ["GET", new URL(admin + "users/me/?include=roles", url).href]
          : ["PUT", new URL(path(which), url).href],
      );

      const response = (await first.response())!;
      expect(response.status()).toBe(200);
      if (!visit) {
        expect(first.postDataJSON()).toEqual(payload(which, pins.includes(which)));
        await savedPin(response, which, pins, hidden);
      }
      // Both Ghost builds browse the same first page twice after each pin change.
      for (const list of reads) {
        expect([list.method(), list.url()]).toEqual(["GET", new URL(browse, url).href]);
        const refreshed = await json((await list.response())!, 200, "Staff Best order");
        expect(refreshed.comments).toMatchObject(questions(pins, hidden));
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
    async function visit(stage: string, pins: Pins, hidden = false) {
      await staff.bringToFront();
      const response = stage === "before" || hidden ? await staff.goto(url) : await staff.reload();
      expect(response?.status()).toBe(200);
      await identity(staff, false);
      if (hidden) expect(await response!.text()).not.toContain("Which pier?");
      await view(staff, "owner-" + stage, pins, hidden);
      await checkRequests(pins, true, hidden);
    }
    async function change(
      stage: string,
      pins: Pins,
      via: "menu" | "byline" | "hidden" = "menu",
      which: Question = "older",
    ) {
      await staff.bringToFront();
      const pinned = pins.includes(which);
      const row = root
        .getByTestId("animated-comment")
        .filter({ hasText: which === "older" ? "Which pier?" : "Which day?" });
      const label = row.getByTestId("pinned-comment-label");
      let action = label;
      const hidden = via === "hidden";
      if (via === "byline") {
        if (width === 390) {
          await staff.mouse.move(0, 0);
          const colors = () =>
            label.evaluate((el) => {
              const { backgroundColor, borderColor } = getComputedStyle(el);
              return [backgroundColor, borderColor];
            });
          const rest = await colors();
          await root.locator('a[href="#ghost-comments-' + ids[which] + '"]').press("Tab");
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
        await row.getByTestId("more-button").first().getByRole("button").click();
        const text = pinned ? "Pin comment" : "Unpin comment";
        expect(await menu.innerText()).toBe(
          (hidden || target === "packaged" ? "" : "Copy link\n") +
            "View in admin\n" +
            text +
            (hidden ? "\nShow comment" : "\nHide comment"),
        );
        if (hidden)
          expect(await menu.getByRole("button", { name: "Show comment" }).isEnabled()).toBe(true);
        expect(await menu.getByRole("link").getAttribute("href")).toBe(
          new URL("/ghost/#/comments/?id=is:" + ids[which], url).href,
        );
        action = menu.getByRole("button", { name: text, exact: true });
        await capture(staff, "menu-" + stage);
      }
      expect(await action.isEnabled(), "Enabled / " + stage).toBe(true);
      changing = true;
      if (width === 390) await action.press("Enter");
      else await action.click();
      await menu.waitFor({ state: "hidden" });
      await view(staff, "owner-" + stage, pins, hidden);
      await checkRequests(pins, false, hidden, which);
      changing = false;
    }
    async function openModeration(hide: boolean, scene: string) {
      await staff.bringToFront();
      await root.getByTestId("more-button").first().getByRole("button").click();
      const command = hide ? "Hide comment" : "Show comment";
      expect(await menu.innerText()).toBe(
        (hide && target !== "packaged" ? "Copy link\n" : "") +
          "View in admin\nUnpin comment\n" +
          command,
      );
      expect(await menu.getByRole("link").getAttribute("href")).toBe(
        new URL("/ghost/#/comments/?id=is:" + id, url).href,
      );
      expect(await menu.getByRole("button", { name: "Unpin comment" }).isEnabled()).toBe(true);
      const action = menu.getByRole("button", { name: command });
      expect(await action.isEnabled()).toBe(true);
      await capture(staff, scene);
      return { action, command };
    }
    async function moderate(hide: boolean) {
      const { action, command } = await openModeration(hide, hide ? "menu-hide" : "menu-show");
      changing = true;
      if (width === 390) await action.press("Enter");
      else await action.click();
      await menu.waitFor({ state: "hidden" });
      await view(staff, hide ? "owner-hidden" : "owner-shown", ["older"], hide);
      expect(requests.map((r) => r.method())).toEqual(hide ? ["PUT"] : ["PUT", "GET"]);
      for (const req of requests.splice(0)) {
        expect(req.url()).toBe(new URL(path("older"), url).href);
        const res = (await req.response())!;
        if (req.method() === "PUT") {
          expect(req.postDataJSON()).toEqual(visibility(hide));
          expect(res.headers()["x-cache-invalidate"]).toBe(
            "/api/members/comments/" + discussion + ", /api/members/comments/" + id + "/",
          );
        } else expect(req.postData()).toBeNull();
        const result = await json(res, 200, command);
        expect(result.comments).toMatchObject([questions(["older"], hide)[0]]);
        expect
          .soft(
            changed ? false : result.comments[0].pinned,
            command + " retains pin / " + req.method(),
          )
          .toBe(true);
      }
      changing = false;
    }
    async function sortHidden(page: Page, name: string, label: Order) {
      const owner = page === staff;
      const pins: Pins = owner ? ["older"] : [];
      const scene = name + "-" + label;
      const frame = thread(page);
      const sorting = frame.getByTestId("comments-sorting-form");
      const reads: Request[] = [];
      function isDiscussion(req: Request) {
        const { pathname } = new URL(req.url());
        return pathname.startsWith(admin) || pathname.startsWith(membersComments);
      }
      function record(req: Request) {
        if (isDiscussion(req)) reads.push(req);
      }
      await page.bringToFront();
      page.on("request", record);
      try {
        await sorting.getByRole("button").click();
        const choice = sorting.getByRole("menuitem", { name: label, exact: true });
        const [req] = await Promise.all([
          page.waitForRequest(isDiscussion, { timeout: 8000 }),
          width === 390 ? choice.press("Enter") : choice.click(),
        ]);
        const address = new URL(req.url());
        const expectedPath = owner ? adminComments + discussion : publicPath;
        expect(address.origin).toBe(new URL(url).origin);
        expect(address.pathname.replace(/\/?$/, "/"), "Sort endpoint / " + scene).toBe(
          expectedPath,
        );
        expect([...address.searchParams].sort()).toEqual(
          Object.entries({ ...best, order: orders[label] }).sort(),
        );
        const data = await json((await req.response())!, 200, "Sorted discussion / " + scene);
        const expected = questions(pins, true, !owner, label);
        expect(data.comments).toMatchObject(expected);
        expect(data.meta.pagination).toEqual({
          page: 1,
          limit: 20,
          total: 2,
          pages: 1,
          prev: null,
          next: null,
        });
        if (!owner) {
          const raw = JSON.stringify(data);
          for (const field of [
            "Which pier?",
            fixture.email,
            readerEmail,
            report.comment_reports[0].id,
            '"reports"',
            '"can_comment"',
          ])
            expect(raw).not.toContain(field);
        }
        const ids = data.comments.map((item: { id: string }) => item.id);
        expect
          .soft(changed ? ids.reverse() : ids, "Sorted IDs / " + scene)
          .toEqual(expected.map((item) => item.id));
        await expect
          .poll(() =>
            frame.getByTestId("comment-elements").evaluate((el) => getComputedStyle(el).opacity),
          )
          .toBe("1");
        await view(page, scene, pins, true, label);
        if (owner && label !== "Best") {
          await openModeration(false, "menu-" + label);
          await root.getByTestId("count").click();
          await menu.waitFor({ state: "hidden" });
        }
      } finally {
        page.off("request", record);
      }
      expect(
        reads.map((req) => req.method()),
        scene,
      ).toEqual(["GET"]);
      if (owner) expect(requests.splice(0)).toEqual(reads);
    }
    staff.on("request", observe);
    try {
      await visit("before", []);
      await readers("before", []);
      if (flow === "two") {
        await change("newer", ["newer"], "menu", "newer");
        await readers("newer", ["newer"]);
        // Separate the original pins and the repeat even on second-precision storage.
        await delay(1100);
        const both: Pins = ["older", "newer"];
        await change("both", both);
        await readers("both", both);
        await delay(1100);
        const repeat = await staff.request.put(path("newer"), { data: payload("newer", true) });
        await savedPin(repeat, "newer", both);
        await visit("repeat", both);
        await readers("repeat", both);
        await change("remaining", ["newer"]);
        await readers("remaining", ["newer"]);
        await change("cleared", [], "byline", "newer");
        await readers("cleared", []);
        await visit("final", []);
        await readers("final", []);
        expect(requests).toHaveLength(0);
        return;
      }
      await change("pinned", ["older"]);
      await readers("pinned", ["older"]);
      if (flow !== "unpin") {
        await moderate(true);
        await readers("hidden", ["older"], true);
        if (flow === "sort") {
          for (const label of ["Newest", "Oldest", "Best"] as const) {
            await sortHidden(staff, "owner", label);
            await sortHidden(guest, "guest", label);
            await sortHidden(author, "author", label);
            await sortHidden(reader, "reader", label);
          }
        } else if (flow === "change-hidden") {
          await change("unpinned-hidden", [], "hidden");
          await readers("unpinned-hidden", [], true);
          await visit("return", [], true);
          await readers("return", [], true);
          await change("repinned-hidden", ["older"], "hidden");
          await readers("repinned-hidden", ["older"], true);
        } else {
          await visit("return", ["older"], true);
          await readers("return", ["older"], true);
        }
        await moderate(false);
        await readers("shown", ["older"]);
        await visit("final", ["older"]);
        await readers("final", ["older"]);
        expect(requests).toHaveLength(0);
        return;
      }
      await visit("reloaded-pinned", ["older"]);
      await change("unpinned", []);
      await readers("unpinned", []);
      await visit("reloaded-unpinned", []);
      await change("repinned", ["older"]);
      await change("byline", [], "byline");
      await readers("byline", []);
      await visit("final", []);
      expect(requests).toHaveLength(0);
    } finally {
      staff.off("request", observe);
      await guest.close();
    }
  });
}
