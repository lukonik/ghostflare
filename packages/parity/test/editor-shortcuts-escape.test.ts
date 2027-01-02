import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const missing = worker && mode !== "strict";
const title = "Crossing the inlet";
const body = "The last ferry leaves at sunset.";

test("Escape returns focus to Keyboard shortcuts in a saved post’s settings", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, origin }) => {
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);
      const posts = admin + "posts/";
      const created = await staff.post(posts, {
        data: { posts: [{ title, status: "draft", lexical: content(body).lexical }] },
      });
      expect(created.status()).toBe(201);
      const [draft] = (await created.json()).posts;
      const path = posts + draft.id + "/";
      expect(draft.updated_at).toBeTruthy();
      const guest = await openViewer();
      const key =
        (await (await guest.request.get("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1] ?? "";
      if (!key) throw new Error("Missing publication key");
      async function verifyDraft() {
        const result = await staff.get(path);
        expect(result.status()).toBe(200);
        const [post] = (await result.json()).posts;
        expect(post).toMatchObject({
          id: draft.id,
          title,
          status: "draft",
          updated_at: draft.updated_at,
        });
        expect(JSON.parse(post.lexical)).toEqual(JSON.parse(content(body).lexical));
        for (const url of ["/" + draft.slug + "/", "/ghost/api/content/posts/" + draft.id + "/"]) {
          const denied = await guest.request.get(url, {
            params: url.startsWith("/ghost/") ? { key } : {},
            maxRedirects: 0,
          });
          expect(denied.status()).toBe(404);
          const text = await denied.text();
          expect(text).not.toContain(title);
          expect(text).not.toContain(body);
        }
      }
      await verifyDraft();
      const writes: string[] = [];
      page.on("request", (request) => {
        if (
          new URL(request.url()).pathname.startsWith(posts) &&
          !["GET", "HEAD", "OPTIONS"].includes(request.method())
        )
          writes.push(request.method());
      });
      const editor = origin + "/ghost/#/editor/post/" + draft.id + "/";
      await page.setViewportSize({ width: 1280, height: 844 });
      await page.goto(editor);
      const paragraph = page.getByTestId("editor-body").getByText(body, { exact: true });
      await paragraph.waitFor();
      await page.waitForLoadState("networkidle");
      async function capture(scene: string) {
        if (mode.startsWith("changed")) return;
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path: `test-results/editor-shortcuts-escape/${worker ? "worker" : "ghost"}-${scene}.png`,
          animations: "disabled",
        });
      }

      // Ghost editor-settings-keyboard-shortcuts.acceptance.test.tsx, using a real draft.
      await page.getByTestId("settings-menu-toggle").click();
      const sidebar = page.getByTestId("post-settings-sidebar");
      const settings = sidebar.getByRole("heading", { name: "Post settings", exact: true });
      await settings.waitFor();
      const row = sidebar.getByRole("button", { name: "Keyboard shortcuts", exact: true });
      const pane = sidebar.getByTestId("settings-subview-pane");
      const back = sidebar.getByRole("button", {
        name: "Close keyboard shortcuts panel",
        exact: true,
      });
      const available = await row.isVisible();
      expect
        .soft(
          mode === "changed-availability" ? !available : available,
          "Keyboard shortcuts row available",
        )
        .toBe(!missing);
      const focused = () => row.evaluate((element) => element === document.activeElement);
      async function open() {
        await page.keyboard.press("Enter");
        await pane.waitFor();
        await expect
          .poll(() => back.evaluate((element) => element === document.activeElement))
          .toBe(true);
        expect(await sidebar.getAttribute("aria-label")).toBe("Keyboard shortcuts");
        expect(
          await sidebar.getByRole("heading", { name: "Keyboard shortcuts", level: 2 }).isVisible(),
        ).toBe(true);
        expect(await pane.getByRole("heading", { level: 3 }).allTextContents()).toEqual([
          "Formatting",
          "Editing",
          "Application",
          "Inserting",
        ]);
        expect(await pane.getByTestId("settings-shortcut-row").count()).toBe(51);
      }
      async function returned() {
        await pane.waitFor({ state: "hidden" });
        await settings.waitFor();
        await row.waitFor();
        await expect.poll(focused).toBe(true);
      }
      let restored: boolean | null = null;
      if (available) {
        await row.focus();
        expect(await focused()).toBe(true);
        await capture("row");
        await open();
        await capture("pane");
        await page.keyboard.press("Escape");
        await returned();
        restored = await focused();
        await capture("escape");
        await open();
        await back.click();
        await returned();
        await capture("close");
      } else {
        await capture("row");
        expect(await row.count()).toBe(0);
        expect(await pane.count()).toBe(0);
        console.log("Missing row. Pane, Escape, focus return, reopen and Close unreachable.");
      }
      // null records an unreachable action separately from a reachable focus failure.
      expect
        .soft(mode === "changed-focus" ? false : restored, "Keyboard shortcuts focus after Escape")
        .toBe(missing ? null : true);
      await page.waitForLoadState("networkidle");
      expect(page.url()).toBe(editor);
      expect(await page.getByTestId("editor-title-input").inputValue()).toBe(title);
      expect(await paragraph.isVisible()).toBe(true);
      await verifyDraft();
      expect(writes).toEqual([]);
    },
    { port: 28562 },
  );
});
