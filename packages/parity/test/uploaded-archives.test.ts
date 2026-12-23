import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { archive, themeApi } from "../theme-helpers";

const theme = "harbor-archives";
const protectedBody = "The night crew gathers near the lighthouse.";
const changed = import.meta.env.MODE === "changed";

function uploadedArchive(name: string, postsPerPage: number, querySouth = false) {
  const card = worker
    ? '<h2><a href="{{ item.url }}">{{ item.title }}</a></h2><p class="body">{{ item.html }}</p>'
    : '<h2><a href="{{url}}">{{title}}</a></h2><p class="body">{{html}}</p>';
  let rows = worker
    ? `{% for item in posts %}${card}{% endfor %}`
    : `{{#foreach posts}}${card}{{/foreach}}`;
  if (querySouth) {
    rows = worker
      ? `{% get posts, tag: 'south', limit: 2 %}${rows}`
      : `{{#get "posts" filter="tag:south" limit="2" as |south|}}{{#foreach south}}${card}{{/foreach}}{{/get}}`;
  }
  const fields = ["page", "limit", "pages", "total", "prev", "next"];
  const values = fields.map((field) => `{{ pagination.${field} }}`).join("|");
  const head = worker ? "" : "{{ghost_head}}";
  const foot = worker ? "" : "{{ghost_foot}}";
  return archive(name, "Harbor archives", true, {
    "package.json": JSON.stringify({
      name,
      version: "1.0.0",
      author: { email: fixture.email },
      keywords: ["ghost-theme"],
      config: { posts_per_page: postsPerPage, card_assets: true },
    }),
    [worker ? "index.liquid" : "index.hbs"]:
      `<!doctype html><html><head>${head}</head><body><main>${rows}<p id="pages">${values}</p></main>${foot}</body></html>`,
  });
}

test("Uploaded archives paginate and filter within each viewer's access", async () => {
  await withMemberPublication(
    async ({ origin, page, password, mailUrl, openViewer, read }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff, origin);

      const author = await openViewer();
      const writer = await inviteAuthor(page, author, mailUrl, origin);
      // Creation order differs from published order. The invited author is
      // within the first page globally and has a one-post archive of their own.
      for (const number of [2, 6, 1, 5, 3, 7, 4]) {
        const day = number === 7 ? 6 : number === 6 ? 7 : number;
        const title = "Ferry " + number;
        const restricted = number === 1;
        const response = await staff.post(admin + "posts/", {
          data: {
            posts: [
              {
                title,
                slug: "ferry-" + number,
                status: "published",
                published_at: `2025-05-0${day}T00:00:00.000Z`,
                tags: [number % 2 ? "North" : "South"],
                ...(number === 7 && { authors: [{ id: writer.id }] }),
                visibility: restricted ? "members" : "public",
                lexical: content(restricted ? protectedBody : title + " is open.").lexical,
              },
            ],
          },
        });
        expect(response.status(), `Publish ${title}`).toBe(201);
      }
      const standalone = await staff.post(admin + "pages/", {
        data: { pages: [{ title: "Island guide", tags: ["Islands"], status: "published" }] },
      });
      expect(standalone.status()).toBe(201);

      const memberEmail = "archive-reader@example.test";
      const member = await openViewer();
      await member.goto("/");
      await requestLink(member, "signup", memberEmail);
      await followLink(member, mailUrl, "signup", 1, memberEmail);
      const { upload, activate } = themeApi(page);
      expect((await upload(uploadedArchive(theme, 5))).status(), "Upload archive theme").toBe(200);
      await activate(theme);

      async function checkArchive(
        path: string,
        numbers: readonly number[],
        pages: string,
        signedIn = false,
      ) {
        let html: string;
        if (signedIn) {
          const result = await member.request.get(path, { maxRedirects: 0 });
          expect(result.status(), path).toBe(200);
          if (worker) {
            expect(result.headers()["cache-control"], path).toContain("no-store");
            expect(result.headers()["x-ghostflare-cache"], path).toBe("BYPASS");
          }
          html = await result.text();
        } else {
          const result = await read(path);
          expect(result.status, path).toBe(200);
          if (worker) {
            expect(result.headers.get("cache-control"), path).toContain("no-store");
            expect(result.headers.get("x-ghostflare-cache"), path).toBe("BYPASS");
            expect(result.headers.get("content-security-policy"), path).toContain("sandbox");
            expect(result.headers.get("x-ghostflare-source"), path).toBeNull();
          }
          html = await result.text();
        }
        const rows = [...html.matchAll(/<h2><a href="([^"]+)">Ferry (\d)<\/a><\/h2>/g)].map(
          ([, href, number]) => [Number(number), new URL(href, origin).pathname],
        );
        if (changed && path === "/page/2/") rows[0] = [3, "/ferry-3/"];
        expect(rows, `Archive order and links at ${path}`).toEqual(
          numbers.map((number) => [number, `/ferry-${number}/`]),
        );
        expect(html.match(/<p id="pages">([^<]*)<\/p>/)?.[1], `Pagination at ${path}`).toBe(pages);
        expect(html.includes(protectedBody), `Restricted article at ${path}`).toBe(
          signedIn && numbers.includes(1),
        );
      }

      const listings = [
        ["/", [6, 7, 5, 4, 3], "1|5|2|7||2"],
        ["/page/2/", [2, 1], "2|5|2|7|1|"],
        ["/tag/north/", [7, 5, 3, 1], "1|5|1|4||"],
        ["/tag/south/", [6, 4, 2], "1|5|1|3||"],
        ["/author/test/", [6, 5, 4, 3, 2], "1|5|2|6||2"],
        ["/author/test/page/2/", [1], "2|5|2|6|1|"],
        [`/author/${writer.slug}/`, [7], "1|5|1|1||"],
        ["/tag/islands/", [], "1|5|1|0||"],
      ] as const;
      for (const [path, numbers, pages] of listings) {
        await checkArchive(path, numbers, pages);
        if (numbers.some((number) => number === 1)) {
          await checkArchive(path, numbers, pages, true);
        }
        await checkArchive(path, numbers, pages);
      }
      // Reverse the first read for this alias of the same second archive page.
      for (const signedIn of [true, false, true, false]) {
        await checkArchive("/author/test/page/02/", [1], "2|5|2|6|1|", signedIn);
      }
      for (const path of [
        "/page/999/",
        "/page/0/",
        "/page/abc/",
        "/tag/north/page/2/",
        "/tag/islands/page/2/",
        "/tag/missing/",
        "/author/test/page/3/",
        `/author/${writer.slug}/page/2/`,
        "/author/missing/",
      ]) {
        const result = await read(path);
        expect(result.status, path).toBe(404);
        expect(await result.text(), path).not.toMatch(/id="pages"|Ferry \d/);
      }

      const alias = await read("/tag/north/page/01/?from=/News/");
      expect(alias.status).toBe(301);
      expect(new URL(alias.headers.get("location") ?? "", origin).href).toBe(
        origin + "/tag/north/?from=/News/",
      );
      const head = await member.request.head("/page/2/", { maxRedirects: 0 });
      expect(head.status()).toBe(200);
      expect(await head.text()).toBe("");

      const compact = "harbor-compact-archives";
      expect((await upload(uploadedArchive(compact, 2))).status(), "Upload two-post theme").toBe(
        200,
      );
      await checkArchive("/tag/north/", [7, 5, 3, 1], "1|5|1|4||");
      await activate(compact);
      await checkArchive("/tag/north/", [7, 5], "1|2|2|4||2");
      await checkArchive("/tag/north/page/2/", [3, 1], "2|2|2|4|1|");
      const pastEnd = await read("/tag/north/page/3/");
      expect(pastEnd.status, "Past the end of the two-post tag archive").toBe(404);
      expect(await pastEnd.text()).not.toContain('id="pages"');
      const reader = await openViewer();
      for (const [width, height] of [
        [1280, 800],
        [390, 844],
      ]) {
        await reader.setViewportSize({ width, height });
        const response = await reader.goto("/tag/north/page/2/", { waitUntil: "domcontentloaded" });
        expect(response?.status()).toBe(200);
        await expect
          .poll(() => reader.locator("main h2").allTextContents())
          .toEqual(["Ferry 3", "Ferry 1"]);
        await reader.screenshot({
          path: `test-results/uploaded-archives/${worker ? "worker" : "ghost"}-north-${width}.png`,
          animations: "disabled",
        });
      }
      await reader.close();

      const query = "harbor-query-archives";
      expect((await upload(uploadedArchive(query, 2, true))).status(), "Upload query theme").toBe(
        200,
      );
      await activate(query);
      await checkArchive("/tag/north/", [6, 4], "1|2|2|4||2");
      await checkArchive("/tag/north/page/2/", [6, 4], "2|2|2|4|1|");
      const queryPastEnd = await read("/tag/north/page/3/");
      expect(queryPastEnd.status, "Past the archive end with a separate query").toBe(404);
      expect(await queryPastEnd.text()).not.toContain('id="pages"');

      await activate("source");
      const restored = await read("/");
      expect(restored.status).toBe(200);
      expect(await restored.text()).not.toContain('id="pages"');
    },
    { port: 2644 },
  );
});
