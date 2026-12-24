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

function paragraph(...children: object[]) {
  return { ...block, type: "paragraph", children };
}

function document(children: object[], html: string | null = null, plaintext?: string) {
  return {
    lexical: JSON.stringify({ root: { ...block, type: "root", children } }),
    html,
    plaintext,
  };
}

const noChildren = document([paragraph()]);
const emptyText = document([paragraph(leaf(""))]);
const spaces = paragraph(leaf("  "));
const linebreak = paragraph({ type: "linebreak", version: 1 });
const first = paragraph(leaf("First"));
const last = paragraph(leaf("Last"));
const padded = document(
  [paragraph(leaf("  First  ")), spaces, last, paragraph()],
  "<p>  First  </p><p>  </p><p>Last</p>",
  "First\n\n\n\nLast",
);
const ordinary = document([first, last], "<p>First</p><p>Last</p>", "First\n\nLast");
// Only the final paragraph disappears. The leading blank stays in HTML alone.
const spaced = document(
  [paragraph(), first, paragraph(leaf("")), last, paragraph(), spaces],
  "<p></p><p>First</p><p></p><p>Last</p><p></p>",
  "First\n\n\n\nLast\n\n",
);
// Direct writes keep the nested node. Koenig has its own cleanup when editing.
const nested = document(
  [paragraph(leaf("Leave "), paragraph(leaf("early", 1)), leaf(" today.")), linebreak],
  "<p>Leave <strong>early</strong> today.</p>",
  "Leave early today.",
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

function verify(entry: Entry, body: typeof spaced) {
  expect.soft(entry.html, entry.title + " rendered paragraphs").toBe(body.html);
  expect.soft(entry.excerpt, entry.title + " excerpt").toBe(body.plaintext ?? null);
  if (body.plaintext) {
    expect.soft(entry.plaintext, entry.title + " paragraph breaks").toBe(body.plaintext);
  } else {
    expect.soft("plaintext" in entry, entry.title + " omits empty plaintext").toBe(false);
  }
}

test("Direct writes preserve the Lexical tree and omit one final blank paragraph on render", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2705);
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
      "Paragraph client",
    );

    async function published(resource: Resource, saved: Entry, body: typeof spaced) {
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
      expect
        .soft(html, "Source body has exactly the saved paragraph boundaries")
        .toBe(body.html ?? "");
      return detail.html;
    }

    async function preview(post: Entry, body: typeof spaced) {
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
      expect
        .soft(preheader?.replace(/&#x2013;|&#8211;|&ndash;/g, "–"), "Free email preheader")
        .toBe(body.plaintext ?? post.title + " – ");
      if (body.html && body.plaintext) {
        const markup = html.replace(/\sstyle="[^"]*"/g, "").replace(/<\/p>\s+<p>/g, "</p><p>");
        expect.soft(markup.includes(body.html), "Email preserves paragraph markup").toBe(true);
        expect.soft(plaintext.includes(body.plaintext), "Email keeps paragraph breaks").toBe(true);
      }
    }

    for (const resource of ["posts", "pages"] as const) {
      const title = resource + " paragraph test";
      const draft = await one(resource, title, 201, () =>
        staff.post(admin + resource + "/?formats=" + formats, {
          data: { [resource]: [{ title, lexical: emptyText.lexical }] },
        }),
      );
      const path = admin + resource + "/" + draft.id + "/?formats=" + formats;
      const read = () => one(resource, "Reopen " + resource, 200, () => staff.get(path));
      const edit = (saved: Entry, body: typeof spaced) =>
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
      expect(draft.lexical).toBe(emptyText.lexical);
      verify(draft, emptyText);
      const reopened = await read();
      expect(reopened.lexical).toBe(emptyText.lexical);
      verify(reopened, emptyText);
      if (resource === "posts") await preview(reopened, emptyText);
      const empty = await edit(reopened, emptyText);
      expect(empty.lexical).toBe(emptyText.lexical);
      verify(empty, emptyText);
      await published(resource, empty, emptyText);
      let current = await read();
      expect(current.lexical, "Publishing keeps the empty leaf in the editable tree").toBe(
        emptyText.lexical,
      );
      verify(current, emptyText);
      for (const body of [
        noChildren,
        document([spaces]),
        document([linebreak]),
        ordinary,
        padded,
        spaced,
      ]) {
        current = await edit(current, body);
        expect(current.lexical).toBe(body.lexical);
        verify(current, body);
        if (resource === "posts" && body === padded) await preview(current, body);
      }
      const before = await read();
      expect(before.lexical).toBe(spaced.lexical);
      verify(before, spaced);
      const html = await published(resource, before, spaced);
      if (resource === "posts") await preview(before, spaced);
      const observed = changed ? html?.replace("<p></p>", "") : html;
      expect.soft(observed, "Content API retains the leading empty paragraph").toBe(spaced.html);

      const updated =
        resource === "posts"
          ? await adminClientCall("Integration writes nested paragraph", () =>
              posts.edit(
                { id: before.id, updated_at: before.updated_at, lexical: nested.lexical },
                { formats },
              ),
            )
          : await edit(before, nested);
      expect(updated.lexical).toBe(nested.lexical);
      verify(updated, nested);
      const stale = await checkedAdminJson<{ errors: { code: string }[] }>(
        "Reject stale replacement of nested paragraph",
        409,
        () =>
          staff.put(path, {
            data: {
              [resource]: [{ updated_at: "2018-01-01T00:00:00.000Z", lexical: ordinary.lexical }],
            },
          }),
      );
      expect(stale.errors[0].code).toBe("UPDATE_COLLISION");
      const saved = await read();
      expect(saved.updated_at).toBe(updated.updated_at);
      expect(saved.lexical).toBe(nested.lexical);
      verify(saved, nested);
      await published(resource, saved, nested);
      if (resource === "posts") await preview(saved, nested);
      const raw = changed ? saved.lexical?.replace("early", "late") : saved.lexical;
      expect.soft(raw, "Admin retains the nested text after a stale write").toBe(nested.lexical);

      const gated = document([
        paragraph(),
        { type: "paywall", version: 1 },
        paragraph(leaf("Private crossing")),
      ]);
      const restricted = await one(
        resource,
        "Save members-only article with a blank lead",
        200,
        () =>
          staff.put(path, {
            data: {
              [resource]: [
                { updated_at: saved.updated_at, visibility: "members", lexical: gated.lexical },
              ],
            },
          }),
      );
      expect(restricted.html).toContain("Private crossing");
      const route = "/ghost/api/content/" + resource + "/";
      for (const suffix of ["slug/" + saved.slug + "/", ""]) {
        const visible = await one(resource, "Read only the public paragraph", 200, () =>
          reader.get(route + suffix, {
            params: {
              key,
              formats: "html,plaintext",
              ...(suffix ? {} : { filter: "slug:" + saved.slug }),
            },
          }),
        );
        expect.soft(visible).toMatchObject({
          id: saved.id,
          access: false,
          html: "<p></p>",
          plaintext: "",
          excerpt: "",
        });
        expect(JSON.stringify(visible)).not.toContain("Private crossing");
      }
    }
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
