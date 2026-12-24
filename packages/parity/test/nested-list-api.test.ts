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

const formats = "lexical,html,plaintext";
const block = { direction: "ltr", format: "", indent: 0, version: 1 };
const changed = import.meta.env.MODE === "changed";

function leaf(text: string, format = 0) {
  return { type: "extended-text", version: 1, detail: 0, format, mode: "normal", style: "", text };
}

function list(tag: "ol" | "ul", start: number, ...items: object[]) {
  return {
    ...block,
    type: "list",
    listType: tag === "ol" ? "number" : "bullet",
    tag,
    start,
    children: items.map((node, index) => ({
      ...block,
      type: "listitem",
      value: start + index,
      children: Array.isArray(node) ? node : [node],
    })),
  };
}

function document(node: object, html: string, plaintext: string) {
  return {
    lexical: JSON.stringify({ root: { ...block, type: "root", children: [node] } }),
    html,
    plaintext,
  };
}

const indented = document(
  list("ul", 1, list("ul", 1, leaf("Inside")), leaf("Outside")),
  "<ul><ul><li>Inside</li></ul><li>Outside</li></ul>",
  "    * Inside\n\n * Outside",
);
const spaced = document(
  list(
    "ul",
    1,
    list("ul", 1),
    leaf("Start"),
    list("ul", 1, [leaf("Line"), { type: "linebreak", version: 1 }, leaf("\u00a0Next")]),
  ),
  "<ul><ul></ul><li>Start<ul><li>Line<br>&nbsp;Next</li></ul></li></ul>",
  "   \n * Start\n   * Line\n     \u00a0Next",
);
const nested = document(
  list(
    "ol",
    9,
    leaf("North"),
    list("ul", 1, leaf("Pier", 1), list("ol", 2, leaf("Deck")), leaf("Cabin")),
    leaf("South"),
  ),
  '<ol start="9"><li>North<ul><li><strong>Pier</strong><ol start="2"><li>Deck</li></ol></li><li>Cabin</li></ul></li><li>South</li></ol>',
  " 9.  North\n     * Pier\n       2. Deck\n     * Cabin\n 10. South",
);

type Resource = "posts" | "pages";
type Entry = AdminPost & { plaintext?: string | null; excerpt?: string | null };

async function one(
  resource: Resource,
  label: string,
  status: number,
  action: () => Promise<APIResponse>,
) {
  const result = await checkedAdminJson<Record<Resource, Entry[]>>(label, status, action);
  expect(result[resource], label).toHaveLength(1);
  return result[resource][0];
}

function verify(entry: Entry, body: typeof nested) {
  expect.soft(entry.html, entry.title + " rendered lists").toBe(body.html);
  expect.soft(entry.excerpt, entry.title + " excerpt").toBe(body.plaintext);
  expect.soft(entry.plaintext, entry.title + " nested markers").toBe(body.plaintext);
}

test("Nested lists retain their order, numbering and indentation across publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2707);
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
      "List client",
    );

    async function published(resource: Resource, saved: Entry, body: typeof nested) {
      expect(saved.status).toBe("published");
      const path = "/ghost/api/content/" + resource + "/";
      const params = { key, formats: "html,plaintext" };
      const detail = await one(resource, "Content detail", 200, () =>
        reader.get(path + "slug/" + saved.slug + "/", { params }),
      );
      const browse = await one(resource, "Content browse", 200, () =>
        reader.get(path, { params: { ...params, filter: "slug:" + saved.slug } }),
      );
      for (const item of [detail, browse]) {
        expect(item.id).toBe(saved.id);
        verify(item, body);
      }
      const article = await reader.get("/" + saved.slug + "/");
      expect(article.status()).toBe(200);
      const html = (await article.text())
        .match(/<section class="gh-content[^"]*">([\s\S]*?)<\/section>/)?.[1]
        .trim();
      expect.soft(html, "Source body has exactly the saved list boundaries").toBe(body.html);
      return detail.html;
    }

    async function preview(post: Entry, body: typeof nested) {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Free email preview", 200, () =>
        staff.get(admin + "email_previews/posts/" + post.id + "/", {
          params: { member_status: "free" },
        }),
      );
      expect(email_previews).toHaveLength(1);
      const [{ html, plaintext }] = email_previews;
      const preheader = html.match(/<span\b[^>]*class="preheader"[^>]*>([^<]*)<\/span>/)?.[1];
      // Ghost encodes nonbreaking spaces as a numeric entity in email HTML.
      expect
        .soft(preheader?.replaceAll("&#xa0;", "\u00a0"), "Free email list indentation")
        .toBe(body.plaintext);
      const markup = html
        .replaceAll("&#xa0;", "&nbsp;")
        .replace(/\sstyle="[^"]*"/g, "")
        .replace(/>\s+</g, "><");
      expect.soft(markup.includes(body.html), "Free email list nesting").toBe(true);
      expect
        .soft(plaintext.includes("\n" + body.plaintext + "\n"), "Free email list markers")
        .toBe(true);
    }

    const breaks = await one("posts", "Save empty branch and nonbreaking space", 201, () =>
      staff.post(admin + "posts/?formats=" + formats, {
        data: { posts: [{ title: "Line breaks", lexical: spaced.lexical }] },
      }),
    );
    expect(breaks.lexical).toBe(spaced.lexical);
    verify(breaks, spaced);
    await preview(breaks, spaced);

    for (const resource of ["posts", "pages"] as const) {
      const title = resource + " nested list test";
      const draft = await one(resource, title, 201, () =>
        staff.post(admin + resource + "/?formats=" + formats, {
          data: { [resource]: [{ title, lexical: indented.lexical }] },
        }),
      );
      const path = admin + resource + "/" + draft.id + "/?formats=" + formats;
      const read = () => one(resource, "Reopen " + resource, 200, () => staff.get(path));
      const edit = (saved: Entry, body: typeof nested) =>
        one(resource, "Update " + resource, 200, () =>
          staff.put(path, {
            data: {
              [resource]: [
                { updated_at: saved.updated_at, lexical: body.lexical, status: "published" },
              ],
            },
          }),
        );
      expect(draft.status).toBe("draft");
      expect(draft.lexical).toBe(indented.lexical);
      verify(draft, indented);
      const reopened = await read();
      expect(reopened.lexical).toBe(indented.lexical);
      verify(reopened, indented);
      if (resource === "posts") await preview(reopened, indented);
      const updated =
        resource === "posts"
          ? await adminClientCall("Integration updates list and publishes", () =>
              posts.edit(
                {
                  id: reopened.id,
                  updated_at: reopened.updated_at,
                  lexical: nested.lexical,
                  status: "published",
                },
                { formats },
              ),
            )
          : await edit(reopened, nested);
      expect(updated.lexical).toBe(nested.lexical);
      verify(updated, nested);
      const stale = await checkedAdminJson<{ errors: { code: string }[] }>(
        "Reject stale replacement of nested list",
        409,
        () =>
          staff.put(path, {
            data: {
              [resource]: [{ updated_at: "2018-01-01T00:00:00.000Z", lexical: indented.lexical }],
            },
          }),
      );
      expect(stale.errors[0].code).toBe("UPDATE_COLLISION");
      const saved = await read();
      expect(saved.updated_at).toBe(updated.updated_at);
      expect(saved.lexical).toBe(nested.lexical);
      verify(saved, nested);
      const html = await published(resource, saved, nested);
      if (resource === "posts") await preview(saved, nested);
      const raw = changed ? saved.lexical?.replace("Deck", "Pier") : saved.lexical;
      expect.soft(raw, "Admin retains the nested text after a stale write").toBe(nested.lexical);

      const observed = changed ? html?.replace(' start="2"', "") : html;
      expect.soft(observed, "Content retains the innermost list start").toBe(nested.html);
    }
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
