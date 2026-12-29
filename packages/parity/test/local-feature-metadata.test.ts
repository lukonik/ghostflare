import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import {
  createResponsiveImage,
  decodeImage,
  imageSizeUrl,
  responsiveImage,
} from "../responsive-fixture";

const webp = (src: string, width: number) =>
  imageSizeUrl(src, width).replace(`/w${width}/`, `/w${width}/format/webp/`);

async function inspect(page: Page, raw: string) {
  return page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const og = (field: string) =>
      doc.head.querySelector('meta[property="og:' + field + '"]')?.getAttribute("content");
    const json = doc.head.querySelector('script[type="application/ld+json"]')?.textContent;
    const schema = json && JSON.parse(json);
    return {
      title: doc.title,
      headline: schema?.headline,
      ogTitle: og("title"),
      twitterTitle: doc.head.querySelector('meta[name="twitter:title"]')?.getAttribute("content"),
      markup: !!doc.querySelector(".gh-article-title b"),
      social: {
        og: og("image"),
        width: og("image:width"),
        height: og("image:height"),
        twitter: doc.head.querySelector('meta[name="twitter:image"]')?.getAttribute("content"),
        image: schema?.image,
      },
    };
  }, raw);
}

test("Local feature metadata follows post and page edits even with the page header hidden", async () => {
  await withMemberPublication(
    async ({ origin, page, password, read, openViewer }) => {
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const viewer = await openViewer();

      async function upload(size: typeof responsiveImage, alt: string, served = size) {
        const file = await createResponsiveImage(page, size);
        const response = await staff.post(admin + "images/upload/", { multipart: { file } });
        expect(response.status()).toBe(201);
        const src: string = (await response.json()).images[0].url;
        expect(new URL(src).origin).toBe(origin);
        expect(new URL(src).pathname).toMatch(
          /^\/content\/images\/\d{4}\/\d{2}\/[a-zA-Z0-9-]+\.png$/,
        );
        const base = await viewer.request.get(src, { maxRedirects: 0 });
        expect(base.status()).toBe(200);
        const bytes = await base.body();
        expect(await decodeImage(viewer, bytes, size.mimeType)).toMatchObject({
          width: served.width,
          height: served.height,
        });
        return { fields: { feature_image: src, feature_image_alt: alt }, bytes };
      }

      const large = await upload(responsiveImage, 'Wide ferry & "sun"');
      const small = await upload(
        { ...responsiveImage, name: "Small ferry.png", width: 288, height: 112 },
        'Small ferry & "dock"',
      );
      expect(small.fields.feature_image).not.toBe(large.fields.feature_image);
      const twin = await upload({ ...responsiveImage, name: "Twin.png" }, "Twin ferry");
      expect(twin.fields.feature_image).not.toBe(large.fields.feature_image);
      expect(twin.bytes.equals(large.bytes)).toBe(true);

      const wide = { name: "large", width: 1200, height: 467, resize: true };
      const narrow = { name: "small", width: 288, height: 112, resize: false };
      for (const [kind, initial] of [
        ["posts", large],
        ["pages", large],
        ["pages", twin],
        ["posts", twin],
      ] as const) {
        const title = 'Ferry & "pier" <b>notes</b> ' + kind;
        const slug = "ferry-" + kind + (initial === twin ? "-twin" : "");
        const path = "/" + slug + "/";
        const collection = admin + kind + "/";
        const creation = await staff.post(collection, {
          data: {
            [kind]: [
              {
                title,
                slug,
                lexical: content("Harbor report.").lexical,
                status: "published",
                visibility: "public",
                ...initial.fields,
              },
            ],
          },
        });
        expect(creation.status()).toBe(201);
        const [item] = (await creation.json())[kind];
        const edit = collection + item.id + "/";
        let version: string = item.updated_at;
        async function update(fields: object) {
          const response = await staff.put(edit, {
            data: { [kind]: [{ updated_at: version, ...fields }] },
          });
          expect(response.status()).toBe(200);
          const [saved] = (await response.json())[kind];
          expect(saved).toMatchObject(fields);
          version = saved.updated_at;
        }
        async function check(
          upload: typeof large,
          visible: boolean,
          { name, width, height, resize }: typeof wide,
          first = false,
        ) {
          const feature = upload.fields;
          const fields = {
            title,
            ...feature,
            ...(kind === "pages" && { show_title_and_feature_image: visible }),
          };
          const saved = await staff.get(edit);
          expect(saved.status()).toBe(200);
          expect((await saved.json())[kind][0]).toMatchObject({
            ...fields,
            og_image: null,
            twitter_image: null,
          });
          const url = resize ? imageSizeUrl(feature.feature_image, 1200) : feature.feature_image;
          for (const pass of ["cold", "warm"]) {
            const label = [kind, visible ? "shown" : "hidden", name, pass].join(" ");
            const response = await read(path);
            expect(response.status, label).toBe(200);
            expect(response.headers.get("content-type")).toContain("text/html");
            if (worker)
              expect
                .soft(response.headers.get("x-ghostflare-cache"), label + " cache")
                .toBe(pass === "cold" ? "MISS" : "HIT");
            const raw = await response.text();
            if (pass === "cold") {
              const key = raw.match(/data-key="([a-f0-9]+)"/)?.[1];
              assert(key, "Missing publication key");
              const published = await viewer.request.get(
                "/ghost/api/content/" + kind + "/" + item.id + "/",
                { params: { key } },
              );
              expect(published.status()).toBe(200);
              expect((await published.json())[kind][0]).toMatchObject(fields);
            }
            expect(raw).not.toContain("<b>notes</b>");
            const parsed = await inspect(viewer, raw);
            expect(parsed).toMatchObject({
              title,
              headline: title,
              ogTitle: title,
              twitterTitle: title,
              markup: false,
            });
            // On first lookup the pin uses the original social URLs but resizes
            // the schema cover. Later reads of the same upload use the derivative.
            const firstLookup = first && pass === "cold";
            const socialUrl = firstLookup ? feature.feature_image : url;
            const expected = {
              og: socialUrl,
              width: String(width),
              height: String(height),
              twitter: socialUrl,
              image: { "@type": "ImageObject", url, width, height },
            };
            const observed =
              import.meta.env.MODE === "changed" && firstLookup && upload === large
                ? { ...parsed.social, width: "1199" }
                : parsed.social;
            expect.soft(observed, label).toEqual(expected);
          }
          expect((await viewer.goto(path))?.status()).toBe(200);
          const image = viewer.locator(".gh-article-image img");
          expect(await viewer.locator(".gh-article-header").count()).toBe(Number(visible));
          expect(await image.count()).toBe(Number(visible));
          if (visible) {
            expect(await viewer.locator(".gh-article-title").innerText()).toBe(title);
            expect(await image.evaluate((element: HTMLImageElement) => element.src)).toBe(
              imageSizeUrl(feature.feature_image, 1200),
            );
            expect(await image.getAttribute("alt")).toBe(feature.feature_image_alt);
            await image.evaluate((element: HTMLImageElement) => element.decode());
            expect(await image.isVisible()).toBe(true);
            expect(await image.evaluate((element: HTMLImageElement) => element.currentSrc)).toBe(
              webp(feature.feature_image, 1200),
            );
            expect((await image.getAttribute("srcset"))?.split(/,\s*/)).toEqual(
              [320, 600, 960, 1200, 2000].map(
                (w) => new URL(webp(feature.feature_image, w)).pathname + " " + w + "w",
              ),
            );
          }
          if (import.meta.env.MODE !== "changed") {
            await viewer.screenshot({
              path: `test-results/local-feature/${worker ? "worker" : "ghost"}-${slug}-${name}-${visible ? "shown" : "hidden"}.png`,
              animations: "disabled",
            });
          }
        }
        if (initial === twin) {
          await check(twin, true, wide, kind === "pages");
          if (kind === "pages") continue;
          // The w1200 projection of 2000×444 is 266px tall. Using the
          // submitted 2700×600 dimensions would incorrectly produce 267.
          for (const [width, resize, height] of [
            [1200, false, 600],
            [1201, true, 600],
            [2700, true, 266],
          ] as const) {
            const size = { ...responsiveImage, width, height: 600, name: "Wide-" + width + ".png" };
            const replacement = await upload(
              size,
              "Wide " + width,
              width === 2700 ? { ...size, width: 2000, height: 444 } : size,
            );
            await update(replacement.fields);
            await check(
              replacement,
              true,
              { name: String(width), width: 1200, height, resize },
              true,
            );
          }
          continue;
        }
        await check(large, true, wide, kind === "posts");
        if (kind === "pages") {
          await update({ show_title_and_feature_image: false });
          await check(large, false, wide);
        }
        await update(small.fields);
        await check(small, kind === "posts", narrow);
      }
    },
    { port: 28482, secondReader: true, useStructuredData: true },
  );
});
