import type { Locator, Request } from "playwright";
import { expect, test } from "vitest";
import { authorName, json, membersComments, readerName, thread } from "../comment-fixture";
import { checkReport, initialRoutes, reportQueue, seedDiscussion } from "../discussion-fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const packaged = !worker && !process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : packaged ? "packaged" : "ghost";
const question = "<p>Which pier?</p>";
const reason = "Please review the discussion guidelines";
const focused = (item: Locator) => item.evaluate((el) => el === document.activeElement);

test("Report a linked answer while commenting is disabled, then regain commenting", async () => {
  await withReplyReaders(2911, async (staff, page, reader, authorId, openViewer) => {
    const { width } = page.viewportSize()!;
    const phone = width === 390;
    const { path, postId, id, child } = await seedDiscussion(
      staff,
      page,
      reader,
      width,
      question,
      initialRoutes.body,
    );
    const nested = { parent_id: id, in_reply_to_id: child, html: "<p>Thank you.</p>" };
    const last = (
      await json(
        await page.request.post(membersComments, {
          data: { comments: [{ post_id: postId, ...nested }] },
        }),
        201,
        "Respond to the linked answer",
      )
    ).comments[0].id;
    const endpoint = membersComments + child + "/";
    const like = endpoint + "like/";
    expect((await page.request.post(like)).status()).toBe(204);
    const permission = admin + "members/" + authorId + "/commenting/";
    const guest = await openViewer();
    const before = await reportQueue(staff);
    expect(before).toHaveLength(phone ? 1 : 0);

    async function checkPublic() {
      const response = await guest.request.get(membersComments + "post/" + postId + "/");
      const result = await json(response, 200, "Guest reads the published thread");
      expect(await response.text()).not.toContain(reason);
      expect(result.comments[0].replies[0].count).not.toHaveProperty("reports");
      const published = { status: "published", edited_at: null };
      const own = { ...published, member: { name: authorName } };
      expect(result.comments).toMatchObject([
        {
          ...own,
          id,
          html: question,
          parent_id: null,
          count: { likes: 0 },
          replies: [
            {
              ...published,
              id: child,
              parent_id: id,
              in_reply_to_id: null,
              member: { name: readerName },
              html: initialRoutes.body,
              count: { likes: 1 },
            },
            { ...own, ...nested, id: last, count: { likes: 0 } },
          ],
        },
      ]);
    }

    const root = thread(page);
    const notice = root.getByTestId("commenting-disabled-box");
    const contents = root.getByTestId("comment-content");
    const links = contents.nth(1).locator("a");
    const controls = root.getByTestId("more-button");
    const actions = root.getByTestId("comment-context-menu-inner").getByRole("button");
    const copy = packaged ? [] : ["Copy link"];
    const label = phone ? "Report" : "Report comment";
    async function capture(scene: string) {
      if (!changed)
        await page.screenshot({
          animations: "disabled",
          path: "test-results/suspended-report/" + [target, scene, width].join("-") + ".png",
        });
    }
    async function open(suspended: boolean) {
      await page.goto(path);
      await expect
        .poll(() => contents.allInnerTexts())
        .toEqual(["Which pier?", initialRoutes.text, "Thank you."]);
      expect(new URL(page.url()).pathname).toBe(path);
      expect(await root.getByTestId("count").innerText()).toBe("3 comments");
      expect(await links.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")))).toEqual([
        "/maps/",
        "/updates/",
      ]);
      expect(await notice.count()).toBe(Number(suspended));
      expect(await root.getByTestId("main-form").count()).toBe(suspended ? 0 : 1);
      expect(await root.getByTestId("cta-box").count()).toBe(0);
      for (const action of ["like-button", "dislike-button", "reply-button"]) {
        expect(await root.getByTestId(action).count(), action).toBe(suspended ? 0 : 3);
      }
      expect(await controls.count()).toBe(suspended ? 1 : 3);
      await page.locator(".gh-comments").evaluate((n) => n.scrollIntoView({ block: "center" }));
      await checkPublic();
    }
    async function enabled(scene: string) {
      await open(false);
      expect(await root.getByTestId("like-button").allInnerTexts()).toEqual(["0", "1", "0"]);
      expect(await root.getByTestId("like-button").nth(1).getAttribute("aria-label")).toBe(
        "Remove like",
      );
      await capture(scene);
      for (const index of [0, 1, 2]) {
        await controls.nth(index).getByRole("button").first().click();
        await expect
          .poll(() => actions.allInnerTexts())
          .toEqual([...copy, ...(index === 1 ? [label] : ["Edit", "Delete"])]);
        if (index === 0) await capture(scene + "-own");
        await page.keyboard.press("Escape");
        await expect.poll(() => actions.count()).toBe(0);
      }
    }
    await page.bringToFront();
    await enabled("before");
    const disabled = await staff.request.post(permission + "disable/", {
      data: { reason, hide_comments: false },
    });
    expect((await json(disabled, 200, "Suspend without hiding comments")).members[0]).toMatchObject(
      {
        id: authorId,
        can_comment: false,
        commenting: { disabled: true, disabled_reason: reason, disabled_until: null },
      },
    );
    await open(true);
    await capture("disabled");
    expect(await notice.getByRole("heading").innerText()).toBe("Commenting disabled");
    expect(await notice.locator("p").innerText()).toBe(
      "You can't post comments in this publication. Contact support for more information.",
    );
    const support = notice.getByRole("link", { name: "Contact support" });
    const href = await support.getAttribute("href");
    expect
      .soft(changed ? href + "-other" : href, "Support destination at " + width)
      .toBe("mailto:noreply@" + new URL(page.url()).hostname);
    expect(await support.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(255, 26, 117)");
    expect(await notice.boundingBox()).toMatchObject({
      width: phone ? 341 : 720,
      height: phone ? 141.5 : 173.5,
    });
    const counts = root.getByTestId("like-count");
    expect(await counts.allInnerTexts()).toEqual(["0", "1", "0"]);
    expect(
      await counts
        .locator("svg")
        .evaluateAll((nodes) => nodes.map((el) => getComputedStyle(el).fill)),
    ).toEqual(["none", "rgb(0, 0, 0)", "none"]);
    const best = root.getByRole("button", { name: "Best", exact: true });
    await best.focus();
    await page.keyboard.press("Shift+Tab");
    expect(await focused(support)).toBe(true);
    await capture("support");
    const more = controls.getByRole("button").first();
    const permalinks = root
      .getByTestId("animated-comment")
      .locator("a")
      .filter({ hasText: "Just now" });
    for (const stop of [
      best,
      permalinks.nth(0),
      permalinks.nth(1),
      links.first(),
      links.last(),
      more,
    ]) {
      await page.keyboard.press("Tab");
      expect(await focused(stop)).toBe(true);
    }
    const api = page.request;
    const own = membersComments + id + "/";
    const create = (parent_id?: string) =>
      api.post(membersComments, {
        data: { comments: [{ post_id: postId, parent_id, html: "<p>Suspended</p>" }] },
      });
    const edit = (fields: object) => api.put(own, { data: { comments: [{ id, ...fields }] } });
    for (const response of [
      await create(),
      await create(id),
      await edit({ html: "<p>Revision</p>" }),
      await edit({ status: "deleted" }),
      await api.delete(like),
      await api.post(endpoint + "dislike/"),
    ]) {
      expect(
        (await json(response, 403, "Deny participation while suspended")).errors[0],
      ).toMatchObject({
        type: "NoPermissionError",
        message: "Your commenting ability has been disabled.",
        context: reason,
      });
    }
    await checkPublic();
    expect(await reportQueue(staff)).toEqual(before);
    const writes: Request[] = [];
    function observe(request: Request) {
      if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith(membersComments))
        writes.push(request);
    }
    page.on("request", observe);
    await page.keyboard.press("Space");
    await expect.poll(() => actions.allInnerTexts()).toEqual([...copy, label]);
    for (let index = 0; index <= copy.length; index++) {
      await page.keyboard.press("Tab");
      expect(await focused(actions.nth(index))).toBe(true);
    }
    await capture("menu");
    await page.keyboard.press("Enter");
    const popup = worker
      ? page.getByRole("dialog")
      : page.frameLocator('iframe[title="reportPopup"]');
    const heading = popup.getByRole("heading", { name: "Report this comment?", exact: true });
    await heading.waitFor({ timeout: 3000 });
    await capture("confirm");
    expect(writes).toHaveLength(0);
    const submit = popup.getByRole("button", { name: "Report", exact: true });
    await submit.click();
    await expect
      .poll(() => popup.getByRole("button").first().innerText(), { timeout: 3000 })
      .toBe("Sent");
    await capture("sent");
    await heading.waitFor({ state: "hidden", timeout: 4000 });
    expect(writes).toHaveLength(1);
    expect(writes[0].url()).toBe(new URL(endpoint + "report/", page.url()).href);
    await checkReport(writes[0]);
    const after = await reportQueue(staff);
    expect(after).toHaveLength(before.length + 1);
    expect(after).toEqual(
      expect.arrayContaining([
        ...before,
        expect.objectContaining({
          id: child,
          parent_id: id,
          status: "published",
          html: initialRoutes.body,
          count: expect.objectContaining({ reports: 1 }),
        }),
      ]),
    );
    await open(true);
    await capture("reported");
    expect(await support.getAttribute("href")).toBe(href);
    const restored = await staff.request.post(permission + "enable/", { data: {} });
    expect((await json(restored, 200, "Restore commenting")).members[0]).toMatchObject({
      id: authorId,
      can_comment: true,
    });
    await enabled("restored");
    page.off("request", observe);
    expect(writes).toHaveLength(1);
    expect(await reportQueue(staff)).toEqual(after);
    expect((await api.delete(like)).status()).toBe(204);
    expect((await api.post(like)).status()).toBe(204);
    await checkPublic();
  });
});
