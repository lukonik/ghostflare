import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const title = "Crossing the inlet";
const body = "The last ferry leaves at sunset.";

// Measured in desktop Chromium. The separate Mac key caps follow the pinned shortcut groups.
function expectedRows(mac: boolean) {
  const cmd = mac ? "⌘" : "Ctrl";
  const ctrl = mac ? "⌃" : "Ctrl";
  const alt = mac ? "⌥" : "Alt";
  const shift = mac ? "⇧" : "Shift";
  const enter = mac ? "↩" : "Enter";
  return [
    ["Bold", cmd, "B"],
    ["Emphasize", cmd, "I"],
    ["Underline", cmd, "U"],
    ["Strike through", ctrl, alt, "U"],
    ["Highlight", cmd, alt, "H"],
    ["Link", cmd, "K"],
    ["Inline code", ctrl, shift, "K"],
    ["List", ctrl, "L"],
    ["Ordered list", ctrl, alt, "L"],
    ["Quote", ctrl, "Q"],
    ["H2", ctrl, alt, "2"],
    ["H3", ctrl, alt, "3"],
    ["Toggle card edit mode", cmd, enter],
    ["Paste without formatting", cmd, shift, "V"],
    ["Indent", "tab"],
    ["Unindent", shift, "tab"],
    ["Line break", shift, enter],
    ["Undo", cmd, "Z"],
    ["Redo", cmd, shift, "Z"],
    ["Save", cmd, "S"],
    ["Preview", cmd, "P"],
    ["Publish", cmd, shift, "P"],
    ["Toggle settings", cmd, "."],
    ["Code block", "```", enter],
    ["Language code block", "```html", enter],
    ["Emoji", ":emoji_name:"],
    ["Image", "/image"],
    ["Markdown", "/md"],
    ["HTML", "/html"],
    ["Gallery", "/gallery"],
    ["Divider", "---", "or", "/hr"],
    ["Bookmark", "/bookmark [url]"],
    ["Public preview", "/paywall"],
    ["Button", "/button"],
    ["Callout", "/callout"],
    ["Toggle", "/toggle"],
    ["Video", "/video"],
    ["Audio", "/audio"],
    ["File", "/file"],
    ["Product", "/product"],
    ["Header", "/header"],
    ["GIF", "/gif"],
    ["Signup", "/signup"],
    ["YouTube", "/youtube [url]"],
    ["X (Twitter)", "/twitter [url]"],
    ["Unsplash", "/unsplash"],
    ["Vimeo", "/vimeo [url]"],
    ["CodePen", "/codepen [url]"],
    ["Spotify", "/spotify [url]"],
    ["SoundCloud", "/soundcloud [url]"],
    ["Other embed", "/embed [url]"],
  ];
}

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
      await row.waitFor();
      const available = await row.isVisible();
      expect
        .soft(
          mode === "changed-availability" ? !available : available,
          "Keyboard shortcuts row available",
        )
        .toBe(true);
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
        const rows = pane.getByTestId("settings-shortcut-row");
        expect(await rows.count()).toBe(51);
        expect(
          await rows.evaluateAll((elements) =>
            elements.map((element) => [
              element.querySelector("dt")?.textContent,
              ...Array.from(element.querySelectorAll("kbd"), (key) => key.textContent),
            ]),
          ),
        ).toEqual(expectedRows(await page.evaluate(() => navigator.userAgent.includes("Mac"))));
        expect(await pane.evaluate((element) => element.scrollTop)).toBe(0);
        await rows.last().scrollIntoViewIfNeeded();
        expect(await pane.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
        expect(
          await rows.last().evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            return bounds.bottom <= window.innerHeight && bounds.top > 0;
          }),
        ).toBe(true);
        expect(await back.isVisible()).toBe(true);
        await pane.evaluate((element) => element.scrollTo(0, 0));
      }
      async function returned() {
        await pane.waitFor({ state: "hidden" });
        await settings.waitFor();
        await row.waitFor();
        expect(
          await sidebar.getByRole("button", { name: "Close keyboard shortcuts panel" }).count(),
        ).toBe(0);
        await expect.poll(focused).toBe(true);
      }
      await row.focus();
      expect(await focused()).toBe(true);
      await capture("row");
      await open();
      await capture("pane");
      await page.keyboard.press("Escape");
      await returned();
      const restored = await focused();
      expect
        .soft(
          mode === "changed-focus" ? !restored : restored,
          "Keyboard shortcuts focus after Escape",
        )
        .toBe(true);
      await capture("escape");
      await open();
      await back.click();
      await returned();
      await capture("close");
      const toggle = page.getByTestId("settings-menu-toggle");
      await toggle.click();
      await sidebar.waitFor({ state: "hidden" });
      // The Worker also supports outer Escape on the settings list itself.
      if (worker) {
        await toggle.click();
        await settings.waitFor();
        await page.keyboard.press("Escape");
        await sidebar.waitFor({ state: "hidden" });
        expect(await toggle.evaluate((button) => button === document.activeElement)).toBe(true);
      }
      await page.waitForLoadState("networkidle");
      expect(page.url()).toBe(editor);
      expect(await page.getByTestId("editor-title-input").inputValue()).toBe(title);
      expect(await paragraph.isVisible()).toBe(true);
      await verifyDraft();
      expect(writes).toEqual([]);
    },
    { port: 28662 },
  );
});
