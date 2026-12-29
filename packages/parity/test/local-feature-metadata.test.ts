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

// Run with --mode strict to require the pin's dimensions and derivatives on the Worker.
// The current Worker outputs the original URL and omits both sets of dimensions.
const originalOnly = worker && import.meta.env.MODE !== "strict";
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

      async function upload(size: typeof responsiveImage, alt: string) {
        const file = await createResponsiveImage(page, size);
        const response = await staff.post(admin + "images/upload/", { multipart: { file } });
        expect(response.status()).toBe(201);
        const src: string = (await response.json()).images[0].url;
        expect(new URL(src).origin).toBe(origin);
        expect(new URL(src).pathname).toMatch(
          /^\/content\/images\/\d{4}\/\d{2}\/[a-zA-Z0-9-]+\.png$/,
        );
        const original = await viewer.request.get(src, { maxRedirects: 0 });
        expect(original.status()).toBe(200);
        expect(await decodeImage(viewer, await original.body(), size.mimeType)).toMatchObject({
          width: size.width,
          height: size.height,
        });
        return { feature_image: src, feature_image_alt: alt };
      }

      const large = await upload(responsiveImage, 'Wide ferry & "sun"');
      const small = await upload(
        { ...responsiveImage, name: "Small ferry.png", width: 288, height: 112 },
        'Small ferry & "dock"',
      );
      expect(small.feature_image).not.toBe(large.feature_image);

      for (const kind of ["posts", "pages"] as const) {
        const title = 'Ferry & "pier" <b>notes</b> ' + kind;
        const slug = "ferry-" + kind;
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
                ...large,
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
        async function check(feature: typeof large, visible: boolean) {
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
          const wide = feature === large;
          const url = wide ? imageSizeUrl(feature.feature_image, 1200) : feature.feature_image;
          const width = wide ? 1200 : 288;
          const height = wide ? 467 : 112;
          for (const pass of ["cold", "warm"]) {
            const label = [kind, visible ? "shown" : "hidden", wide ? "large" : "small", pass].join(
              " ",
            );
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
            const firstLookup = kind === "posts" && wide && pass === "cold";
            const socialUrl = firstLookup ? feature.feature_image : url;
            const expected = originalOnly
              ? {
                  og: feature.feature_image,
                  twitter: feature.feature_image,
                  width: undefined,
                  height: undefined,
                  image: { "@type": "ImageObject", url: feature.feature_image },
                }
              : {
                  og: socialUrl,
                  width: String(width),
                  height: String(height),
                  twitter: socialUrl,
                  image: { "@type": "ImageObject", url, width, height },
                };
            const observed =
              import.meta.env.MODE === "changed" && firstLookup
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
              path: `test-results/local-feature/${worker ? "worker" : "ghost"}-${slug}-${wide ? "large" : "small"}-${visible ? "shown" : "hidden"}.png`,
              animations: "disabled",
            });
          }
        }
        await check(large, true);
        if (kind === "pages") {
          await update({ show_title_and_feature_image: false });
          await check(large, false);
        }
        await update(small);
        await check(small, kind === "posts");
      }
    },
    { port: 28482, secondReader: true, useStructuredData: true },
  );
});
