import { randomUUID } from "node:crypto";
import { request, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const formats = "mobiledoc,lexical,html,plaintext";
const changed = import.meta.env.MODE === "changed";
const blank = { code: "  ", caption: "Unused sample" };
const plain = { code: "First crossing" };
const initial = { code: "await ferry()", caption: "Morning crossing" };
const revised = {
  code: 'if (a < 2 && b > 1) {\n  return "Wait";\n}',
  language: "js",
  caption: "Later <strong>crossing</strong>",
};
const first = "<pre><code>First crossing</code></pre>";
const last =
  '<pre><code class="language-js">if (a &lt; 2 &amp;&amp; b &gt; 1) {\n  return "Wait";\n}</code></pre>';
const firstHtml =
  first +
  '<hr><figure class="kg-card kg-code-card"><pre><code>await ferry()</code></pre><figcaption>Morning crossing</figcaption></figure>';
const revisedHtml =
  first +
  '<hr><figure class="kg-card kg-code-card">' +
  last +
  "<figcaption>Later <strong>crossing</strong></figcaption></figure>";
const revisedText = "First crossing\n\n" + revised.code;

function mobiledoc(cards: unknown[]) {
  return JSON.stringify({
    version: "0.3.1",
    ghostVersion: "4.0",
    atoms: [],
    markups: [],
    cards,
    sections: cards.map((_, index) => [10, index]),
  });
}

function samples(body: object) {
  return mobiledoc([
    ["code", { version: 1, ...blank }],
    ["code", { version: 1, ...plain }],
    ["hr", { version: 1 }],
    ["code", { version: 1, ...body }],
  ]);
}

// Check the saved payload independently of the omitted and wrapped cards.
function converted(body: object) {
  return JSON.stringify({
    root: {
      children: [
        { type: "codeblock", version: 1, ...blank },
        { type: "codeblock", version: 1, ...plain },
        { type: "horizontalrule", version: 1 },
        { type: "codeblock", version: 1, ...body },
      ],
      direction: null,
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  });
}

function checkPreview(html: string, plaintext: string) {
  // Ghost inlines the newsletter CSS and encodes quotes in text nodes.
  const normalized = html.replace(/ style="[^"]*"/g, "").replaceAll("&quot;", '"');
  expect
    .soft(normalized.includes(first + '<table class="kg-card kg-hr-card" role="presentation"'))
    .toBe(true);
  const divider =
    html.match(
      /<table class="kg-card kg-hr-card"[^>]*>.*?<\/table><\/td><\/tr><\/tbody><\/table>/s,
    )?.[0] ?? "";
  expect.soft(divider).toMatch(/<hr [^>]*display: none;/);
  expect
    .soft(divider)
    .toMatch(
      /<table class="kg-hr" role="presentation"[^>]*><tbody><tr><td [^>]*border-top: 1px solid #e0e7eb/,
    );
  const wrapped =
    '<div class="kg-card kg-code-card">' +
    last +
    '<div class="kg-card-figcaption">Later <strong>crossing</strong></div></div>';
  expect.soft(normalized.includes("</table>" + wrapped)).toBe(true);
  const excerpt =
    "First crossing\n\n----------------------------------------\n\n\u00a0\n\n" +
    revised.code +
    "\n\nLater crossing";
  const observed = changed ? plaintext.replace('  return "Wait";', 'return "Wait";') : plaintext;
  expect
    .soft(observed.includes(excerpt), "Email preserves code indentation, rule and caption")
    .toBe(true);
  for (const body of [html, plaintext]) {
    expect(body.includes(blank.caption)).toBe(false);
    expect(body.includes(initial.caption)).toBe(false);
  }
}

test("Admin converts code and divider cards and preserves their web and email wrappers", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2731);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const reader = await request.newContext({ baseURL: origin });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const { posts, contentKey: key } = await adminIntegration(
      { request: staff },
      origin,
      password,
      "Legacy cards",
    );
    for (const resource of ["posts", "pages"] as const) {
      const collection = admin + resource + "/";
      async function one(label: string, status: number, action: () => Promise<APIResponse>) {
        const result = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
          resource + " " + label,
          status,
          action,
        );
        return result[resource][0];
      }
      const create = (title: string, body: string) =>
        one(title, 201, () =>
          staff.post(collection, {
            params: { formats },
            data: { [resource]: [{ title, mobiledoc: body }] },
          }),
        );
      const draft = await create("Ferry samples " + resource, samples(initial));
      const path = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(path));
      const put = (saved: AdminPost, input: object) =>
        staff.put(path, { data: { [resource]: [{ updated_at: saved.updated_at, ...input }] } });
      const edit = (saved: AdminPost, input: object) => one("edit", 200, () => put(saved, input));
      const before = {
        lexical: converted(initial),
        html: firstHtml,
        mobiledoc: null,
        plaintext: "First crossing\n\nawait ferry()",
      };
      expect(draft).toMatchObject(before);
      const title = "Boarding " + resource;
      const renamed = await edit(draft, { title });
      expect(renamed).toMatchObject({ ...before, title });
      expect(await read()).toMatchObject({ ...before, title, updated_at: renamed.updated_at });
      const body = samples(revised);
      const updated =
        resource === "posts"
          ? await adminClientCall("Integration replaces a code sample", () =>
              posts.edit(
                { id: draft.id, updated_at: renamed.updated_at, mobiledoc: body },
                { formats },
              ),
            )
          : await edit(renamed, { mobiledoc: body });
      const after = {
        title,
        lexical: converted(revised),
        html: revisedHtml,
        mobiledoc: null,
        plaintext: revisedText,
        excerpt: revisedText,
      };
      expect.soft(updated).toMatchObject(after);
      const saved = await read();
      expect.soft(saved).toMatchObject({ ...after, updated_at: updated.updated_at });
      const observed = changed ? saved.lexical?.replace("horizontalrule", "hr") : saved.lexical;
      expect.soft(observed, resource + " preserves the converted divider").toBe(after.lexical);
      const stale = "2018-01-01T00:00:00.000Z";
      const conflict = await checkedAdminJson<{ errors: object[] }>(
        "Stale code replacement",
        409,
        () => put(saved, { mobiledoc: samples(initial), updated_at: stale }),
      );
      expect(conflict.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject({ ...after, updated_at: saved.updated_at });
      const invalid = await checkedAdminJson<{ errors: object[] }>(
        "Invalid card reference",
        422,
        () =>
          put(saved, { mobiledoc: JSON.stringify({ ...JSON.parse(body), sections: [[10, 99]] }) }),
      );
      expect(invalid.errors).toMatchObject([
        { type: "ValidationError", context: "Invalid mobiledoc structure." },
      ]);
      expect.soft(await read()).toMatchObject({ ...after, updated_at: saved.updated_at });
      const preview = await reader.get("/p/" + saved.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      expect((await preview.text()).includes(revisedHtml)).toBe(true);
      if (resource === "posts") {
        const { email_previews } = await checkedAdminJson<{
          email_previews: { html: string; plaintext: string }[];
        }>("Free post email", 200, () =>
          staff.get(admin + "email_previews/posts/" + saved.id + "/?member_status=free"),
        );
        checkPreview(email_previews[0].html, email_previews[0].plaintext);
      }

      async function publicRead(item: AdminPost, published: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + item.slug + "/",
          { params: { key, formats: "html,plaintext" } },
        );
        const page = await reader.get("/" + item.slug + "/");
        expect(api.status()).toBe(published ? 200 : 404);
        expect(page.status()).toBe(published ? 200 : 404);
        if (published) {
          const entry = (await api.json())[resource][0];
          expect
            .soft(entry)
            .toMatchObject({ id: item.id, html: revisedHtml, plaintext: revisedText });
          expect(entry).not.toHaveProperty("lexical");
          expect(entry).not.toHaveProperty("mobiledoc");
          expect((await page.text()).includes(revisedHtml)).toBe(true);
        } else {
          for (const response of [page, api])
            expect((await response.text()).includes(plain.code)).toBe(false);
        }
      }
      await publicRead(saved, false);
      const published = await edit(saved, { status: "published" });
      expect.soft(published).toMatchObject(after);
      await publicRead(published, true);
      const empty = await create(
        "Empty " + resource,
        mobiledoc([["code", { code: "", caption: "Omitted" }]]),
      );
      expect(empty).toMatchObject({ html: null, mobiledoc: null, excerpt: null });
      expect(empty).not.toHaveProperty("plaintext");
      const spaces = "  let  a = 1;\n\n\n  b();  ";
      const optional = await create(
        "Nullable " + resource,
        mobiledoc([
          ["code", { code: null }],
          ["code", { code: spaces, caption: null, language: null }],
        ]),
      );
      expect(optional).toMatchObject({
        html: "<pre><code>" + spaces + "</code></pre>",
        plaintext: spaces,
        excerpt: spaces,
      });
      expect(JSON.parse(optional.lexical!).root.children).toEqual([
        { type: "codeblock", code: null },
        { type: "codeblock", code: spaces, caption: null, language: null },
      ]);

      const lines = "  one\r\n  two\rthree";
      const link = '<a href="/abc/">see</a>';
      const absolute = '<a href="' + origin + '/abc/">see</a>';
      const contacts = ' <a href="mailto:local@example.test">contact</a> <a href="">blank</a> end';
      const mixed = mobiledoc([
        ["code", { code: lines, language: "foo'bar", caption: "<p> </p>" }],
        ["code", { code: "Second", caption: "<br>" }],
        ["code", { code: "Third", caption: link + contacts }],
      ]);
      const special = await create("Line endings " + resource, mixed);
      expect.soft(special).toMatchObject({
        plaintext: lines + "\n\nSecond\n\nThird",
        excerpt: lines + "\n\nSecond\n\nThird",
      });
      expect.soft(special.html).toContain(`<code class="language-foo'bar">${lines}</code>`);
      expect.soft(special.html).toContain("<figcaption>" + absolute + contacts + "</figcaption>");
      expect.soft(JSON.parse(special.lexical!).root.children[2].caption).toBe(absolute + contacts);
      if (resource === "posts") {
        const { email_previews } = await checkedAdminJson<{
          email_previews: { plaintext: string }[];
        }>("Line endings and blank captions", 200, () =>
          staff.get(admin + "email_previews/posts/" + special.id + "/?member_status=free"),
        );
        const text =
          lines +
          "\n\n\n\nSecond\n\n\nThird\n\nsee [" +
          origin +
          "/abc/] contact [local@example.test] blank end";
        expect
          .soft(
            email_previews[0].plaintext.includes(text),
            "Preformatted line endings and blank captions",
          )
          .toBe(true);
      }
      // The next edit comes from a Lexical client. Only the root-relative
      // link in the caption expands. The sample itself is literal text.
      const specialPath = collection + special.id + "/?formats=" + formats;
      const direct = JSON.parse(special.lexical!);
      const sample = direct.root.children[2];
      sample.caption = link + contacts;
      for (const input of [{ mobiledoc: mixed }, { lexical: JSON.stringify(direct) }]) {
        const collision = await checkedAdminJson<{ errors: object[] }>(
          "Compare relative caption before resolving links",
          409,
          () => staff.put(specialPath, { data: { [resource]: [{ updated_at: stale, ...input }] } }),
        );
        expect(collision.errors).toMatchObject([
          {
            type: "UpdateCollisionError",
            details: { changedFields: ["lexical"], serverUpdatedAt: special.updated_at },
          },
        ]);
      }
      const retry = await one("retry saved absolute caption", 200, () =>
        staff.put(specialPath, {
          data: { [resource]: [{ updated_at: stale, lexical: special.lexical }] },
        }),
      );
      expect(retry).toMatchObject({
        lexical: special.lexical,
        html: special.html,
        updated_at: special.updated_at,
      });
      sample.code = link;
      const other = ' <a href="//example.test/abc/">outside</a> <a href="#dock">jump</a>';
      sample.caption = link + other;
      const replacement = await one("direct Lexical code edit", 200, () =>
        staff.put(specialPath, {
          data: {
            [resource]: [{ updated_at: special.updated_at, lexical: JSON.stringify(direct) }],
          },
        }),
      );
      expect(JSON.parse(replacement.lexical!).root.children[2]).toMatchObject({
        code: link,
        caption: absolute + other,
      });
      expect(replacement.html).toContain('<code>&lt;a href="/abc/"&gt;see&lt;/a&gt;</code>');
    }
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
