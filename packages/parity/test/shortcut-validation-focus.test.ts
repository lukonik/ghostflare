import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const gap = worker && mode !== "strict";
const title = "Crossing the inlet";
const body = "The last ferry leaves at sunset.";

test("Preview validation after removing the only author and opening Keyboard shortcuts", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, origin, owner }) => {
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
      async function verifyDraft(recovered = false) {
        const result = await staff.get(path + "?include=authors");
        expect(result.status()).toBe(200);
        const [post] = (await result.json()).posts;
        expect(post).toMatchObject({
          id: draft.id,
          title,
          status: "draft",
          authors: [{ id: owner.id }],
        });
        if (!recovered) expect(post.updated_at).toBe(draft.updated_at);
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
          path: `test-results/shortcut-validation-focus/${worker ? "worker" : "ghost"}-${scene}.png`,
          animations: "disabled",
        });
      }

      await page.getByTestId("settings-menu-toggle").click();
      const chip = page.getByTestId("settings-author-chip");
      const input = page
        .getByTestId("settings-authors-picker")
        .getByRole("combobox", { includeHidden: true });
      const error = page.getByTestId("settings-authors-error");
      const preview = page.getByRole("button", { name: "Preview", exact: true });
      const row = page.getByRole("button", { name: "Keyboard shortcuts", exact: true });
      const pane = page.getByTestId("settings-subview-pane");
      const back = page.getByRole("button", { name: "Close keyboard shortcuts panel" });
      const keyboard = page.getByRole("heading", { name: "Keyboard shortcuts", exact: true });
      const focused = async () =>
        (await input.count()) > 0 && input.evaluate((field) => document.activeElement === field);
      const visible = async () =>
        (await input.count()) > 0 &&
        input.evaluate((field) => {
          const rect = field.getBoundingClientRect();
          return field.contains(
            document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
          );
        });
      async function check(scene: string) {
        await page.waitForLoadState("networkidle");
        await capture(scene);
        const result = {
          fieldVisible: await visible(),
          focused: await focused(),
          errorVisible: await error.isVisible(),
          pane: await pane.isVisible(),
          shortcuts: await keyboard.isVisible(),
          previewFocused: await preview.evaluate((button) => document.activeElement === button),
        };

        const observed =
          mode === "changed-focus" && scene === "pending"
            ? { ...result, focused: !result.focused }
            : result;
        const behindPane = gap && scene === "pending";
        expect.soft(observed, scene + " validation").toEqual({
          fieldVisible: !behindPane,
          focused: !behindPane,
          errorVisible: !behindPane,
          pane: behindPane,
          shortcuts: behindPane,
          previewFocused: behindPane,
        });
        if (!result.pane)
          expect(await error.allTextContents()).toEqual(["At least one author is required."]);
        expect(await chip.count()).toBe(0);
        if (!result.pane) expect(await input.inputValue()).toBe("");
        expect(await page.locator('iframe[src*="/p/"]').count()).toBe(0);
        expect(await page.getByTestId("editor-title-input").inputValue()).toBe(title);
        expect(await paragraph.isVisible()).toBe(true);
        expect(page.url()).toBe(editor);
        await verifyDraft();
      }
      await expect.poll(() => chip.textContent()).toContain(fixture.name);
      await chip.click();
      await error.waitFor();
      expect(await preview.isEnabled()).toBe(true);
      await preview.click();
      await check("visible");
      await row.click();
      await pane.waitFor();
      await expect
        .poll(() => back.evaluate((button) => document.activeElement === button))
        .toBe(true);
      expect(await visible()).toBe(false);
      expect(await chip.count()).toBe(0);
      expect(await preview.isEnabled()).toBe(true);
      await capture("pane");
      await preview.click();
      await check("pending");
      expect(
        mode === "changed-writes" ? writes.length + 1 : writes.length,
        "Post writes during validation",
      ).toBe(0);
      if (await back.isVisible()) await back.click();
      expect(await error.textContent()).toBe("At least one author is required.");
      expect(await chip.count()).toBe(0);
      expect(await input.inputValue()).toBe("");
      await input.click();
      await page.getByRole("option").filter({ hasText: fixture.name }).click({ timeout: 3000 });
      await expect.poll(() => chip.textContent()).toContain(fixture.name);
      expect(await error.count()).toBe(0);
      await page.waitForLoadState("networkidle");
      await capture("recovered");
      await verifyDraft(true);
      expect.soft(writes, "Recovery writes").toEqual(gap ? [] : ["PUT"]);
    },
    { port: 28290 },
  );
});
