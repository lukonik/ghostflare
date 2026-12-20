import { readFileSync } from "node:fs";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { createDraft, publish } from "../browser";
import { fixture } from "../fixture";
import { activateSourceUpload, roundTripTheme } from "../theme-helpers";
import { unpublish } from "../withdrawal";
import { singlePostFixture, clientRead } from "../publication";
import { imageViews } from "../image-views";
import { withMailPublication, followLink, requestLink, identity, worker } from "../member-helpers";

const upload = "/ghost/api/admin/images/upload/";
// An optimized original below the responsive-image threshold. Both publications
// receive the same bytes, including the rejected upload and its retry.
const image = {
  name: "Ferry Dock.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};

async function checkImage(page: Page, origin: string, id: string) {
  const read = async () => {
    const response = await page.request.get(
      "/ghost/api/admin/posts/" + id + "/?formats=lexical,html",
    );
    expect(response.status()).toBe(200);
    return (await response.json()).posts[0];
  };
  await expect.poll(async () => (await read()).html, { timeout: 15000 }).toBe(fixture.html);
  const form = new FormData();
  form.append("file", new Blob([image.buffer], { type: image.mimeType }), image.name);
  const denied = await fetch(origin + upload, { method: "POST", body: form, redirect: "manual" });
  expect(denied.status).toBe(403);
  const missing = await page.request.post(upload, { multipart: { ref: image.name } });
  expect(missing.status()).toBe(422);
  expect((await missing.json()).errors[0].type).toBe("ValidationError");
  const invalidType = await page.request.post(upload, {
    multipart: { file: { ...image, mimeType: "text/plain" } },
  });
  expect(invalidType.status()).toBe(415);
  expect((await invalidType.json()).errors[0].type).toBe("UnsupportedMediaTypeError");
  const first = await page.request.post(upload, { multipart: { file: image, ref: image.name } });
  expect(first.status()).toBe(201);
  const [original] = (await first.json()).images;
  expect(original.ref).toBe(image.name);
  expect(new URL(original.url).origin).toBe(origin);
  expect(new URL(original.url).pathname).toMatch(
    /^\/content\/images\/\d{4}\/\d{2}\/Ferry-Dock\.png$/,
  );

  const editor = page.getByTestId("editor-body");
  await editor.getByText(fixture.body).first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/image");
  await page.locator("[data-kg-slash-menu]").getByText("Image", { exact: true }).first().waitFor();
  const choice = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  const chooser = await choice;
  // Let Koenig decode a real preview, then corrupt only the file bytes on the wire.
  await page.route(
    origin + upload,
    async (route) => {
      const body = route.request().postDataBuffer()!;
      const start = body.indexOf(image.buffer);
      if (start < 0) return route.abort();
      body.fill(0, start, start + image.buffer.length);
      await route.continue({ postData: body });
    },
    { times: 1 },
  );
  const waitForUpload = () =>
    page.waitForResponse((r) => r.url() === origin + upload && r.request().method() === "POST");
  const [rejected] = await Promise.all([waitForUpload(), chooser.setFiles(image)]);
  expect(rejected.status()).toBe(415);
  expect((await rejected.json()).errors[0]).toMatchObject({
    message: "Please select a valid image.",
    type: "UnsupportedMediaTypeError",
  });
  await editor.getByText("Click to select an image").waitFor();
  expect(await editor.getByTestId("image-card-populated").count()).toBe(0);
  const title = page.getByTestId("editor-title-input");
  await title.fill(fixture.title + " revised");
  await title.press("ControlOrMeta+s");
  await expect
    .poll(async () => (await read()).title, { timeout: 10000 })
    .toBe(fixture.title + " revised");
  const failed = await read();
  expect(failed.html).not.toContain("<img");
  expect(failed.lexical).not.toMatch(/blob:|data:image/);

  const retry = () => editor.locator('input[name="image-input"]').first().setInputFiles(image);
  const [response] = await Promise.all([
    waitForUpload(),
    (async () => {
      if (!worker) return retry();
      // Hold a real upload through both editor navigation and an independent
      // hash navigation. Neither may discard the card or publish its placeholder.
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        origin + upload,
        async (route) => {
          await held;
          await route.continue();
        },
        { times: 1 },
      );
      try {
        await Promise.all([page.waitForRequest(origin + upload), retry()]);
        const status = page.getByTestId("editor-status");
        await status.filter({ hasText: "Uploading image…" }).waitFor();
        expect(await page.getByRole("button", { name: "Publish", exact: true }).isDisabled()).toBe(
          true,
        );
        expect(await page.getByRole("button", { name: "Preview", exact: true }).isDisabled()).toBe(
          true,
        );
        await page.keyboard.press("ControlOrMeta+Shift+p");
        expect(await page.getByTestId("publish-flow-modal").count()).toBe(0);
        await page.getByRole("link", { name: "Posts", exact: true }).click();
        expect(new URL(page.url()).hash).toContain("/editor/post/");
        await page.goto("/ghost/#/posts/");
        expect((await read()).status).toBe("draft");
        expect(await status.innerText()).toBe("Uploading image…");
      } finally {
        release();
      }
    })(),
  ]);
  if (worker)
    await page
      .getByTestId("post-list-item-link")
      .filter({ hasText: fixture.title })
      .first()
      .waitFor();
  expect(response.status()).toBe(201);
  const src = original.url.replace(/\.png$/, "-1.png");
  expect(await response.json()).toEqual({ images: [{ url: src, ref: null }] });
  const figure =
    '<figure class="kg-card kg-image-card"><img src="' +
    src +
    '" class="kg-image" alt="" loading="lazy" width="288" height="112"></figure>';
  await expect
    .poll(async () => (await read()).html, { timeout: 15000 })
    .toBe(fixture.html + figure);
  const draft = await read();
  const card = JSON.parse(draft.lexical).root.children[1];
  expect(card).toMatchObject({
    type: "image",
    version: 1,
    src,
    width: 288,
    height: 112,
    alt: "",
    cardWidth: "regular",
    caption: "",
    title: "",
    href: "",
  });
  await page.goto("/ghost/#/editor/post/" + id + "/");
  await page.reload();
  const loaded = editor.getByTestId("image-card-populated");
  await loaded.waitFor();
  expect(await loaded.getAttribute("src")).toBe(src);
  await loaded.evaluate((element: HTMLImageElement) => element.decode());
  await editor.getByText(fixture.body).first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Boarding now.");
  await page.keyboard.press("ControlOrMeta+s");
  const edited = fixture.html.replace("</p>", " Boarding now.</p>") + figure;
  await expect.poll(async () => (await read()).html, { timeout: 10000 }).toBe(edited);
  expect(JSON.parse((await read()).lexical).root.children[1]).toStrictEqual(card);
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.frameLocator('iframe[src*="/p/' + draft.uuid + '/"]').first();
  const picture = preview.locator(".gh-content figure.kg-image-card img.kg-image");
  await picture.waitFor();
  expect(await picture.getAttribute("src")).toBe(src);
  await picture.evaluate((element: HTMLImageElement) => element.decode());
  const fresh = await fetch(origin + "/p/" + draft.uuid + "/?member_status=free", {
    redirect: "manual",
  });
  expect(fresh.status).toBe(200);
  expect((await fresh.text()).includes(edited)).toBe(true);
  for (const url of [original.url, src]) {
    const media = await fetch(url, { redirect: "manual" });
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("image/png");
    expect(media.headers.get("cache-control")).toBe("public, max-age=31536000");
    expect(Buffer.from(await media.arrayBuffer()).equals(image.buffer)).toBe(true);
  }
  await page.keyboard.press("Escape");
  const saved = await read();
  expect(saved.title).toBe(fixture.title + " revised");
  expect(saved.slug).toBe(fixture.slug + "-revised");
  return {
    slug: saved.slug as string,
    title: saved.title as string,
    src: src as string,
    edited,
    lexical: saved.lexical as string,
    uuid: draft.uuid as string,
    read,
  };
}

test("Retry a rejected image and follow the same card through public and members-only publication and withdrawal", async () => {
  await withMailPublication(async ({ page, origin, mailUrl, openViewer }) => {
    const id = await createDraft(page, origin);
    const draft = await checkImage(page, origin, id);
    await singlePostFixture(page.request, origin);
    const reader = await openViewer();
    const home = await reader.goto("/");
    const key = (await home!.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Missing public Content API key");
    const path = "/" + draft.slug + "/";
    const views = imageViews(draft, id, key);
    await views(reader, "draft");

    const publishedAt = await publish(page, id);
    const published = await draft.read();
    expect(published.published_at).toBe(publishedAt);
    expect(published.html).toBe(draft.edited);
    expect(JSON.parse(published.lexical)).toEqual(JSON.parse(draft.lexical));
    await roundTripTheme(page, reader, path, draft.title);
    await reader
      .locator(".gh-content img.kg-image")
      .evaluate((el: HTMLImageElement) => el.decode());
    if (worker) await activateSourceUpload(page, reader, path);
    await views(reader, "public");
    await views(reader, "public", true);
    await clientRead(origin, key, id, draft.slug, draft.edited);
    const media = await reader.request.get(draft.src, { maxRedirects: 0 });
    expect(media.status()).toBe(200);
    expect((await media.body()).equals(image.buffer)).toBe(true);
    await unpublish(page, id, publishedAt, published.updated_at, draft.slug);
    await views(reader, "draft");
    const member = await openViewer();
    await member.goto("/");
    await requestLink(member, "signup");
    await followLink(member, mailUrl, "signup", 1);
    await identity(member, true);
    // Each new publication revision starts with a different reader.
    for (const first of [reader, member]) {
      const before = await draft.read();
      expect(before.status).toBe("draft");
      const result = await page.request.put(
        "/ghost/api/admin/posts/" + id + "/?formats=lexical,html",
        {
          data: {
            posts: [{ updated_at: before.updated_at, status: "published", visibility: "members" }],
          },
        },
      );
      expect(result.status()).toBe(200);
      const [after] = (await result.json()).posts;
      expect(after).toMatchObject({
        id,
        status: "published",
        visibility: "members",
        html: draft.edited,
      });
      expect(JSON.parse(after.lexical)).toEqual(JSON.parse(draft.lexical));
      const second = first === member ? reader : member;
      for (const [i, viewer] of [first, second, first, second].entries()) {
        await views(viewer, viewer === member ? "member" : "denied", i >= 2);
      }

      // Admin's tab still has the pre-publication revision from before the API write.
      await page.reload();
      await unpublish(page, id, after.published_at, after.updated_at, draft.slug);
      await views(member, "draft");
      await views(reader, "draft");
    }
    const saved = await draft.read();
    expect(saved).toMatchObject({ id, status: "draft", visibility: "members", html: draft.edited });
    expect(JSON.parse(saved.lexical)).toEqual(JSON.parse(draft.lexical));
    for (const status of ["anonymous", "free", "unknown"]) {
      const preview = await reader.goto("/p/" + draft.uuid + "/?member_status=" + status);
      const raw = await preview!.text();
      expect(preview?.status(), status + " preview").toBe(status === "unknown" ? 404 : 200);
      expect(await reader.locator(".gh-post-upgrade-cta").count()).toBe(
        status === "anonymous" ? 1 : 0,
      );
      if (status === "free") {
        expect(raw.includes(draft.edited)).toBe(true);
        await reader
          .locator(".gh-content img.kg-image")
          .evaluate((el: HTMLImageElement) => el.decode());
        if (worker) {
          expect(preview!.headers()["cache-control"]).toContain("no-store");
          expect(preview!.headers()["referrer-policy"]).toBe("no-referrer");
          expect(await reader.locator("html").getAttribute("data-theme")).toBe("ferry-source");
          // Inspect a same-origin navigation. Never print the preview capability.
          const [request] = await Promise.all([
            reader.waitForRequest(origin + "/"),
            reader.locator(".gh-navigation-logo").click(),
          ]);
          expect(Boolean(await request.headerValue("referer")), "Preview sent a referrer").toBe(
            false,
          );
        }
      } else {
        for (const body of [raw, await reader.content()]) {
          expect(body.includes("Ferry-Dock-1.png")).toBe(false);
          expect(body.includes(fixture.body)).toBe(false);
        }
      }
    }
    await page.reload();
    await page
      .getByTestId("editor-body")
      .getByTestId("image-card-populated")
      .evaluate((el: HTMLImageElement) => el.decode());
    const title = page.getByTestId("editor-title-input");
    await title.fill("Last crossing");
    await title.press("ControlOrMeta+s");
    await expect
      .poll(async () => (await draft.read()).title, { timeout: 10000 })
      .toBe("Last crossing");
    const edited = await draft.read();
    expect(edited.html).toBe(draft.edited);
    expect(JSON.parse(edited.lexical)).toEqual(JSON.parse(draft.lexical));
    // The publication controls disclosure of the URL. A reader who already
    // saved the original URL still has access to that public media object.
    const original = await fetch(draft.src, { redirect: "manual" });
    expect(original.status).toBe(200);
    expect(Buffer.from(await original.arrayBuffer()).equals(image.buffer)).toBe(true);
  });
});
