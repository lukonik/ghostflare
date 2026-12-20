import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  checkMode,
  json,
  membersComments,
  opener,
  postPath,
  readerEmail,
  readerName,
  reply,
  setMode,
  settings,
  setupDiscussion,
  signInReader,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const capture = process.env.PARITY_COMMENT_SCREENSHOTS === "1";
const frame = 'iframe[title="comments-frame"]';
const commentsScript = "https://cdn.jsdelivr.net/ghost/comments-ui@~1.6/umd/comments-ui.min.js";

async function prepareBrowser(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  if (worker) return;
  // Fulfill these requests from local fixtures. Other external resources remain blocked.
  await page.route(commentsScript, (route) =>
    route.fulfill({
      path: fileURLToPath(import.meta.resolve("@tryghost/comments-ui/umd/comments-ui.min.js")),
      contentType: "application/javascript",
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.route("https://fonts.bunny.net/css**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
}

async function screenshot(page: Page, scene: string, scrollTo: Locator) {
  if (!capture || changed) return;
  await scrollTo.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/comments/${worker ? "worker" : "ghost"}-${scene}-1280.png`,
    animations: "disabled",
  });
}

function thread(page: Page) {
  return worker ? page.locator("#comments") : page.frameLocator(frame);
}

async function openDiscussion(page: Page) {
  await page.goto(postPath, { waitUntil: "domcontentloaded" });
  await (worker ? page.locator("#comments") : thread(page).getByTestId("content-box")).waitFor({
    state: "visible",
  });
  return thread(page);
}

async function setBrowserMode(staff: Page, value: "all" | "paid" | "off", label: string) {
  const access = staff.getByTestId("access");
  const choice = access.getByRole("combobox", { name: "Who can comment on posts?" });
  if (worker) {
    await choice.selectOption(value);
  } else {
    await choice.click();
    await staff.getByRole("option", { name: new RegExp("^" + label) }).click();
  }
  const [response] = await Promise.all([
    staff.waitForResponse(
      (res) => new URL(res.url()).pathname === settings && res.request().method() === "PUT",
    ),
    access.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  await checkMode(response, value);
  await checkMode(await staff.request.get(settings), value);
}

function clickWrite(page: Page, button: Locator, endpoint: string, method: string) {
  return Promise.all([
    page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname.replace(/\/$/, "") === endpoint.replace(/\/$/, "") &&
        res.request().method() === method,
    ),
    button.click(),
  ]).then(([response]) => response);
}

test("Readers discuss a post and staff hide and restore it from Admin", async () => {
  await withMemberPublication(
    async ({ page: staff, password, origin, openViewer, mailUrl }) => {
      const postId = await setupDiscussion(staff, origin, password);
      const [anonymous, author, reader] = await Promise.all([
        openViewer(),
        openViewer(),
        openViewer(),
      ]);
      await Promise.all([staff, anonymous, author, reader].map(prepareBrowser));
      const authorId = await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
      await setMode(staff, "off");
      await anonymous.goto(postPath, { waitUntil: "domcontentloaded" });
      expect(
        await anonymous.locator(worker ? "#comments" : "script[data-ghost-comments]").count(),
        "Discussion is absent when commenting is off",
      ).toBe(0);

      await staff.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
      await setBrowserMode(staff, "all", "All members");
      await screenshot(staff, "settings", staff.getByTestId("access"));
      const publicThread = await openDiscussion(anonymous);
      await publicThread
        .getByText(/sign in/i)
        .first()
        .waitFor({ state: "visible" });
      expect(
        await publicThread.getByTestId("main-form").count(),
        "Anonymous reader has no composer",
      ).toBe(0);

      const authorThread = await openDiscussion(author);
      const form = authorThread.getByTestId("main-form");
      await form.getByTestId("editor").fill(opener);
      const created = await clickWrite(
        author,
        form.getByTestId("submit-form-button"),
        membersComments,
        "POST",
      );
      const [root] = (await json(created, 201, "Submit a comment from the Source article"))
        .comments;
      await authorThread.getByText(opener, { exact: true }).waitFor();
      const readerThread = await openDiscussion(reader);
      const rootText = readerThread.getByText(opener, { exact: true });
      await rootText.waitFor();
      const more = readerThread
        .getByTestId("animated-comment")
        .filter({ hasText: opener })
        .getByTestId("more-button");
      if (!worker) await more.click();
      for (const name of ["Edit", "Delete", "Hide"]) {
        expect(
          await readerThread.getByRole("button", { name, exact: true }).count(),
          `Other member has no ${name} action`,
        ).toBe(0);
      }
      if (!worker) await more.click();
      await readerThread.getByRole("button", { name: "Reply", exact: true }).click();
      const replyForm = worker
        ? readerThread.getByRole("textbox", { name: "Reply", exact: true })
        : readerThread.getByTestId("reply-form").getByTestId("editor");
      await replyForm.fill(reply);
      const sent = await clickWrite(
        reader,
        readerThread.getByRole("button", { name: "Add reply", exact: true }),
        membersComments,
        "POST",
      );
      const [child] = (await json(sent, 201, "Submit a reply from the Source article")).comments;
      expect(child.parent_id).toBe(root.id);
      await readerThread.getByText(reply, { exact: true }).waitFor();

      const before = await openDiscussion(anonymous);
      for (const text of [opener, reply]) await before.getByText(text, { exact: true }).waitFor();
      const section = anonymous.locator(worker ? "#comments" : frame);
      await screenshot(anonymous, "thread", section);
      await staff.goto("/ghost/#/comments", { waitUntil: "domcontentloaded" });
      await staff.getByTestId("comments-list").waitFor();
      const row = staff.getByTestId("comment-list-row").filter({
        has: staff.getByText(opener, { exact: true }),
        hasNot: staff.getByText(reply, { exact: true }),
      });
      const endpoint = adminComments + root.id + "/";
      const hide = row.getByRole("button", { name: "Hide", exact: true });
      const show = row.getByRole("button", { name: "Show", exact: true });
      const hidden = await clickWrite(staff, hide, endpoint, "PUT");
      expect((await json(hidden, 200, "Hide from the moderation queue")).comments[0]).toMatchObject(
        { id: root.id, status: "hidden" },
      );
      await show.waitFor();
      await screenshot(staff, "moderation", staff.getByTestId("comments-list"));
      for (const viewer of [anonymous, author, anonymous]) {
        const visible = await openDiscussion(viewer);
        await visible.getByText(reply, { exact: true }).waitFor();
        await visible.getByText(opener, { exact: true }).waitFor({ state: "hidden" });
        const tombstone = visible.getByText(/comment (?:has been |was )?hidden/i);
        await tombstone.waitFor();
        const redacted = await tombstone.textContent();
        expect(
          changed ? opener : redacted,
          "Hidden comment is replaced by a moderation placeholder",
        ).toMatch(/comment (?:has been |was )?hidden/i);
      }
      await screenshot(anonymous, "hidden-thread", section);
      const restored = await clickWrite(staff, show, endpoint, "PUT");
      expect(
        (await json(restored, 200, "Restore from the moderation queue")).comments[0],
      ).toMatchObject({ id: root.id, status: "published" });
      for (const viewer of [anonymous, reader]) {
        const visible = await openDiscussion(viewer);
        for (const text of [opener, reply])
          await visible.getByText(text, { exact: true }).waitFor();
      }

      const menu = worker ? row.locator("summary") : row.getByRole("button").last();
      const command = (name: string) =>
        worker
          ? row.getByRole("button", { name, exact: true })
          : staff.getByRole("menuitem", { name, exact: true });
      const permission = "/ghost/api/admin/members/" + authorId + "/commenting/";
      const like = membersComments + root.id + "/like/";
      expect((await reader.request.post(like)).status()).toBe(204);
      await menu.click();
      await command("Disable commenting").click();
      const dialog = staff.getByRole("dialog", { name: "Disable comments" });
      const disable = await clickWrite(
        staff,
        dialog.getByRole("button", { name: "Disable comments" }),
        permission + "disable/",
        "POST",
      );
      expect(
        (await json(disable, 200, "Disable commenting from Admin")).members[0].can_comment,
      ).toBe(false);
      const restricted = await openDiscussion(author);
      await restricted.getByTestId("commenting-disabled-box").waitFor();
      await restricted.getByText(opener, { exact: true }).waitFor();
      expect(await restricted.getByTestId("main-form").count()).toBe(0);
      expect(await restricted.getByTestId("like-button").count()).toBe(0);
      await restricted.getByTestId("like-count").filter({ hasText: "1" }).waitFor();
      await screenshot(author, "suspended", author.locator(worker ? "#comments" : frame));
      await menu.click();
      const enable = await clickWrite(
        staff,
        command("Enable commenting"),
        permission + "enable/",
        "POST",
      );
      expect((await json(enable, 200, "Restore posting rights")).members[0].can_comment).toBe(true);
      await (await openDiscussion(author)).getByTestId("main-form").waitFor();
      expect((await reader.request.delete(like)).status()).toBe(204);

      await staff.goto("/ghost/#/settings", { waitUntil: "domcontentloaded" });
      await setBrowserMode(staff, "paid", "Paid-members only");
      const paid = await openDiscussion(author);
      await paid.getByText(opener, { exact: true }).waitFor();
      expect(
        await paid.getByTestId("main-form").count(),
        "Free member can read but cannot comment in paid mode",
      ).toBe(0);
      // Exercise Source's own permalink loader when the linked reply is off page one.
      if (worker) {
        await setBrowserMode(staff, "all", "All members");
        for (let i = 1; i <= 20; i++) {
          const newer = {
            member_id: authorId,
            post_id: postId,
            html: `<p>Later crossing ${i}</p>`,
          };
          const added = await staff.request.post(adminComments, { data: { comments: [newer] } });
          expect(added.status()).toBe(201);
        }
        await anonymous.goto("about:blank");
        await anonymous.goto(postPath + "#ghost-comments-" + child.id);
        const linked = anonymous.locator("#ghost-comments-" + root.id);
        await linked.getByText(reply, { exact: true }).waitFor();
        await linked.getByText(authorName, { exact: true }).waitFor();
        await anonymous.getByRole("button", { name: "Show more comments" }).click();
        await anonymous.getByTestId("pagination-component").waitFor({ state: "hidden" });
        expect(await anonymous.getByText(reply, { exact: true }).count()).toBe(1);
      }

      await setBrowserMode(staff, "off", "Nobody");
      await anonymous.reload({ waitUntil: "domcontentloaded" });
      expect(
        await anonymous.locator(worker ? "#comments" : "script[data-ghost-comments]").count(),
        "Turning off comments removes the discussion",
      ).toBe(0);
    },
    { port: 2422 },
  );
});
