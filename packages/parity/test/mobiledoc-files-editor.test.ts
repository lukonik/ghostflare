import { readFile } from "node:fs/promises";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { publish } from "../browser";
import { fixture } from "../fixture";
import { editorCard, file, fileCaption, fileTitle } from "../media-fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const original = {
  version: 1,
  fileName: file.name,
  fileSize: file.buffer.length,
  fileTitle: "Ferry timetable",
  fileCaption: "Weekday departures.",
};
const closing = "Board at the east dock.";

function body(src: string) {
  return JSON.stringify({
    version: "0.3.1",
    ghostVersion: "4.0",
    markups: [],
    atoms: [],
    cards: [["file", { ...original, src }]],
    sections: [
      [1, "p", [[0, [], 0, fixture.body]]],
      [10, 0],
      [1, "p", [[0, [], 0, closing]]],
    ],
  });
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-files-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig edits a converted Mobiledoc file and preserves the published download", async () => {
  await withMemberPublication(
    async ({ page: staff, openViewer, origin, password }) => {
      await staff.setViewportSize({ width: 1280, height: 720 });
      staff.setDefaultNavigationTimeout(30000);
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff.request, origin);
      const { files } = await checkedAdminJson<{ files: { url: string }[] }>(
        "Upload file",
        201,
        () => staff.request.post(admin + "files/upload/", { multipart: { file } }),
      );
      const upload = new URL(files[0].url, origin);
      expect(upload.origin).toBe(origin);
      const mobiledoc = body(upload.pathname);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mobiledoc draft", 201, () =>
        staff.request.post(admin + "posts/", {
          data: { posts: [{ title: fixture.title, mobiledoc }] },
        }),
      );
      const { id } = posts[0];
      const path = admin + "posts/" + id + "/";
      async function read() {
        const result = await checkedAdminJson<{ posts: AdminPost[] }>("Read file draft", 200, () =>
          staff.request.get(path, { params: { formats: "mobiledoc,lexical,html" } }),
        );
        return result.posts[0];
      }
      const draft = await read();
      expect(draft).toMatchObject({ status: "draft", slug: fixture.slug, mobiledoc: null });
      const converted = { type: "file", ...original, src: upload.href };
      expect(JSON.parse(draft.lexical ?? "").root.children[1]).toEqual(converted);
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = editorCard(staff, "file");
      const title = card.locator('[data-kg-file-card="fileTitle"]');
      const caption = card.locator('[data-kg-file-card="fileDescription"]');
      const metadata = card.locator('[data-kg-file-card="dataset"]');
      async function checkEditor(label: string, description: string) {
        await metadata.waitFor();
        expect(await metadata.innerText()).toContain(file.name);
        expect(await title.inputValue()).toBe(label);
        expect(await caption.inputValue()).toBe(description);
      }
      await checkEditor(original.fileTitle, original.fileCaption);
      await card.click();
      await card.getByTestId("edit-file-upload-card").click();
      await title.fill(fileTitle);
      await caption.fill(fileCaption);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).html, { timeout: 15000 }).toContain(fileCaption);
      const saved = await read();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null });
      expect(JSON.parse(saved.lexical ?? "").root.children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        { ...converted, fileTitle, fileCaption },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      await staff.reload();
      await checkEditor(fileTitle, fileCaption);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      expect(await read()).toMatchObject({
        status: "published",
        lexical: saved.lexical,
        html: saved.html,
      });
      const reader = await openViewer();
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const downloadCard = reader.locator(".gh-content .kg-file-card");
      expect(await downloadCard.locator(".kg-file-card-title").innerText()).toBe(fileTitle);
      expect(await downloadCard.locator(".kg-file-card-caption").innerText()).toBe(fileCaption);
      expect(await downloadCard.locator(".kg-file-card-filename").innerText()).toBe(file.name);
      expect(await downloadCard.locator(".kg-file-card-filesize").innerText()).toBe(
        file.buffer.length + " Bytes",
      );
      const link = downloadCard.getByRole("link");
      const href = await link.getAttribute("href");
      expect(changed ? upload.pathname : href, "Published file has an absolute download URL").toBe(
        upload.href,
      );
      expect(await link.getAttribute("download")).toBe("");
      await capture(reader, "published");
      const [download] = await Promise.all([reader.waitForEvent("download"), link.click()]);
      expect(download.suggestedFilename()).toBe(file.name);
      const downloaded = await download.path();
      assert(downloaded, "Reader completed the download");
      expect(await readFile(downloaded)).toEqual(file.buffer);
    },
    { port: 2771 },
  );
});
