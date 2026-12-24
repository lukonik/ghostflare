import { randomUUID } from "node:crypto";
import { request, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const formats = "mobiledoc,lexical,html,plaintext";
const changed = import.meta.env.MODE === "changed";

function mobiledoc(sections: unknown, markups = [["strong"]]) {
  return JSON.stringify({
    version: "0.3.1",
    atoms: [],
    markups,
    cards: [],
    sections,
  });
}

function marked(prefix: string) {
  return mobiledoc([
    [
      1,
      "p",
      [
        [0, [], 0, prefix],
        [0, [0], 1, "crossing"],
      ],
    ],
  ]);
}

// Ghost distinguishes a missing body from a paragraph with no markers.
function converted(paragraph: "ltr" | null, children: object[] = []) {
  const block = { format: "", indent: 0 };
  return JSON.stringify({
    root: {
      children: [{ children, direction: paragraph, ...block, type: "paragraph", version: 1 }],
      direction: children.length ? "ltr" : null,
      ...block,
      type: "root",
      version: 1,
    },
  });
}
function paragraph(prefix: string) {
  const text = { mode: "normal", style: "" };
  return {
    lexical: converted("ltr", [
      { detail: 0, format: 0, ...text, text: prefix, type: "text", version: 1 },
      { detail: 0, format: 1, ...text, text: "crossing", type: "text", version: 1 },
    ]),
    html: "<p>" + prefix + "<strong>crossing</strong></p>",
    plaintext: prefix + "crossing",
  };
}

function verify(
  saved: AdminPost,
  body: { lexical: string; html: string | null; plaintext?: string },
) {
  expect(saved).toMatchObject({
    mobiledoc: null,
    lexical: body.lexical,
    html: body.html,
    excerpt: body.plaintext ?? null,
  });
  if (body.plaintext) expect(saved).toHaveProperty("plaintext", body.plaintext);
  else expect(saved).not.toHaveProperty("plaintext");
}

test("Admin converts Mobiledoc to editable Lexical on posts and pages", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2721);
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
      "Mobiledoc",
    );

    const initial = paragraph("First ");
    const revised = paragraph("Later ");
    const direct = content("Direct replacement");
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
            data: { [resource]: [{ title, mobiledoc: body, lexical: null }] },
          }),
        );
      const path = (id: string) => collection + id + "/?formats=" + formats;
      const read = (id: string) => one("reopen", 200, () => staff.get(path(id)));
      const write = (saved: AdminPost, input: object, query = "") =>
        staff.put(path(saved.id) + query, {
          data: { [resource]: [{ updated_at: saved.updated_at, ...input }] },
        });
      const edit = (saved: AdminPost, input: object) =>
        one("edit " + Object.keys(input).join(","), 200, () => write(saved, input));

      for (const [title, body, direction] of [
        ["No sections", mobiledoc([]), null],
        ["Empty paragraph", mobiledoc([[1, "p", []]]), "ltr"],
      ] as const) {
        const empty = await create(title + " " + resource, body);
        const blank = { lexical: converted(direction), html: null };
        verify(empty, blank);
        const renamed = await edit(empty, { title: title + " revised" });
        verify(renamed, blank);
        verify(await read(empty.id), blank);
      }
      const draft = await create("Crossings " + resource, marked("First "));
      verify(draft, initial);
      const title = "Renamed " + resource;
      const renamed = await edit(draft, { title });
      verify(renamed, initial);
      const reopened = await read(draft.id);
      expect(reopened).toMatchObject({ title, updated_at: renamed.updated_at });
      verify(reopened, initial);
      const replacement = { updated_at: reopened.updated_at, mobiledoc: marked("Later ") };
      const modified =
        resource === "posts"
          ? await adminClientCall("Integration replaces Lexical with Mobiledoc", () =>
              posts.edit({ id: draft.id, ...replacement }, { formats }),
            )
          : await edit(reopened, replacement);
      verify(modified, revised);
      const saved = await read(draft.id);
      verify(saved, revised);
      expect(saved.updated_at).toBe(modified.updated_at);
      const observed = changed ? saved.lexical?.replace('"format":1', '"format":0') : saved.lexical;
      expect.soft(observed, resource + " reopened Mobiledoc emphasis").toBe(revised.lexical);

      async function rejected(input: object, status: number, error: object) {
        const result = await checkedAdminJson<{ errors: object[] }>(
          "Reject " + resource,
          status,
          () => write(saved, input),
        );
        expect.soft(result.errors).toMatchObject([error]);
        const retained = await read(draft.id);
        expect(retained.updated_at).toBe(saved.updated_at);
        verify(retained, revised);
      }
      const message = "Validation error, cannot edit " + (resource === "posts" ? "post." : "page.");
      await rejected({ mobiledoc: "{" }, 422, {
        type: "ValidationError",
        message,
        context: "Validation failed for mobiledoc.",
        property: "mobiledoc",
        details: [
          {
            instancePath: "/" + resource + "/0/mobiledoc",
            keyword: "format",
            params: { format: "json-string" },
          },
        ],
      });
      await rejected({ mobiledoc: mobiledoc({}) }, 422, {
        type: "ValidationError",
        message,
        context: "Invalid mobiledoc structure.",
        property: null,
        help: "https://docs.ghost.org/publishing/",
      });
      await rejected({ mobiledoc: marked("First "), lexical: direct.lexical }, 422, {
        type: "ValidationError",
        message,
        property: "lexical",
        help: "https://docs.ghost.org/admin-api/#the-post-object",
        context:
          (resource === "posts" ? "Posts" : "Pages") +
          " can have either a mobiledoc or a lexical property, never both. Both the mobiledoc and lexical properties are set, one must be null",
      });
      const stale = "2018-01-01T00:00:00.000Z";
      // The converter skips legacy image sections. An empty result from a
      // nonempty input is a validation failure, even on a stale write.
      for (const updated_at of [saved.updated_at, stale]) {
        await rejected({ mobiledoc: mobiledoc([[2, "image"]]), updated_at }, 422, {
          type: "ValidationError",
          message,
          context:
            "Invalid lexical structure. setEditorState: the editor state is empty. Ensure the editor state's root node never becomes empty.",
          property: "lexical",
          help: "https://docs.ghost.org/publishing/",
        });
      }
      for (const extra of [{}, { html: saved.html }]) {
        const retry = await edit(saved, {
          mobiledoc: marked("Later "),
          updated_at: stale,
          ...extra,
        });
        verify(retry, revised);
        expect(retry.updated_at).toBe(saved.updated_at);
      }
      await rejected({ mobiledoc: marked("First "), updated_at: stale }, 409, {
        type: "UpdateCollisionError",
        code: "UPDATE_COLLISION",
        details: {
          changedFields: ["lexical"],
          clientUpdatedAt: stale,
          serverUpdatedAt: saved.updated_at,
        },
      });
      const preview = await reader.get("/p/" + saved.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      expect(await preview.text()).toContain(revised.html);
      if (resource === "posts") {
        const { email_previews } = await checkedAdminJson<{
          email_previews: { html: string; plaintext: string }[];
        }>("Free post email", 200, () =>
          staff.get(admin + "email_previews/posts/" + saved.id + "/", {
            params: { member_status: "free" },
          }),
        );
        const [{ html, plaintext }] = email_previews;
        expect(html.replace(/\sstyle="[^"]*"/g, "").includes(revised.html)).toBe(true);
        expect(plaintext.includes(revised.plaintext)).toBe(true);
      }

      async function publicRead(item: AdminPost, published: boolean) {
        const response = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + item.slug + "/",
          {
            params: { key, formats: "html,plaintext" },
          },
        );
        const article = await reader.get("/" + item.slug + "/");
        const html = await article.text();
        expect(response.status()).toBe(published ? 200 : 404);
        expect(article.status()).toBe(published ? 200 : 404);
        if (published) {
          const entry = (await response.json())[resource][0];
          expect(entry).toMatchObject({
            id: item.id,
            html: revised.html,
            plaintext: revised.plaintext,
          });
          expect(entry).not.toHaveProperty("lexical");
          expect(entry).not.toHaveProperty("mobiledoc");
          expect(html).toContain(revised.html);
        } else {
          expect(await response.text()).not.toContain("crossing");
          expect(html).not.toContain("crossing");
        }
      }
      await publicRead(saved, false);
      const live = await edit(saved, { status: "published" });
      verify(live, revised);
      await publicRead(live, true);
      const replaced = await edit(live, { lexical: direct.lexical });
      verify(replaced, { ...direct, plaintext: "Direct replacement" });
      verify(await read(live.id), { ...direct, plaintext: "Direct replacement" });
      const cleared = await edit(replaced, { mobiledoc: mobiledoc([]) });
      verify(cleared, { lexical: converted(null), html: null });
      verify(await read(live.id), { lexical: converted(null), html: null });

      // A changed HTML conversion takes precedence. Repeating it leaves
      // Mobiledoc as the only changed input on the second request.
      const mixed = (item: AdminPost) =>
        one("mixed sources", 200, () =>
          write(item, { html: "<p>By boat</p>", mobiledoc: marked("Later ") }, "&source=html"),
        );
      const fromHtml = await mixed(cleared);
      expect(fromHtml).toMatchObject({ html: "<p>By boat</p>", mobiledoc: null });
      const fromMobile = await mixed(fromHtml);
      verify(fromMobile, revised);

      const placeholder = await one("HTML replaces an empty Lexical placeholder", 200, () =>
        write(fromMobile, { html: "<p>From HTML</p>", lexical: "{}" }, "&source=html"),
      );
      expect(placeholder).toMatchObject({ html: "<p>From HTML</p>", mobiledoc: null });

      const formula = mobiledoc(
        [
          [
            1,
            "p",
            [
              [0, [], 0, "H"],
              [0, [0], 1, "2"],
              [0, [], 0, "O and m"],
              [0, [1], 1, "3"],
            ],
          ],
        ],
        [["sub"], ["sup"]],
      );
      const formatted = await edit(placeholder, { mobiledoc: formula });
      expect(formatted.html).toBe("<p>H<sub>2</sub>O and m<sup>3</sup></p>");
      expect(JSON.parse((await read(live.id)).lexical!).root.children[0].children).toMatchObject([
        { text: "H", format: 0 },
        { text: "2", format: 32 },
        { text: "O and m", format: 0 },
        { text: "3", format: 64 },
      ]);
    }
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
