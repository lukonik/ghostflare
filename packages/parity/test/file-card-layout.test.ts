import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { file, fileCaption, fileTitle } from "../media-fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

// Source 1.7.7 sizes for the shared file and caption.
const layouts = [
  { viewport: { width: 1280, height: 800 }, width: 720, height: 102.375 },
  { viewport: { width: 390, height: 844 }, width: 340.828125, height: 117.46875 },
];

async function checkLayout(reader: Page, path: string, scene: string, src: string) {
  for (const { viewport, width, height } of layouts) {
    await reader.setViewportSize(viewport);
    const response = await reader.goto(path);
    const label = `${scene} at ${viewport.width}px`;
    expect(response?.status(), label).toBe(200);
    const card = reader.locator(".gh-content .kg-file-card");
    const link = card.getByRole("link");
    expect(await link.getAttribute("href"), label).toBe(src);
    expect(await link.getAttribute("download"), label).toBe("");
    expect(await card.locator(".kg-file-card-title").innerText(), label).toBe(fileTitle);
    expect(await card.locator(".kg-file-card-caption").innerText(), label).toBe(fileCaption);
    await reader.evaluate(() => document.fonts.ready.then(() => undefined));
    if (import.meta.env.MODE === "changed" && viewport.width === 390) {
      await reader.addStyleTag({
        content: ".kg-file-card-contents { margin-bottom: 0 !important; }",
      });
    }
    const box = await card.boundingBox();
    assert(box, `${label} has a visible file card`);
    expect
      .soft(Math.abs(box.width - width), `${label} file-card width ${box.width}px`)
      .toBeLessThan(2);
    expect
      .soft(Math.abs(box.height - height), `${label} file-card height ${box.height}px`)
      .toBeLessThan(2);
    if (import.meta.env.MODE !== "changed") {
      await reader.screenshot({
        path: `test-results/file-card-layout/${worker ? "worker" : "ghost"}-${scene}-${viewport.width}.png`,
        animations: "disabled",
        fullPage: true,
      });
    }
  }
}

test("Source sizes file cards in draft previews and standalone pages", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, password }) => {
      const staff = page.request;
      const session = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      await singlePostFixture(staff, origin);
      const uploaded = await staff.post(admin + "files/upload/", { multipart: { file } });
      expect(uploaded.status()).toBe(201);
      const { files } = await uploaded.json();
      expect(files).toHaveLength(1);
      const src = new URL(files[0].url, origin).href;
      const { root } = JSON.parse(content(fixture.body).lexical);
      root.children.push({
        type: "file",
        version: 1,
        src,
        fileName: file.name,
        fileTitle,
        fileCaption,
        fileSize: file.buffer.length,
      });
      const lexical = JSON.stringify({ root });
      const reader = await openViewer();
      for (const resource of ["posts", "pages"] as const) {
        const title = resource === "posts" ? "Ferry report" : "Ticket office";
        const create = await staff.post(admin + resource + "/", {
          data: { [resource]: [{ title, lexical }] },
        });
        expect(create.status()).toBe(201);
        const [draft] = (await create.json())[resource];
        expect(draft.status).toBe("draft");
        await checkLayout(
          reader,
          `/p/${draft.uuid}/?member_status=free`,
          `${resource}-preview`,
          src,
        );
        if (resource === "pages") {
          const publish = await staff.put(`${admin}pages/${draft.id}/`, {
            data: { pages: [{ status: "published", updated_at: draft.updated_at }] },
          });
          expect(publish.status()).toBe(200);
          const [published] = (await publish.json()).pages;
          expect(published.status).toBe("published");
          await checkLayout(reader, `/${published.slug}/`, "published-page", src);
        }
      }
      const asset = await reader.request.get(src);
      expect(asset.status()).toBe(200);
      expect(await asset.body()).toEqual(file.buffer);
    },
    { port: 2658 },
  );
});
