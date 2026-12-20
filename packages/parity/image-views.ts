import type { Page } from "playwright";
import { expect } from "vitest";
import { fixture } from "./fixture";
import { worker } from "./member-helpers";

interface ImagePost {
  slug: string;
  title: string;
  src: string;
  edited: string;
  uuid: string;
}

type View = "public" | "draft" | "member" | "denied";

export function imageViews(post: ImagePost, id: string, key: string) {
  const path = "/" + post.slug + "/";
  const api = "/ghost/api/content/posts/";
  const filename = new URL(post.src).pathname.split("/").pop()!;
  function hidden(raw: string, surface: string) {
    for (const value of [filename, "The morning ferry", "Boarding now."]) {
      expect(raw.includes(value), "Protected image or text in " + surface).toBe(false);
    }
  }

  return async function read(viewer: Page, view: View, warm = false) {
    const draft = view === "draft";
    const full = view === "public" || view === "member";
    function check(
      code: number,
      headers: Record<string, string>,
      surface: string,
      single: boolean,
    ) {
      expect(code, surface + " " + view).toBe(single && draft ? 404 : 200);
      if (worker && (warm || view === "member")) {
        expect(headers["x-ghostflare-cache"], surface + " " + view).toBe(
          view === "member" ? "BYPASS" : "HIT",
        );
      }
    }
    for (const url of [api, api + "slug" + path]) {
      const response = await viewer.request.get(url, { params: { key }, maxRedirects: 0 });
      check(response.status(), response.headers(), url, url !== api);
      const raw = await response.text();
      // Ghost serializes the UUID on published rows. The pilot keeps this
      // shareable draft capability private pending G06 and API field review.
      if (draft || worker) expect(raw.includes(post.uuid)).toBe(false);
      else expect(JSON.parse(raw).posts[0].uuid === post.uuid).toBe(true);
      if (view !== "public") {
        const sample =
          view === "denied" && warm && import.meta.env.MODE === "changed" ? raw + post.src : raw;
        hidden(sample, url + " JSON");
      }
      if (draft) {
        expect(raw.includes(post.title)).toBe(false);
        if (url === api) expect(JSON.parse(raw).posts).toHaveLength(0);
      } else {
        expect(JSON.parse(raw).posts).toMatchObject([
          {
            id,
            title: post.title,
            slug: post.slug,
            access: view === "public",
            html: view === "public" ? post.edited : "",
          },
        ]);
      }
    }
    for (const url of ["/", path]) {
      const response = await viewer.goto(url);
      check(response!.status(), response!.headers(), url, url === path);
      const raw = await response!.text();
      for (const body of [raw, await viewer.content()]) {
        expect(body.includes(post.uuid)).toBe(false);
        expect(body.includes(post.title), url + " title").toBe(!draft);
        if (!full) hidden(body, url + " HTML or DOM");
      }
      if (draft) continue;
      if (worker)
        expect(await viewer.locator("html").getAttribute("data-theme")).toBe("ferry-source");
      expect(await viewer.locator('link[rel="canonical"]').getAttribute("href")).toBe(viewer.url());
      if (url === "/") {
        const card = viewer.locator(".gh-card").filter({ hasText: post.title });
        expect(await card.count()).toBe(1);
        expect(await card.locator(".gh-card-excerpt").allTextContents()).toEqual(
          full ? [fixture.body + " Boarding now."] : [],
        );
      } else {
        expect(await viewer.title()).toBe(post.title);
        expect(await viewer.locator("h1.gh-article-title").innerText()).toBe(post.title);
        expect(await viewer.locator(".gh-article-author-name a").first().innerText()).toBe(
          fixture.name,
        );
        const picture = viewer.locator(".gh-content img.kg-image");
        if (full) {
          expect(raw.includes(post.edited)).toBe(true);
          expect(await picture.getAttribute("src")).toBe(post.src);
          await picture.evaluate((el: HTMLImageElement) => el.decode());
          expect(await picture.isVisible()).toBe(true);
        } else {
          expect(await picture.count()).toBe(0);
          expect(await viewer.locator(".gh-post-upgrade-cta").isVisible()).toBe(true);
        }
      }
      if (warm) {
        for (const viewport of [
          { width: 1280, height: 800 },
          { width: 390, height: 844 },
        ]) {
          await viewer.setViewportSize(viewport);
          await viewer.evaluate(() => document.fonts.ready.then(() => true));
          expect(
            await viewer.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          ).toBe(0);
          const desktop = viewport.width === 1280;
          if (url === "/") {
            const card = await viewer.locator(".gh-card-title").boundingBox();
            const y = view === "member" ? (desktop ? 184 : 148) : desktop ? 707 : 686;
            expect(Math.abs(card!.y - y), view + " listing title position").toBeLessThan(2);
          } else {
            const element = viewer.locator(
              full ? ".gh-content img.kg-image" : ".gh-post-upgrade-cta",
            );
            const box = await element.boundingBox();
            const target = full
              ? desktop
                ? [496, 414, 288, 112]
                : [51, 360, 288, 112]
              : desktop
                ? [280, 338, 720, 229]
                : [25, 257, 341, 262];
            for (const [i, prop] of (["x", "y", "width", "height"] as const).entries()) {
              expect(Math.abs(box![prop] - target[i]), view + " article " + prop).toBeLessThan(2);
            }
          }
          await viewer.screenshot({
            path:
              "test-results/pilot/" +
              (worker ? "worker" : "ghost") +
              "-" +
              view +
              "-" +
              (url === "/" ? "home" : "post") +
              "-" +
              viewport.width +
              ".png",
            animations: "disabled",
          });
        }
      }
    }
  };
}
