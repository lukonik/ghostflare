import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { buildLexicalParagraph } from "../host/lexical";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { createResponsiveImage } from "../responsive-fixture";

const alt = "Ferry at sunrise";
const first = "Board at seven.";
const last = "Return at sunset.";

async function inspectBody(page: Page, html: string) {
  return page.evaluate((source) => {
    // Template contents have no browsing context, even for images.
    const template = document.createElement("template");
    template.innerHTML = source;
    const body = template.content;
    const caption = body.querySelector("figure > figcaption");
    const anchors = caption?.querySelectorAll("a");
    const anchor = anchors?.length === 1 ? anchors[0] : null;
    return {
      order: Array.from(body.children, (node) => node.localName),
      paragraphs: Array.from(body.querySelectorAll("p"), (p) => p.textContent),
      images: Array.from(body.querySelectorAll("img"), (img) => ({
        position: Array.from(body.children).findIndex((node) => node.contains(img)),
        src: img.getAttribute("src"),
        alt: img.getAttribute("alt"),
        href: img.closest("a")?.getAttribute("href") ?? null,
      })),
      caption: caption?.textContent,
      destination: anchor?.getAttribute("href"),
      bold: anchor?.querySelector("strong")?.textContent,
    };
  }, html);
}

async function feedItem(page: Page, xml: string, link: string, id: string) {
  return page.evaluate(
    ({ xml, link, id }) => {
      const feed = new DOMParser().parseFromString(xml, "application/xml");
      if (feed.querySelector("parsererror")) throw new Error("Invalid RSS XML");
      const items = Array.from(feed.querySelectorAll("channel > item")).filter(
        (item) =>
          item.querySelector("link")?.textContent === link ||
          item.querySelector("guid")?.textContent === id,
      );
      return items.map((item) => {
        const encoded = item.getElementsByTagNameNS(
          "http://purl.org/rss/1.0/modules/content/",
          "encoded",
        );
        if (encoded.length !== 1) throw new Error("Expected one encoded body");
        return {
          link: item.querySelector("link")?.textContent,
          guid: item.querySelector("guid")?.textContent,
          media: Array.from(
            item.getElementsByTagNameNS("http://search.yahoo.com/mrss/", "content"),
            (node) => ({
              url: node.getAttribute("url"),
              medium: node.getAttribute("medium"),
            }),
          ),
          html: encoded[0].textContent ?? "",
        };
      });
    },
    { xml, link, id },
  );
}

// #272: run the strict Worker comparison with PARITY_WORKER=1 and --mode image-rss.
test.skipIf(worker && import.meta.env.MODE !== "image-rss")(
  "Adding and clearing a feature image preserves the linked caption in RSS",
  async () => {
    await withMemberPublication(
      async ({ page, openViewer, origin, password }) => {
        const staff = page.request;
        const login = await staff.post(admin + "session/", {
          data: { username: fixture.email, password },
        });
        expect(login.status()).toBe(201);
        const viewer = await openViewer();
        const reader = viewer.request;
        const key = (await (await reader.get("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
        assert(key);
        async function upload(name: string, width: number) {
          const file = await createResponsiveImage(page, {
            name,
            mimeType: "image/png",
            width,
            height: 350,
          });
          const result = await staff.post(admin + "images/upload/", { multipart: { file } });
          expect(result.status()).toBe(201);
          const src: string = (await result.json()).images[0].url;
          expect(new URL(src).origin).toBe(origin);
          return src;
        }
        const src = await upload("boarding.png", 900);
        const feature = await upload("harbor.png", 800);
        expect(feature).not.toBe(src);
        const href = origin + "/boarding/";
        const destination = origin + "/times/";
        const image = {
          type: "image",
          version: 1,
          src,
          alt,
          href,
          width: 900,
          height: 350,
          cardWidth: "regular",
          caption: `<a href="${destination}"><strong>Ferry times</strong></a>`,
        };
        const document = JSON.parse(buildLexicalParagraph(first));
        document.root.children.push(
          image,
          JSON.parse(buildLexicalParagraph(last)).root.children[0],
        );
        const lexical = JSON.stringify(document);
        const posts = admin + "posts/";
        const draft = await staff.post(posts, {
          data: { posts: [{ title: fixture.title, slug: fixture.slug, status: "draft", lexical }] },
        });
        expect(draft.status()).toBe(201);
        const [{ id, updated_at, slug }] = (await draft.json()).posts;
        const link = origin + "/" + slug + "/";
        async function feed(warm = false) {
          const response = await reader.get("/rss/", { maxRedirects: 0 });
          expect(response.status()).toBe(200);
          if (worker)
            expect.soft(response.headers()["x-ghostflare-cache"]).toBe(warm ? "HIT" : "MISS");
          return feedItem(viewer, await response.text(), link, id);
        }
        expect(await feed()).toEqual([]);
        expect(await feed(true)).toEqual([]);
        const original = {
          order: ["p", "figure", "p"],
          paragraphs: [first, last],
          images: [{ position: 1, src, alt, href }],
          caption: "Ferry times",
          destination,
          bold: "Ferry times",
        };
        const empty = { feature_image: null, feature_image_alt: null };
        const cover = { feature_image: feature, feature_image_alt: "Harbor entrance" };
        let revision = updated_at;
        for (const [stage, fields] of [
          ["published", empty],
          ["featured", cover],
          ["cleared", empty],
        ] as const) {
          const saved = await staff.put(posts + id + "/", {
            data: { posts: [{ updated_at: revision, status: "published", ...fields }] },
          });
          expect(saved.status()).toBe(200);
          revision = (await saved.json()).posts[0].updated_at;
          const adminRead = await staff.get(posts + id + "/?formats=lexical,html");
          const contentRead = await reader.get("/ghost/api/content/posts/" + id + "/", {
            params: { key },
          });
          for (const response of [adminRead, contentRead]) {
            expect(response.status()).toBe(200);
            const [post] = (await response.json()).posts;
            if (response === adminRead) {
              expect.soft(JSON.parse(post.lexical).root.children[1], stage).toMatchObject({
                type: "image",
                src,
                alt,
                href,
                caption: image.caption,
              });
            }
            expect.soft(post, stage).toMatchObject({ id, url: link, ...fields });
            expect.soft(await inspectBody(viewer, post.html), stage).toEqual(original);
          }
          // generate-feed.js sets the title on every RSS image, including the body card.
          const expected = fields.feature_image
            ? {
                ...original,
                order: ["img", ...original.order],
                images: [
                  { position: 0, src: feature, alt: fixture.title, href: null },
                  { position: 2, src, alt: fixture.title, href },
                ],
              }
            : original;
          for (const pass of ["cold", "warm"]) {
            const label = stage + " " + pass + " " + link;
            const items = await feed(pass === "warm");
            expect(items, label).toHaveLength(1);
            const [item] = items;
            expect(item.link, label).toBe(link);
            expect(item.guid, label).toBe(id);
            const body = await inspectBody(viewer, item.html);
            const observed =
              import.meta.env.MODE === "changed" && stage === "featured" && pass === "cold"
                ? { ...body, destination: href }
                : body;
            expect.soft({ media: item.media, body: observed }, label).toEqual({
              media: fields.feature_image ? [{ url: feature, medium: "image" }] : [],
              body: expected,
            });
          }
        }
      },
      { port: 28472 },
    );
  },
);
