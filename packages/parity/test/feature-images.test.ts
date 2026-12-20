import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import {
  createResponsiveImage,
  decodeImage,
  imageSizeUrl,
  responsiveImage,
} from "../responsive-fixture";

test("Source serves uploaded feature images on the feed, posts and pages", async () => {
  await withMemberPublication(
    async ({ origin, page, openViewer, password }) => {
      const staff = page.request;
      const session = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      await singlePostFixture(staff, origin);
      const file = await createResponsiveImage(page);
      const upload = await staff.post(admin + "images/upload/", { multipart: { file } });
      expect(upload.status()).toBe(201);
      const src: string = (await upload.json()).images[0].url;
      const alt = 'A ferry at "Dawn" & the shore';
      const fields = { feature_image: src, feature_image_alt: alt };
      const create = async (resource: string, title: string) => {
        const response = await staff.post(admin + resource + "/", {
          data: { [resource]: [{ title, ...fields, status: "published" }] },
        });
        expect(response.status()).toBe(201);
        const [item] = (await response.json())[resource];
        expect(item).toMatchObject(fields);
        return item;
      };
      const post = await create("posts", fixture.title);
      const standalone = await create("pages", "Ferry times");
      const reader = await openViewer();
      const key = (await (await reader.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key, "Missing publication key");
      const read = async (resource: string, id: string) => {
        const response = await reader.request.get(
          "/ghost/api/content/" + resource + "/" + id + "/",
          { params: { key } },
        );
        expect(response.status()).toBe(200);
        return (await response.json())[resource][0];
      };
      expect(await read("posts", post.id)).toMatchObject(fields);
      expect(await read("pages", standalone.id)).toMatchObject(fields);
      const webp = (width: number) =>
        imageSizeUrl(src, width).replace(`/w${width}/`, `/w${width}/format/webp/`);
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ]) {
        for (const [kind, path] of [
          ["feed", "/"],
          ["post", post.url],
          ["page", standalone.url],
        ] as const) {
          const viewer = await openViewer();
          await viewer.setViewportSize(viewport);
          const listing = kind === "feed";
          const requested = new Set<string>();
          viewer.on("request", (request) => requested.add(request.url()));
          expect((await viewer.goto(path))?.status()).toBe(200);
          const picture = viewer.locator(listing ? ".gh-card-image img" : ".gh-article-image img");
          await picture.scrollIntoViewIfNeeded();
          await picture.evaluate((element: HTMLImageElement) => element.decode());
          const loaded = await picture.evaluate((element: HTMLImageElement) => ({
            src: element.src,
            alt: element.alt,
            current: element.currentSrc,
            sizes: element.sizes,
            candidates: element.srcset.split(/,\s*/),
          }));
          const box = await picture.boundingBox();
          assert(box, "Missing feature image");
          const widths = listing ? [160, 320, 600, 960, 1200, 2000] : [320, 600, 960, 1200, 2000];
          expect(loaded.candidates).toEqual(
            widths.map((w) => new URL(webp(w)).pathname + " " + w + "w"),
          );
          expect(loaded.alt).toBe(alt);
          expect(loaded.src).toBe(imageSizeUrl(src, listing ? 600 : 1200));
          expect(loaded.sizes).toBe(
            listing
              ? "auto, (max-width: 1199px) 100vw, 980px"
              : "(max-width: 1200px) 100vw, 1120px",
          );
          const desktop = viewport.width === 1280;
          const layoutWidth = listing ? (desktop ? 220 : 350) : desktop ? 1120 : 341;
          expect(Math.abs(box.width - layoutWidth), kind + " feature image width").toBeLessThan(1);
          const width = listing ? (desktop ? 320 : 600) : desktop ? 1200 : 600;
          expect(loaded.current).toBe(webp(width));
          expect(requested.has(loaded.current)).toBe(true);
          const response = await reader.request.get(loaded.current, { maxRedirects: 0 });
          expect(response.status()).toBe(200);
          expect(response.headers()["content-type"]).toBe("image/webp");
          const decoded = await decodeImage(page, await response.body(), "image/webp");
          const ratio = responsiveImage.width / responsiveImage.height;
          expect(decoded.width).toBe(width);
          expect(decoded.height).toBe(Math.round(width / ratio));
          expect(box.width / box.height).toBeCloseTo(listing ? 1.618033 : ratio, 2);
          await viewer.evaluate(() => document.fonts.ready.then(() => true));
          await viewer.screenshot({
            path: `test-results/responsive/${worker ? "worker" : "ghost"}-${kind}-${viewport.width}.png`,
            animations: "disabled",
            fullPage: listing,
          });
          await viewer.close();
        }
      }
      // A restricted body has a public cover. Clearing the cover also invalidates
      // warmed listing, article and API results without deleting the upload.
      const update = async (
        resource: string,
        current: { id: string; updated_at: string },
        patch: object,
      ) => {
        const response = await staff.put(admin + resource + "/" + current.id + "/", {
          data: { [resource]: [{ updated_at: current.updated_at, ...patch }] },
        });
        expect(response.status()).toBe(200);
        return (await response.json())[resource][0];
      };
      await update("pages", standalone, { show_title_and_feature_image: false });
      await reader.goto(standalone.url);
      expect(await reader.locator(".gh-article-image").count()).toBe(0);
      const restricted = await update("posts", post, { visibility: "members" });
      expect(await read("posts", post.id)).toMatchObject({ ...fields, access: false });
      await reader.goto(post.url);
      expect(await reader.locator(".gh-article-image img").getAttribute("alt")).toBe(alt);
      await update("posts", restricted, { feature_image: null, feature_image_alt: null });
      expect(await read("posts", post.id)).toMatchObject({
        feature_image: null,
        feature_image_alt: null,
      });
      for (const path of ["/", post.url]) {
        await reader.goto(path);
        expect(await reader.locator(".gh-card-image img, .gh-article-image img").count()).toBe(0);
      }
      expect((await reader.request.get(src)).status()).toBe(200);
    },
    { port: 2385 },
  );
});
