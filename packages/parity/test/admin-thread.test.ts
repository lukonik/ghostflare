import type { Locator } from "playwright";
import { expect, test } from "vitest";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import { adminComments, authorName, json, readerName } from "../comment-fixture";
import { initialRoutes } from "../discussion-fixture";
import { fixture } from "../fixture";
import { worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

test("The owner opens the direct reply thread of a reported answer", async () => {
  await withReplyReaders(2917, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();

    const {
      id,
      child,
      response,
      width,
      title,
      listURL,
      href,
      read,
      rows,
      row,
      answerThread,
      verifyAccess,
      verifyUnchanged,
    } = await adminThreads(staff, author, reader, authorId, guest);
    const { paths, selected, replies } = answerThread;
    // With no allowed relations left, Ghost restores its default Admin includes.
    const detail = adminComments + child + "/";
    const defaults = await read(detail);
    expect(defaults.comments[0].count.reports).toBe(1);
    for (const include of ["count.reports", "replies.count.reports"]) {
      expect(await read(detail + "?include=" + include)).toEqual(defaults);
    }

    await verifyAccess(answerThread);
    const { requests, stop } = watchComments(staff);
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

    await verifyUnchanged();
    stop();
  });
});
