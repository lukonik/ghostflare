import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const posts = admin + "posts/";
const article = {
  title: "Harbor dispatch",
  slug: "harbor-dispatch",
  body: "Maintenance finishes at sunrise.",
  excerpt: 'Notes from the "North & East" <b>desk</b>.',
};
const restricted = {
  title: "Crew briefing",
  slug: "crew-briefing",
  body: "The lantern crew assembles at the north gate.",
  excerpt: "A public notice about this week's crew briefing.",
};
const initial = {
  meta_title: "Original harbor title",
  meta_description: "Original harbor description.",
  og_title: "Original social card",
  og_description: "Original social description.",
  twitter_title: "Original Twitter card",
  twitter_description: "Original Twitter description.",
};
const edited = {
  meta_title: 'North & East "dispatch" <b>notes</b>',
  meta_description: 'Ferry repairs & "opening" <b>hours</b>.',
  og_title: 'Ferry & tug "bulletin" <b>today</b>',
  og_description: 'Read & share the "morning" <b>bulletin</b>.',
  twitter_title: 'Port & pier "updates" <b>today</b>',
  twitter_description: 'Share the "new" sailings & <b>notices</b>.',
};

async function publish(
  staff: Page,
  entry: typeof article,
  visibility: "public" | "members",
  metadata = {},
) {
  const response = await staff.request.post(posts, {
    data: {
      posts: [
        {
          title: entry.title,
          slug: entry.slug,
          custom_excerpt: entry.excerpt,
          lexical: content(entry.body).lexical,
          status: "published",
          visibility,
          ...metadata,
        },
      ],
    },
  });
  expect(response.status(), "Publish " + entry.title).toBe(201);
  return (await response.json()).posts[0] as { id: string; updated_at: string };
}

async function inspectHtml(page: Page, raw: string) {
  return page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const meta = (attribute: string) =>
      doc.head.querySelector("meta[" + attribute + "]")?.getAttribute("content");
    const schema = doc.head.querySelector('script[type="application/ld+json"]')?.textContent;
    return {
      metadata: {
        meta_title: doc.title,
        meta_description: meta('name="description"'),
        og_title: meta('property="og:title"'),
        og_description: meta('property="og:description"'),
        twitter_title: meta('name="twitter:title"'),
        twitter_description: meta('name="twitter:description"'),
      },
      canonical: doc.head.querySelector('link[rel="canonical"]')?.getAttribute("href"),
      ogUrl: meta('property="og:url"'),
      twitterUrl: meta('name="twitter:url"'),
      ogImage: meta('property="og:image"'),
      twitterImage: meta('name="twitter:image"'),
      excerpt: doc.querySelector(".gh-article-excerpt")?.textContent?.trim(),
      excerptMarkup: doc.querySelector(".gh-article-excerpt b") !== null,
      schemaText: schema,
      schema: schema && JSON.parse(schema),
    };
  }, raw);
}

test("Warm Source pages refresh edited sharing metadata and keep explicitly public excerpts", async () => {
  await withMemberPublication(
    async ({ origin, page: staff, password, openViewer, read }) => {
      const api = staff.request;
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const original = await publish(staff, article, "public", initial);
      const path = "/" + article.slug + "/";
      const permalink = origin + path;
      const editPath = posts + original.id + "/";
      const reader = await openViewer();
      const edit = (updated_at: string, values: object) =>
        api.put(editPath, { data: { posts: [{ updated_at, ...values }] } });

      async function articleHead(expected: typeof initial, warm: boolean) {
        const response = await read(path);
        expect(response.status, "Read Source article HTML").toBe(200);
        expect(response.headers.get("content-type")).toContain("text/html");
        if (worker) expect(response.headers.get("x-ghostflare-cache")).toBe(warm ? "HIT" : "MISS");
        const raw = await response.text();
        expect(raw).toContain("<p>" + article.body + "</p>");
        const parsed = await inspectHtml(reader, raw);
        expect(parsed.metadata).toEqual(expected);
        expect([parsed.canonical, parsed.ogUrl, parsed.twitterUrl]).toEqual([
          permalink,
          permalink,
          permalink,
        ]);
        expect(parsed).toMatchObject({
          excerpt: article.excerpt,
          excerptMarkup: false,
          schema: {
            "@type": "Article",
            headline: expected.meta_title,
            description: article.excerpt,
            url: permalink,
            mainEntityOfPage: permalink,
          },
        });
        expect(parsed.schemaText).not.toContain("<b>");
        expect(parsed.schemaText).not.toContain("&amp;");
        return raw;
      }

      await articleHead(initial, false);
      await articleHead(initial, true);
      const save = await edit(original.updated_at, edited);
      expect(save.status()).toBe(200);
      const {
        posts: [saved],
      } = await save.json();
      expect(saved).toMatchObject(edited);
      const updatedHtml = await articleHead(edited, false);
      expect(updatedHtml.includes(initial.meta_title)).toBe(false);
      expect(updatedHtml.includes(initial.og_description)).toBe(false);
      expect(updatedHtml.includes(initial.twitter_description)).toBe(false);
      expect(updatedHtml.includes("<b>hours</b>")).toBe(false);
      await articleHead(edited, true);

      const invalid = await edit(saved.updated_at, {
        meta_title: "Discarded title",
        og_description: "x".repeat(501),
      });
      expect(invalid.status()).toBe(422);
      expect((await invalid.json()).errors[0].type).toBe("ValidationError");
      const stored = await api.get(editPath);
      expect(stored.status()).toBe(200);
      expect((await stored.json()).posts[0]).toMatchObject({
        ...edited,
        updated_at: saved.updated_at,
      });
      await articleHead(edited, true);

      const cleared = Object.fromEntries(Object.keys(edited).map((key) => [key, null]));
      const reset = await edit(saved.updated_at, cleared);
      expect(reset.status()).toBe(200);
      expect((await reset.json()).posts[0]).toMatchObject(cleared);
      await articleHead(
        {
          meta_title: article.title,
          meta_description: article.excerpt,
          og_title: article.title,
          og_description: article.excerpt,
          twitter_title: article.title,
          twitter_description: article.excerpt,
        },
        false,
      );

      const custom = {
        canonical_url: "https://example.test/dispatch/?origin=coast&part=2",
        og_image: "https://example.test/harbor.jpg",
        twitter_image: "https://example.test/ship.jpg",
      };
      const version = (await (await api.get(editPath)).json()).posts[0].updated_at;
      const social = await edit(version, custom);
      expect(social.status()).toBe(200);
      expect((await social.json()).posts[0]).toMatchObject(custom);
      const html = await (await read(path)).text();
      expect(await inspectHtml(reader, html)).toMatchObject({
        canonical: custom.canonical_url,
        ogUrl: custom.canonical_url,
        twitterUrl: custom.canonical_url,
        ogImage: custom.og_image,
        twitterImage: custom.twitter_image,
        schema: { url: permalink, mainEntityOfPage: permalink },
      });
      if (worker) {
        await reader.goto(path);
        await reader.locator(".gh-button-share").click();
        const dialog = reader.locator("#share");
        await dialog.waitFor({ state: "visible" });
        expect(await dialog.getByLabel("Link to this post").inputValue()).toBe(
          custom.canonical_url,
        );
        const email = await dialog
          .getByRole("link", { name: "Email this post" })
          .getAttribute("href");
        expect(new URL(email!).searchParams.get("subject")).toBe(article.title);
        expect(new URL(email!).searchParams.get("body")).toBe(
          article.title + "\n\n" + custom.canonical_url,
        );
        const linkedIn = await dialog.getByRole("link", { name: "LinkedIn" }).getAttribute("href");
        expect(new URL(linkedIn!).searchParams.get("url")).toBe(custom.canonical_url);
      }

      await publish(staff, restricted, "members");
      const restrictedResponse = await read("/" + restricted.slug + "/");
      expect(restrictedResponse.status).toBe(200);
      const restrictedHtml = await restrictedResponse.text();
      expect(restrictedHtml).toContain("This post is for subscribers only");
      expect(restrictedHtml).not.toContain("The lantern crew");
      expect(await inspectHtml(reader, restrictedHtml)).toMatchObject({
        excerpt: restricted.excerpt,
        metadata: {
          meta_description: restricted.excerpt,
          og_description: restricted.excerpt,
          twitter_description: restricted.excerpt,
        },
        schema: { description: restricted.excerpt },
      });
      const home = await read("/");
      expect(home.status).toBe(200);
      const homeHtml = await home.text();
      expect(homeHtml).not.toContain("The lantern crew");
      const key = homeHtml.match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Source exposes a public Content API key");
      const result = await read(
        "/ghost/api/content/posts/slug/" + restricted.slug + "/?formats=html,plaintext&key=" + key,
      );
      expect(result.status).toBe(200);
      const keyed = await result.text();
      expect(keyed).not.toContain("The lantern crew");
      expect(JSON.parse(keyed).posts[0]).toMatchObject({
        title: restricted.title,
        access: false,
        visibility: "members",
        custom_excerpt: restricted.excerpt,
        excerpt: "",
        html: "",
        plaintext: "",
      });
    },
    { port: 2486, secondReader: true, useStructuredData: true },
  );
});
