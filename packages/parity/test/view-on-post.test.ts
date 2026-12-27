import type { Locator, Page, Request } from "playwright";
import { expect, test } from "vitest";
import { adminThreads, watchComments } from "../admin-thread-fixture";
import { loadLocalComments, membersComments, readerEmail, thread } from "../comment-fixture";
import { checkLanding, rowActions } from "../comment-links";
import { initialRoutes } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const focus = (item: Locator) =>
  expect.poll(() => item.evaluate((node) => node === document.activeElement)).toBe(true);

async function checkReader(page: Page, owner: boolean) {
  const root = thread(page);
  await identity(page, false);
  expect(await root.getByTestId("count").innerText()).toBe("3 comments");
  expect(await root.getByTestId("signup-button").innerText()).toBe("Sign up now");
  expect(await root.getByTestId("main-form").count()).toBe(0);
  expect(await root.getByTestId("comment-content").allInnerTexts()).toEqual([
    "Which pier?",
    initialRoutes.text,
    "Thank you.",
  ]);
  const rows = root.getByTestId("animated-comment");
  const controls = ["like-button", "dislike-button", "reply-button"];
  if (owner) controls.push("more-button");
  await expect
    .poll(() => rowActions(rows), { message: "Actions after staff lookup" })
    .toEqual([controls, controls, controls]);
  const discussion = (await rows.allInnerTexts()).join("\n");
  for (const email of [fixture.email, readerEmail]) expect(discussion).not.toContain(email);
}

test("View each reply on Source from the Admin thread without a reader sign-in", async () => {
  await withReplyReaders(2923, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const {
      child,
      response,
      width,
      title,
      row,
      panel,
      close,
      answerThread,
      listURL,
      verifyAccess,
      verifyPanel,
      verifyReads,
      verifyUnchanged,
    } = await adminThreads(staff, author, reader, authorId, guest);
    const context = staff.context();
    // The staff page persists across widths. Its new tabs need the same local client as the readers.
    if (width === 1280) await loadLocalComments(context, bundle);
    await verifyAccess(answerThread);
    await identity(staff, false);
    const writes: string[] = [];
    function watchWrites(req: Request) {
      const { pathname } = new URL(req.url());
      if (
        req.method() !== "GET" &&
        (pathname.startsWith(admin) || pathname.startsWith(membersComments))
      )
        writes.push(pathname);
    }
    context.on("request", watchWrites);
    const { requests, stop } = watchComments(staff);
    await row.getByTestId("replies-metric").click();
    await verifyPanel("answer");
    await focus(close);
    await verifyReads("answer", requests);
    const articleURL = answerThread.selected.comments[0].post.url;
    const triggers = panel.getByRole("button", { name: "Comment actions" });
    const press = (key: string) => staff.keyboard.press(key);
    const items = staff.getByRole("menuitem");

    async function follow(name: "answer" | "response", mode: "keyboard" | "pointer") {
      const answer = name === "answer";
      const keyboard = mode === "keyboard";
      const key = answer ? child : response.id;
      const link = articleURL + "#ghost-comments-" + key;
      const trigger = triggers.nth(answer ? 0 : 1);
      const capture = async (scene: string, page: Page = staff) => {
        if (!changed)
          await page.screenshot({
            animations: page === staff ? "disabled" : "allow",
            path:
              "test-results/view-on-post/" + [target, name, mode, scene, width].join("-") + ".png",
          });
      };
      if (keyboard) {
        await staff.mouse.move(1, 1);
        // From Close pass the parent, two links, Hide and the count. On return pass Hide.
        for (let i = 0; i < (answer ? 6 : 2); i++) await press("Tab");
        await focus(trigger);
        await press("Enter");
      } else await trigger.click();
      await expect
        .poll(() => items.allInnerTexts())
        .toEqual(["View on post", "View member", "Disable commenting"]);
      const view = items.first();
      if (keyboard) await focus(view);
      else await view.hover();
      const menu = staff.getByRole("menu");
      await expect
        .poll(() => menu.boundingBox())
        .toMatchObject({
          x: width === 390 ? (answer ? 155 : 187) : answer ? 1103 : 973,
          y: width === 390 ? (answer ? 376 : 571) : answer ? 288 : 459,
          width: 177.15625,
          height: 104.5,
        });
      await capture("menu");
      expect(await view.getAttribute("href")).toBe(link);
      expect(await view.getAttribute("target")).toBe("_blank");
      expect(await view.getAttribute("rel")).toBe("noopener noreferrer");
      const [documentResponse, article] = await Promise.all([
        context.waitForEvent("response", {
          predicate: (res) => res.request().isNavigationRequest() && res.url() === articleURL,
          timeout: 10000,
        }),
        context.waitForEvent("page", { timeout: 10000 }),
        keyboard ? press("Enter") : view.click(),
      ]);
      try {
        await article.setViewportSize(staff.viewportSize()!);
        await article.bringToFront();
        expect(documentResponse.status()).toBe(200);
        expect(context.pages()).toHaveLength(2);
        const root = thread(article);
        const bodies = root.getByTestId("comment-content");
        const marks = bodies.locator("mark");
        const paragraph = bodies.nth(answer ? 1 : 2);
        await marks.first().waitFor({ timeout: 8000 });
        await checkLanding(article, paragraph);
        expect(await marks.allInnerTexts()).toEqual([answer ? initialRoutes.text : "Thank you."]);
        const address = new URL(article.url());
        if (changed) address.hash = "ghost-comments-" + (answer ? response.id : child);
        expect.soft(address.href, [name, mode, "fragment at", width].join(" ")).toBe(link);
        await capture("article", article);
        expect(await article.evaluate(() => [window.opener === null, document.referrer])).toEqual([
          true,
          "",
        ]);
        expect(await article.getByRole("heading", { name: title, exact: true }).isVisible()).toBe(
          true,
        );
        expect(await article.locator(".gh-content").innerText()).toContain(fixture.body);
        await marks.first().waitFor({ state: "hidden", timeout: 5000 });
        expect(await marks.count()).toBe(0);
        expect(article.url()).toBe(link);
        await checkReader(article, true);
        await capture("settled", article);
        await root
          .getByTestId("more-button")
          .nth(answer ? 1 : 2)
          .locator("button")
          .click();
        const actions = root.getByTestId("comment-context-menu-inner");
        await expect
          .poll(() => actions.innerText())
          .toBe((target === "packaged" ? "" : "Copy link\n") + "View in admin\nHide comment");
        expect(await actions.getByRole("link").getAttribute("href")).toBe(
          new URL("/ghost/#/comments/?id=is:" + key, articleURL).href,
        );
        // The Worker can restore a leaf in place. Moderating a parent is a separate comparison.
        expect(await actions.getByRole("button", { name: "Hide comment" }).isDisabled()).toBe(
          worker && answer,
        );
        await capture("access", article);
      } finally {
        await article.close();
      }
      await staff.bringToFront();
      await items.first().waitFor({ state: "hidden" });
      await focus(trigger);
      await verifyPanel("answer");
      expect(requests).toHaveLength(2);
      await capture("return");
    }

    await follow("answer", "keyboard");
    await follow("response", "keyboard");
    await follow("answer", "pointer");
    await follow("response", "pointer");
    await close.click();
    await panel.waitFor({ state: "hidden" });
    expect(staff.url()).toBe(listURL);
    expect(await row.getByRole("button", { name: "1", exact: true }).innerText()).toBe("1");
    expect(writes).toEqual([]);
    context.off("request", watchWrites);
    stop();

    await loadLocalComments(guest, bundle);
    await guest.setViewportSize(staff.viewportSize()!);
    await guest.goto(articleURL + "#ghost-comments-" + child);
    const highlight = thread(guest).locator("mark");
    await highlight.waitFor();
    await highlight.waitFor({ state: "hidden", timeout: 5000 });
    await checkReader(guest, false);
    await verifyUnchanged();
  });
});
