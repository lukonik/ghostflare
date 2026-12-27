import type { Page, Locator, Request } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  json,
  loadLocalComments,
  membersComments,
  readerName,
  reply,
  thread,
} from "../comment-fixture";
import { initialRoutes, seedDiscussion } from "../discussion-fixture";
import { worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const packaged = !worker && !bundle;
const target = worker ? "worker" : packaged ? "packaged" : "ghost";

async function queue(staff: Page) {
  const response = await staff.request.get(adminComments, {
    params: { filter: "count.reports:>0" },
  });
  return (await json(response, 200, "Read the staff report queue")).comments;
}

for (const subject of ["question", "answer"] as const) {
  test("Report another subscriber’s " + subject, async () => {
    const answer = subject === "answer";
    await withReplyReaders(answer ? 2909 : 2907, async (staff, author, reader, _id, openViewer) => {
      const page = answer ? author : reader;
      const writer = answer ? reader : author;
      const guest = await openViewer();
      await loadLocalComments(guest, bundle);
      const { width, height } = page.viewportSize()!;
      const phone = width === 390;
      await guest.setViewportSize({ width, height });
      const question = answer ? "<p>Which pier?</p>" : initialRoutes.body;
      const response = answer ? initialRoutes.body : "<p>" + reply + "</p>";
      const { path, postId, id, child } = await seedDiscussion(
        staff,
        author,
        reader,
        width,
        question,
        response,
      );
      const targetId = answer ? child : id;
      const nested = { parent_id: id, in_reply_to_id: child, html: "<p>Thank you.</p>" };
      const last = answer
        ? (
            await json(
              await author.request.post(membersComments, {
                data: { comments: [{ post_id: postId, ...nested }] },
              }),
              201,
              "Respond to the linked answer",
            )
          ).comments[0].id
        : null;
      const row = (viewer: Page) =>
        thread(viewer)
          .getByTestId("animated-comment")
          .nth(answer ? 1 : 0);
      const more = (viewer: Page) =>
        row(viewer).getByTestId("more-button").first().getByRole("button").first();
      const menu = (viewer: Page) => row(viewer).getByTestId("comment-context-menu-inner");
      async function capture(viewer: Page, scene: string) {
        if (!changed)
          await viewer.screenshot({
            animations: "disabled",
            path:
              "test-results/report-comment/" + [target, subject, scene, width].join("-") + ".png",
          });
      }
      const texts = answer
        ? ["Which pier?", initialRoutes.text, "Thank you."]
        : [initialRoutes.text, reply];
      const viewers = [writer, guest, page];
      const center = (viewer: Page) =>
        viewer.locator(".gh-comments").evaluate((n) => n.scrollIntoView({ block: "center" }));
      async function checkThread(viewer: Page) {
        const root = thread(viewer);
        await expect.poll(() => root.getByTestId("comment-content").allInnerTexts()).toEqual(texts);
        expect(await root.getByTestId("count").innerText()).toBe(texts.length + " comments");
        const links = row(viewer).getByTestId("comment-content").first().locator("a");
        expect(
          await links.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href"))),
        ).toEqual(["/maps/", "/updates/"]);
        expect(await root.getByTestId("more-button").count()).toBe(
          viewer === guest ? 0 : texts.length,
        );
        expect(await root.getByRole("button", { name: /^Report/ }).count()).toBe(0);
        expect(new URL(viewer.url()).href).toBe(new URL(path, viewer.url()).href);
      }
      async function checkPublic() {
        const result = await json(
          await guest.request.get(membersComments + "post/" + postId + "/"),
          200,
          "Read published messages",
        );
        const published = { status: "published", edited_at: null };
        const byAuthor = { ...published, member: { name: authorName } };
        expect(result.comments).toMatchObject([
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
                member: { name: readerName },
                html: response,
              },
              ...(answer ? [{ ...byAuthor, ...nested, id: last }] : []),
            ],
          },
        ]);
      }
      const writes: Request[] = [];
      function observe(request: Request) {
        if (
          request.method() !== "GET" &&
          new URL(request.url()).pathname.startsWith(membersComments)
        )
          writes.push(request);
      }
      for (const viewer of viewers) {
        viewer.on("request", observe);
        await viewer.goto(path);
        await checkThread(viewer);
        await center(viewer);
      }
      await checkPublic();
      await capture(guest, "guest");
      await more(writer).click();
      const actions = (viewer: Page) => menu(viewer).getByRole("button");
      const copy = packaged ? [] : ["Copy link"];
      await expect.poll(() => actions(writer).allInnerTexts()).toEqual([...copy, "Edit", "Delete"]);
      await capture(writer, "writer");
      await writer.keyboard.press("Escape");
      await menu(writer).waitFor({ state: "hidden" });
      await page.bringToFront();
      const before = await queue(staff);
      expect(before).toHaveLength(phone ? 1 : 0);
      expect(before).not.toContainEqual(expect.objectContaining({ id: targetId }));
      const label = phone ? "Report" : "Report comment";
      const command = menu(page).getByRole("button", { name: label, exact: true });
      const popup = worker
        ? page.getByRole("dialog")
        : page.frameLocator('iframe[title="reportPopup"]');
      const heading = popup.getByRole("heading", { name: "Report this comment?", exact: true });
      const buttons = popup.getByRole("button");
      const submit = buttons.first();
      const cancel = buttons.nth(1);
      const close = buttons.last();
      const focused = (item: Locator) => item.evaluate((el) => el === document.activeElement);
      async function checkPopup() {
        await menu(page).waitFor({ state: "hidden" });
        await heading.waitFor({ timeout: 3000 });
        await popup
          .getByText("Your request will be sent to the owner of this site.", { exact: true })
          .waitFor();
        expect(await buttons.allInnerTexts()).toEqual(["Report", "Cancel", ""]);
        expect(await row(page).evaluate(() => document.activeElement === document.body)).toBe(true);
        expect(await focused(submit)).toBe(false);
        expect(await focused(cancel)).toBe(false);
        expect(await focused(close)).toBe(false);
        await expect
          .poll(() => submit.boundingBox().then((box) => box?.y))
          .toBe(phone ? 712 : 157.5);
        expect(await submit.boundingBox()).toMatchObject({ x: phone ? 28 : 422, height: 44 });
        expect(await cancel.boundingBox()).toMatchObject({ y: phone ? 772 : 157.5, height: 44 });
        expect(await close.boundingBox()).toEqual({
          x: phone ? 346 : 838,
          y: phone ? 20 : 68,
          width: 20,
          height: 20,
        });
        expect(await submit.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
          "rgb(220, 38, 38)",
        );
      }
      async function dismissed() {
        await heading.waitFor({ state: "hidden", timeout: 4000 });
        await expect
          .poll(() => page.evaluate(() => document.activeElement === document.body))
          .toBe(true);
        expect(await menu(page).count()).toBe(0);
        await checkThread(page);
      }
      async function reopen() {
        await more(page).click();
        await command.click();
        await checkPopup();
      }
      await row(page).getByTestId("reply-button").first().focus();
      await page.keyboard.press("Tab");
      expect(await focused(more(page))).toBe(true);
      await page.keyboard.press("Space");
      await expect.poll(() => actions(page).allInnerTexts()).toEqual([...copy, label]);
      expect(await focused(more(page))).toBe(true);
      if (!packaged) {
        await page.keyboard.press("Tab");
        expect(await focused(actions(page).first())).toBe(true);
      }
      await page.keyboard.press("Tab");
      expect(await focused(command)).toBe(true);
      await capture(page, "menu");
      await page.keyboard.press("Enter");
      await checkPopup();
      await capture(page, "opened");
      // The next tab stop is still in the thread. Reach Report using only the keyboard.
      await page.keyboard.press("Tab");
      expect(await row(page).evaluate(() => document.activeElement?.tagName)).toBe("A");
      for (let i = 0; i < 15 && !(await focused(submit)); i++) await page.keyboard.press("Tab");
      expect(await focused(submit)).toBe(true);
      await page.keyboard.press("Tab");
      expect(await focused(cancel)).toBe(true);
      await capture(page, "cancel");
      await page.keyboard.press("Enter");
      await dismissed();
      await center(page);
      await capture(page, "cancelled");
      await reopen();
      await close.click();
      await dismissed();
      expect(writes).toHaveLength(0);
      expect(await queue(staff)).toEqual(before);
      await checkPublic();
      await reopen();
      await capture(page, "reopened");
      await submit.click();
      await expect.poll(() => submit.innerText()).toBe("Sending");
      expect(await focused(submit)).toBe(true);
      expect(await submit.locator("svg:visible").count()).toBe(1);
      expect(writes).toHaveLength(0);
      await capture(page, "sending");
      await expect.poll(() => submit.innerText(), { timeout: 3000 }).toBe("Sent");
      expect(await focused(submit)).toBe(true);
      expect(await submit.locator("svg:visible").count()).toBe(1);
      await expect
        .poll(() => submit.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe("rgb(22, 163, 74)");
      await capture(page, "sent");
      await expect.poll(() => writes.length).toBe(1);
      const [request] = writes;
      expect(request.method()).toBe("POST");
      expect(request.postData()).toBeNull();
      expect(request.headers()["content-type"]).toBe("application/json");
      const sent = await request.response();
      expect(sent?.status()).toBe(204);
      expect((await sent!.body()).length).toBe(0);
      const endpoint = (key: string) =>
        new URL(membersComments + key + "/report/", page.url()).href;
      expect
        .soft(
          changed ? endpoint(answer ? id : child) : request.url(),
          "Report only the selected " + subject + " at " + width,
        )
        .toBe(endpoint(targetId));
      await dismissed();
      expect(await page.getByText("Comment reported.", { exact: true }).count()).toBe(0);
      await capture(page, "dismissed");
      const reports = await queue(staff);
      expect(reports).toHaveLength(before.length + 1);
      expect(reports).toEqual(
        expect.arrayContaining([
          ...before,
          expect.objectContaining({
            id: targetId,
            parent_id: answer ? id : null,
            status: "published",
            html: initialRoutes.body,
            count: expect.objectContaining({ reports: 1 }),
          }),
        ]),
      );
      await checkPublic();
      for (const viewer of viewers) {
        await viewer.reload();
        await checkThread(viewer);
        await center(viewer);
        await capture(
          viewer,
          viewer === page ? "reload" : viewer === guest ? "guest-reload" : "writer-reload",
        );
        viewer.off("request", observe);
      }
      expect(writes).toHaveLength(1);
    });
  });
}
