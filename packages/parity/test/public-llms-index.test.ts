import { expect, test } from "vitest";
import { staffLogin } from "../comment-fixture";
import { singlePostFixture } from "../publication";
import { fixture } from "../fixture";
import { buildLexicalParagraph } from "../host/lexical";
import { admin, withMemberPublication, worker } from "../member-helpers";

const draft = {
  title: "Inland crossing",
  slug: "inland-crossing",
  body: "Unannounced return service.",
};
const entryLine = `- [${fixture.title}](<origin>/${fixture.slug}.md) - ${fixture.body}`;
// Pinned frontend/services/llms/service.js and e2e-frontend/llms-routes.test.js.
const expected = [
  `# ${fixture.site}`,
  "> Thoughts, stories and ideas.",
  "Public Ghost content for AI and LLM tooling. Use `/llms-full.txt` for consolidated page and post context.",
  "Append `.md` to any post or page URL to get the content in Markdown (for example, `/example-post.md`).",
  "",
  "## Pages",
  "_No public content available._",
  "",
  "## Posts",
  entryLine,
  "",
  "## Optional",
  "- [RSS Feed](<origin>/rss/)",
  "- [Sitemap](<origin>/sitemap.xml)",
  "- [Full content of pages and posts](<origin>/llms-full.txt)",
  "",
].join("\n");
const mode = import.meta.env.MODE;
const missing = worker && mode !== "strict";

test("Anonymous llms.txt index and well-known alias exclude unpublished articles", async () => {
  await withMemberPublication(
    async ({ page, password, read, origin }) => {
      const staff = page.request;
      await staffLogin(page, fixture.email, password);
      await singlePostFixture(staff, origin);
      // Only the reference seeds a public page on install.
      if (!worker) {
        const pages = admin + "pages/";
        const seeded = await staff.get(pages + "?filter=slug:about");
        expect(seeded.status()).toBe(200);
        const { pages: about } = await seeded.json();
        expect(about).toHaveLength(1);
        expect(about[0]).toMatchObject({ slug: "about", title: "About this site" });
        expect((await staff.delete(pages + about[0].id + "/")).status()).toBe(204);
      }
      const settings = await staff.get(admin + "settings/");
      expect(settings.status()).toBe(200);
      const rows = (await settings.json()).settings;
      const values = Object.fromEntries(
        rows.map(({ key, value }: { key: string; value: unknown }) => [key, value]),
      );
      expect(values.is_private).toBe(false);
      expect.soft(values.llms_enabled, "public index default").toBe(missing ? undefined : true);
      for (const post of [draft, fixture]) {
        const status = post === draft ? "draft" : "published";
        const response = await staff.post(admin + "posts/", {
          data: {
            posts: [
              {
                title: post.title,
                slug: post.slug,
                status,
                visibility: "public",
                lexical: buildLexicalParagraph(post.body),
              },
            ],
          },
        });
        expect(response.status()).toBe(201);
        expect((await response.json()).posts[0]).toMatchObject({
          title: post.title,
          slug: post.slug,
          status,
          visibility: "public",
        });
      }
      async function controls() {
        const article = await read("/" + fixture.slug + "/");
        expect(article.status, "published article").toBe(200);
        const html = await article.text();
        expect(html).toContain(fixture.title);
        expect(html).toContain(fixture.body);
        expect(html).toContain(`rel="canonical" href="${origin}/${fixture.slug}/"`);
        const denied = await read("/" + draft.slug + "/");
        expect(denied.status, "unpublished draft").toBe(404);
        expect(await denied.text()).not.toContain(draft.body);
      }
      await controls();
      async function observe(path: string) {
        const response = await read(path);
        const body = (await response.text()).replaceAll(origin, "<origin>");
        for (const token of [draft.title, draft.slug, draft.body])
          expect(body, path).not.toContain(token);
        return {
          status: response.status,
          type: response.headers.get("content-type"),
          cache: response.headers.get("cache-control"),
          link: response.headers.get("link"),
          location: response.headers.get("location"),
          body,
        };
      }
      const first = await observe("/llms.txt");
      const alias = await observe("/.well-known/llms.txt");
      expect(await observe("/llms.txt"), "repeat index").toEqual(first);
      expect(await observe("/.well-known/llms.txt"), "repeat alias").toEqual(alias);
      const comparedAlias = mode === "changed" ? { ...alias, status: 302 } : alias;
      expect.soft(comparedAlias, "well-known alias response").toEqual(first);
      const entry = first.body.split("\n").filter((line) => line.includes(fixture.title));
      if (missing) {
        const refusal = mode === "changed-entry" ? 200 : first.status;
        expect.soft(refusal, "missing index refusal").toBe(404);
        expect(entry).toEqual([]);
        expect(first).toMatchObject({
          status: 404,
          type: "text/html; charset=utf-8",
          cache: "private, no-store",
          link: null,
          location: null,
        });
        expect(first.body).toContain("<title>404 — Page not found</title>");
        expect(first.body).not.toContain(fixture.slug);
        expect(first.body).not.toContain(fixture.body);
        expect(first.body).not.toContain("## Posts");
      } else {
        const comparedEntry =
          mode === "changed-entry" ? entry.map((line) => line.replace(".md)", ".html)")) : entry;
        expect.soft(comparedEntry, "published Markdown destination").toEqual([entryLine]);
        const reference = {
          status: 200,
          type: "text/plain; charset=utf-8",
          cache: "public, max-age=3600",
          link: '</llms.txt>; rel="llms-txt", </llms-full.txt>; rel="llms-full-txt"',
          location: null,
          body: expected,
        };
        expect.soft(first, "pinned /llms.txt").toEqual(reference);
        expect.soft(alias, "pinned /.well-known/llms.txt").toEqual(reference);
      }
      await controls();
    },
    { port: 28632 },
  );
});
