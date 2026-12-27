import type { Locator } from "playwright";
import { expect, test } from "vitest";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import { worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";

test("Follow the answer and return to its question inside the Admin thread panel", async () => {
  await withReplyReaders(2921, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const {
      id,
      child,
      width,
      row,
      rows,
      listURL,
      href,
      panel,
      close,
      questionThread,
      answerThread,
      verifyPanel,
      verifyReads,
      verifyAccess,
      verifyUnchanged,
    } = await adminThreads(staff, author, reader, authorId, guest);
    await verifyAccess(questionThread);
    await verifyAccess(answerThread);
    const { requests, stop } = watchComments(staff);
    const entry = row.getByTestId("replied-to-link");
    const flag = row.getByRole("button", { name: "1", exact: true });
    const answer = panel.getByTestId("comment-thread-row-" + child);
    const replies = answer.getByTestId("replies-metric");
    const parent = answer.getByTestId("replied-to-link");
    const press = (key: string) => staff.keyboard.press(key);
    const focus = (item: Locator) =>
      expect.poll(() => item.evaluate((node) => node === document.activeElement)).toBe(true);
    const capture = async (scene: string) => {
      if (!changed)
        await staff.screenshot({
          animations: "disabled",
          path: "test-results/admin-panel/" + [target, scene, width].join("-") + ".png",
        });
    };

    async function selected(name: "question" | "answer", focused: Locator, reads = 4) {
      await verifyPanel(name);
      await focus(focused);
      expect(requests).toHaveLength(reads);
    }
    async function dismissed() {
      await panel.waitFor({ state: "hidden" });
      await focus(staff.locator("body"));
      expect(staff.url()).toBe(listURL);
      expect(await rows.count()).toBe(3);
      expect(await flag.innerText()).toBe("1");
      expect(await entry.getAttribute("href")).toBe(href(id));
      expect(requests).toHaveLength(4);
    }
    async function keyboardLink(link: Locator) {
      await press("Tab");
      await focus(link);
      expect(
        await link.evaluate((node) => {
          const { outlineStyle, outlineWidth } = getComputedStyle(node);
          return [outlineStyle, outlineWidth];
        }),
        "Keyboard outline on " + (await link.getAttribute("data-testid")),
      ).toEqual(["auto", "1px"]);
    }

    await entry.click();
    await selected("question", close, 2);
    await verifyReads("question", requests);
    expect(await replies.innerText()).toBe("1");
    await replies.hover();
    await staff.getByRole("tooltip", { name: "View replies", exact: true }).waitFor();
    await capture("count-hover");
    const forward = await replies.getAttribute("href");
    expect.soft(changed ? href(id) : forward, "Answer link at " + width).toBe(href(child));
    await replies.click();
    await selected("answer", panel);
    await verifyReads("answer", requests);
    const color = () => parent.evaluate((n) => getComputedStyle(n).color);
    const muted = await color();
    await parent.hover();
    await expect.poll(color).not.toBe(muted);
    await capture("parent-hover");
    const reverse = await parent.getAttribute("href");
    expect.soft(changed ? href(child) : reverse, "Question link at " + width).toBe(href(id));
    await parent.click();
    await selected("question", panel);
    await capture("returned");

    // Both in-panel links push history. Back retraces them before leaving the panel.
    await staff.goBack();
    await selected("answer", panel);
    await capture("back-answer");
    await staff.goBack();
    await selected("question", panel);
    await staff.goBack();
    await dismissed();

    await staff.mouse.move(1, 1);
    await entry.press("Enter");
    await selected("question", close);
    // From Close, pass the question's Hide, reply count and menu, both article links and Hide.
    for (let i = 0; i < 6; i++) await press("Tab");
    await keyboardLink(replies);
    await staff.getByRole("tooltip", { name: "View replies", exact: true }).waitFor();
    await capture("count-keyboard");
    await press("Enter");
    await selected("answer", panel);
    await press("Tab");
    await focus(close);
    await keyboardLink(parent);
    await capture("parent-keyboard");
    await press("Enter");
    await selected("question", panel);
    await capture("keyboard-return");
    await press("Escape");
    await dismissed();

    // Escape replaces only the current entry. Back reopens the preceding answer.
    await staff.goBack();
    await selected("answer", close);
    await capture("reopened");
    await close.click();
    await dismissed();
    await capture("closed");
    await verifyUnchanged();
    expect(requests).toHaveLength(4);
    stop();
  });
});
