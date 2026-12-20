import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const documentWith = (...cards: object[]) =>
  JSON.stringify({
    root: {
      type: "root",
      direction: null,
      format: "",
      indent: 0,
      version: 1,
      children: cards.map((card) => ({ version: 1, ...card })),
    },
  });

// Adapted from kg-default-nodes/test/renderers. Check the saved representation
// separately from what the renderer omits, unwraps or escapes for web readers.
test("Card defaults, empty output and failed edits preserve the saved document", async () => {
  await withMemberPublication(
    async ({ page, password, read, origin }) => {
      const api = page.request;
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Missing publication key");
      const link = "https://example.com/sailings";
      const cards = [
        { type: "button", buttonText: "No destination", buttonUrl: "" },
        { type: "codeblock", code: "  ", caption: "No sample" },
        { type: "codeblock", code: 'if (tide < 3 && port > 2) return "Wait";' },
        { type: "horizontalrule" },
        {
          type: "callout",
          calloutEmoji: "",
          backgroundColor: "rgba(124, 139, 154, 0.13)",
          calloutText:
            '<p dir="ltr"><span>Last </span><strong class="italic line-through">ferry</strong><br><a href="' +
            link +
            '" rel="noopener">Details</a></p>',
        },
        { type: "button", buttonUrl: link, buttonText: "" },
      ];
      const html =
        '<pre><code>if (tide &lt; 3 &amp;&amp; port &gt; 2) return "Wait";</code></pre><hr>' +
        '<div class="kg-card kg-callout-card kg-callout-card-white"><div class="kg-callout-text">' +
        'Last <strong class="italic line-through">ferry</strong><br><a href="' +
        link +
        '" rel="noopener">Details</a></div></div>' +
        '<div class="kg-card kg-button-card kg-align-center"><a href="' +
        link +
        '" class="kg-btn kg-btn-accent">Button Title</a></div>';
      const lexical = documentWith(...cards);
      const publicHtml = html.replaceAll(link, link + "?ref=" + new URL(origin).hostname);
      const posts = admin + "posts/";
      const formats = "?formats=lexical,html";
      const create = await api.post(posts + formats, {
        data: { posts: [{ title: "Departure board", status: "published", lexical }] },
      });
      expect(create.status()).toBe(201);
      const [saved] = (await create.json()).posts;
      expect(saved.html).toBe(html);
      expect(JSON.parse(saved.lexical)).toEqual(JSON.parse(lexical));
      const path = posts + saved.id + "/" + formats;
      const updated_at = saved.updated_at;
      const edit = (fields: object) =>
        api.put(path, { data: { posts: [{ updated_at, ...fields }] } });
      const paths = [
        "/" + saved.slug + "/",
        "/ghost/api/content/posts/slug/" + saved.slug + "/?key=" + key,
      ];
      async function checkReaders(visible: boolean) {
        for (const warm of [false, true]) {
          for (const [index, path] of paths.entries()) {
            const response = await read(path);
            expect(response.status).toBe(200);
            if (worker)
              expect(response.headers.get("x-ghostflare-cache")).toBe(warm ? "HIT" : "MISS");
            const raw = await response.text();
            if (visible) {
              if (index === 0) expect(raw.includes(publicHtml)).toBe(true);
              else expect(JSON.parse(raw).posts[0].html).toBe(publicHtml);
            } else {
              for (const value of [link, "tide", "ferry"])
                expect(raw.includes(value), value).toBe(false);
            }
          }
        }
      }
      await checkReaders(true);
      const addresses = [
        origin + "/routes/",
        "https://example.com/?ref=already",
        "https://example.com/?source=board",
        "https://example.com/?utm_source=ferry",
        "https://notes.substack.com/p/article",
        "https://example.com/?ports=[1/2]#map",
        "https://example.com/?boat=1&copy-id=10",
      ];
      const samples = await api.post(posts + formats, {
        data: {
          posts: [
            {
              title: "Harbor links",
              status: "published",
              lexical: documentWith(
                ...addresses.map((buttonUrl, i) => ({
                  type: "button",
                  buttonUrl,
                  buttonText: "Link " + i,
                })),
              ),
            },
          ],
        },
      });
      expect(samples.status()).toBe(201);
      const [sample] = (await samples.json()).posts;
      const publicLinks = await read(
        "/ghost/api/content/posts/slug/" + sample.slug + "/?key=" + key + "&formats=html,plaintext",
      );
      const [links] = JSON.parse(await publicLinks.text()).posts;
      const ref = new URL(origin).hostname;
      // Parse the links as a browser would. Ghost's literal separator before
      // copy-id is read as the legacy &copy entity. Keep the real key on the Worker.
      const destinations = await page.evaluate((html: string) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        return Array.from(doc.links, (link) => link.getAttribute("href"));
      }, links.html);
      expect(destinations).toEqual([
        ...addresses.slice(0, -2),
        "https://example.com/?ports=[1/2]&ref=" + ref + "#map",
        "https://example.com/?boat=1" + (worker ? "&copy-id" : "©-id") + "=10&ref=" + ref,
      ]);
      // Adjacent buttons have no separator in Ghost's plain text representation.
      const labels = addresses.map((_, i) => "Link " + i).join("");
      expect([links.plaintext, links.excerpt]).toEqual([labels, labels]);
      const unknown = { type: "unknown-card", label: "Beyond the harbor" };
      const rejected: Array<{ type: string } & Record<string, unknown>> = [];
      if (worker) {
        // Do not persist markup or audience rules the Worker cannot render safely.
        rejected.push(
          unknown,
          { type: "toggle", heading: "Unported", content: "Keep me" },
          { type: "button", buttonUrl: "javascript:invalid" },
          { type: "callout", calloutText: '<a href="java&#x73;cript:invalid">Bad</a>' },
          { type: "codeblock", code: "sample", caption: '<img src="x" onerror="invalid">' },
          { type: "callout", calloutText: "Hidden", visibility: { emailOnly: true } },
          {
            type: "button",
            buttonUrl: link,
            visibility: {
              web: { nonMember: false, memberSegment: "status:free" },
              email: { memberSegment: "status:free,status:-free" },
            },
          },
        );
      }
      for (const card of rejected) {
        const result = await edit({ lexical: documentWith(...cards, card) });
        expect(result.status(), card.type).toBe(422);
        expect((await result.json()).errors[0].type).toBe("ValidationError");
      }
      const [unchanged] = (await (await api.get(path)).json()).posts;
      expect(unchanged).toMatchObject({ lexical: saved.lexical, html, updated_at });
      const restrict = await edit({ visibility: "members" });
      expect(restrict.status()).toBe(200);
      expect((await restrict.json()).posts[0].lexical).toBe(saved.lexical);
      await checkReaders(false);
      if (!worker) {
        const [current] = (await (await api.get(path)).json()).posts;
        const result = await edit({
          updated_at: current.updated_at,
          lexical: documentWith(...cards, unknown),
        });
        expect(result.status()).toBe(200);
        const [post] = (await result.json()).posts;
        expect(JSON.parse(post.lexical).root.children.at(-1)).toMatchObject(unknown);
        expect(post.html).toBe(html);
      }
    },
    { port: 2398, secondReader: true },
  );
});
