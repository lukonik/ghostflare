import type { Locator } from "playwright";
import { expect, test } from "vitest";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import { adminComments, authorName, json, readerName } from "../comment-fixture";
import { initialRoutes } from "../discussion-fixture";
import { worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

test("Follow the question and answer snippets from the Admin Comments list", async () => {
  await withReplyReaders(2919, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const { requests, stop } = watchComments(staff);
    const {
      id,
      child,
      width,
      rows,
      row,
      title,
      listURL,
      href,
      questionThread,
      answerThread,
      listing,
      verifyAccess,
      panel,
      close,
      verifyPanel,
      verifyReads,
      verifyUnchanged,
    } = await adminThreads(staff, author, reader, authorId, guest);
    const flag = row.getByRole("button", { name: "1", exact: true });
    const focus = (item: Locator) =>
      expect.poll(() => item.evaluate((n) => n === document.activeElement)).toBe(true);
    const capture = async (scene: string) => {
      if (!changed)
        await staff.screenshot({
          animations: "disabled",
          path: "test-results/admin-context/" + [target, scene, width].join("-") + ".png",
        });
    };
    const press = (key: string) => staff.keyboard.press(key);
    // Inspect the flat results independent of the dashboard date filter and page size.
    expect(requests).toHaveLength(1);
    const [browse] = requests;
    expect(browse.method()).toBe("GET");
    const url = new URL(browse.url());
    expect(url.pathname).toBe(adminComments);
    expect(url.searchParams.get("order")).toBe("created_at desc");
    expect(url.searchParams.get("include")).toBe(
      "member,post,count.replies,count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to",
    );
    const page = await json((await browse.response())!, 200, "List reply context");
    expect(
      page.comments.filter((c: { post: { title: string } }) => c.post.title === title),
    ).toEqual(listing);
    expect(await rows.count()).toBe(3);
    expect(await rows.getByTestId("replied-to-link").count()).toBe(2);
    expect(await flag.innerText()).toBe("1");
    await staff.evaluate(() => document.fonts.ready.then(() => true));
    for (const name of [readerName, authorName]) {
      const labels = rows.getByText(name, { exact: true });
      expect(await labels.count()).toBe(name === authorName ? 2 : 1);
      expect(
        await labels.evaluateAll((nodes) =>
          nodes.every((n) => n.clientWidth > 0 && n.scrollWidth <= n.clientWidth),
        ),
        "Full name for " + name,
      ).toBe(true);
    }
    await capture("list");

    for (const [index, entry] of (
      [
        {
          source: row,
          name: "question",
          text: "Which pier?",
          key: id,
          thread: questionThread,
        },
        {
          source: rows.filter({ hasText: "Thank you." }),
          name: "answer",
          text: initialRoutes.text,
          key: child,
          thread: answerThread,
        },
      ] as const
    ).entries()) {
      const { source, name, text, key, thread } = entry;
      const link = source.getByTestId("replied-to-link");
      const question = name === "question";
      expect(await link.innerText()).toBe(text);
      expect(await link.getAttribute("href")).toBe(href(key));
      expect(
        await link.evaluate((node) => {
          const container = node.parentElement!;
          const css = getComputedStyle(node);
          return {
            text: container.innerText,
            clamp: getComputedStyle(container).webkitLineClamp,
            clipped: container.scrollHeight > container.clientHeight,
            height: container.getBoundingClientRect().height,
            width: container.clientWidth,
            font: css.fontSize,
            decoration: css.textDecorationLine,
          };
        }),
      ).toEqual({
        text: "Replied to:\u00a0" + text,
        clamp: "1",
        clipped: !question,
        height: 19.5,
        width: width === 390 ? 314 : 244,
        font: "13px",
        decoration: "none",
      });
      await verifyAccess(thread);
      const count = 1 + 2 * (index + 1);
      async function opened() {
        await focus(close);
        await verifyPanel(name);
        expect(requests).toHaveLength(count);
      }
      async function closed() {
        await panel.waitFor({ state: "hidden" });
        await focus(staff.locator("body"));
        expect(staff.url()).toBe(listURL);
        expect(await flag.innerText()).toBe("1");
        expect(await link.getAttribute("href")).toBe(href(key));
        expect(requests).toHaveLength(count);
      }

      const color = () => link.evaluate((n) => getComputedStyle(n).color);
      const muted = await color();
      await link.hover();
      await expect.poll(color).not.toBe(muted);
      await capture(name + "-hover");
      await link.click();
      await opened();
      await capture(name + "-open");
      const selectedId = await verifyReads(name, requests);
      expect
        .soft(changed ? (question ? child : id) : selectedId, "Selected " + name + " at " + width)
        .toBe(key);
      await close.click();
      await closed();
      await staff.mouse.move(1, 1);
      await source.getByRole("button", { name: "Hide", exact: true }).focus();
      if (question) {
        for (const path of ["/updates/", "/maps/"]) {
          await press("Shift+Tab");
          await focus(source.locator('a[href="' + path + '"]'));
        }
      }
      await press("Shift+Tab");
      await focus(link);
      expect(await link.evaluate((n) => getComputedStyle(n).outlineStyle)).not.toBe("none");
      await capture(name + "-keyboard");
      await press("Enter");
      await opened();
      await staff.goBack();
      await closed();
    }
    await capture("back");
    await verifyUnchanged();
    expect(requests).toHaveLength(5);
    stop();
  });
});
