import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { insertCard, video } from "../media-fixture";
import { admin, withMemberPublication } from "../member-helpers";

test("Cancel a video replacement after a failed page thumbnail, then reopen and retry", async () => {
  await withMemberPublication(
    async ({ page, password, origin, openViewer }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      const created = await staff.post(admin + "pages/", {
        data: { pages: [{ title: "Harbor crossing", lexical: content(fixture.body).lexical }] },
      });
      expect(created.status()).toBe(201);
      const [draft] = (await created.json()).pages;
      const read = async () => {
        const response = await staff.get(`${admin}pages/${draft.id}/?formats=lexical,html`);
        expect(response.status()).toBe(200);
        return (await response.json()).pages[0];
      };
      const save = async (title: string) => {
        const input = page.getByTestId("editor-title-input");
        await input.fill(title);
        await input.press("ControlOrMeta+s");
        await expect.poll(async () => (await read()).title, { timeout: 10000 }).toBe(title);
        return read();
      };
      const media = origin + admin + "media/upload/";
      const thumbnail = origin + admin + "media/thumbnail/upload/";
      const uploads: string[] = [];
      page.on("request", (request) => {
        if ([media, thumbnail].includes(request.url())) uploads.push(request.method());
      });
      await page.route(
        thumbnail,
        (route) =>
          route.fulfill({
            status: 415,
            json: {
              errors: [
                { type: "UnsupportedMediaTypeError", message: "Please select a valid image." },
              ],
            },
          }),
        { times: 1 },
      );
      await page.goto(`/ghost/#/editor/page/${draft.id}/`);
      await page.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
      const [picker, card] = await Promise.all([
        page.waitForEvent("filechooser"),
        insertCard(page, "video", fixture.body),
      ]);
      const [upload, rejected] = await Promise.all([
        page.waitForResponse(media),
        page.waitForResponse(thumbnail),
        picker.setFiles(video),
      ]);
      expect([upload.status(), rejected.status()]).toEqual([201, 415]);
      const src = (await upload.json()).media[0].url;
      await card.getByTestId("media-placeholder-errors").waitFor();
      const failed = await save("Missing thumbnail");
      const choose = async () => {
        const [chooser] = await Promise.all([
          page.waitForEvent("filechooser"),
          card.getByTestId("media-placeholder").getByRole("button").click(),
        ]);
        return chooser;
      };
      // Return from the picker with no replacement selected.
      await (await choose()).setFiles([]);
      const canceled = await save("Keep this crossing");
      expect(uploads).toEqual(["POST", "PUT"]);
      const videos = (lexical: string) =>
        JSON.parse(lexical).root.children.filter((node: { type: string }) => node.type === "video");
      for (const result of [failed, canceled]) {
        expect(videos(result.lexical)).toMatchObject([{ src, thumbnailSrc: "" }]);
        expect(result.html).toContain(src);
      }
      await page.reload();
      await card.getByTestId("media-placeholder").waitFor();
      const reader = await openViewer();
      await reader.goto(`/p/${draft.uuid}/?member_status=free`);
      const player = reader.locator(".kg-video-card video");
      expect(await player.getAttribute("src")).toBe(src);
      await expect
        .poll(() => player.evaluate((node: HTMLVideoElement) => node.duration), { timeout: 8000 })
        .toBeGreaterThan(2.8);
      const retry = await choose();
      const [replacement, poster] = await Promise.all([
        page.waitForResponse(media),
        page.waitForResponse(thumbnail),
        retry.setFiles({ ...video, name: "return.mp4" }),
      ]);
      expect([replacement.status(), poster.status()]).toEqual([201, 200]);
      const next = (await replacement.json()).media[0].url;
      const image = (await poster.json()).media[0].url;
      expect(next).not.toBe(src);
      const picture = card.getByAltText("Video thumbnail");
      await expect.poll(() => picture.getAttribute("src")).toBe(image);
      const saved = await save("Return crossing");
      const observed = videos(saved.lexical);
      if (import.meta.env.MODE === "changed") observed[0].src = src;
      expect(observed, "Replaced video after cancellation").toMatchObject([
        { src: next, thumbnailSrc: image },
      ]);
      expect(saved.html).toContain(next);
      expect(saved.html).toContain(image);
      expect(saved.html).not.toContain(src);
      await page.reload();
      await picture.waitFor();
      expect(await picture.getAttribute("src")).toBe(image);
      await picture.evaluate((node: HTMLImageElement) => node.decode());
      await reader.reload();
      expect(await player.getAttribute("src")).toBe(next);
      expect(uploads).toEqual(["POST", "PUT", "POST", "PUT"]);
      for (const url of [src, next]) {
        const asset = await reader.request.get(url);
        expect(asset.status()).toBe(200);
        expect((await asset.body()).equals(video.buffer)).toBe(true);
      }
    },
    { port: 2660 },
  );
});
