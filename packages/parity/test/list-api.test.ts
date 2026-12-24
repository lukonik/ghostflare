import { randomUUID } from "node:crypto";
import { request, type APIRequestContext, type APIResponse } from "playwright";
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

function leaf(text: string, format = 0) {
  return { type: "extended-text", version: 1, detail: 0, format, mode: "normal", style: "", text };
}

function list(tag: "ul" | "ol", start: number, ...items: ReturnType<typeof leaf>[][]) {
  return {
    ...block,
    type: "list",
    listType: tag === "ol" ? "number" : "bullet",
    tag,
    start,
    children: items.map((children, index) => ({
      ...block,
      type: "listitem",
      value: start + index,
      children,
    })),
  };
}

function document(children: ReturnType<typeof list>[], html: string, plaintext: string) {
  return {
    lexical: JSON.stringify({ root: { ...block, type: "root", children } }),
    html,
    plaintext,
  };
}

const simple = document(
  [
    list("ul", 1, [leaf("Pack a ticket")], [leaf("Bring a coat")]),
    list("ol", 3, [leaf("Walk to the pier")], [leaf("Board the ferry")]),
  ],
  "<ul><li>Pack a ticket</li><li>Bring a coat</li></ul>" +
    '<ol start="3"><li>Walk to the pier</li><li>Board the ferry</li></ol>',
  " * Pack a ticket\n * Bring a coat\n\n 3. Walk to the pier\n 4. Board the ferry",
);
// Cross both the single-digit numbering boundary and 500 excerpt characters.
const stops = Array.from({ length: 16 }, (_, index) => `Check boarding gate at stop ${index + 1}`);
const edited = document(
  [
    list("ul", 1, [leaf('Pack "two" tickets')], [leaf("Bring a coat", 1)]),
    list(
      "ul",
      1,
      [leaf("Café\u00a0& water", 2)],
      [leaf("Figure ", 1), leaf("you.", 3), leaf(" Just test")],
      [leaf("First ", 3), leaf("stop", 2)],
    ),
    list("ol", 4, ...stops.map((label) => [leaf(label)])),
  ],
  '<ul><li>Pack "two" tickets</li><li><strong>Bring a coat</strong></li></ul>' +
    "<ul><li><em>Café&nbsp;&amp; water</em></li>" +
    "<li><strong>Figure <em>you.</em></strong> Just test</li>" +
    "<li><em><strong>First </strong>stop</em></li></ul>" +
    '<ol start="4">' +
    stops.map((label) => `<li>${label}</li>`).join("") +
    "</ol>",
  ' * Pack "two" tickets\n * Bring a coat\n\n * Café\u00a0& water\n * Figure you. Just test\n * First stop\n\n' +
    stops.map((label, index) => ` ${index + 4}. `.padEnd(5) + label).join("\n"),
);

type Resource = "posts" | "pages";
type ListPost = AdminPost & { plaintext?: string | null };

async function one(
  resource: Resource,
  label: string,
  status: number,
  action: () => Promise<APIResponse>,
) {
  const result = await checkedAdminJson<Record<Resource, ListPost[]>>(label, status, action);
  expect(result[resource], label).toHaveLength(1);
  return result[resource][0];
}

function verify(post: ListPost, body: typeof edited, status: "draft" | "published") {
  expect(post.status).toBe(status);
  expect(post.lexical, "Stored list nodes preserve the submitted order and item values").toBe(
    body.lexical,
  );
  expect(post.html, "Stored list HTML preserves item order, formatting and ordered start").toBe(
    body.html,
  );
  expect(post.plaintext, "Admin plaintext keeps bullet and numbered item markers").toBe(
    body.plaintext,
  );
}

async function verifyPublished(
  reader: APIRequestContext,
  resource: Resource,
  saved: AdminPost,
  key: string,
) {
  verify(saved, edited, "published");
  const item = await one(resource, "Keyed Content lookup", 200, () =>
    reader.get("/ghost/api/content/" + resource + "/slug/" + saved.slug + "/", {
      params: { key, formats: "html,plaintext" },
    }),
  );
  expect(item).toMatchObject({
    id: saved.id,
    title: saved.title,
    html: edited.html,
    plaintext: edited.plaintext,
  });
  const excerpt = edited.plaintext.slice(0, 500);
  expect.soft(item, "Detail uses the first 500 characters of list text").toMatchObject({ excerpt });
  const browse = await one(resource, "Filtered Content browse", 200, () =>
    reader.get("/ghost/api/content/" + resource + "/", {
      params: { key, filter: "slug:" + saved.slug, formats: "html,plaintext" },
    }),
  );
  expect.soft(browse, "Browse keeps the same list text and excerpt").toMatchObject({
    id: saved.id,
    excerpt,
    plaintext: edited.plaintext,
  });
  const article = await reader.get("/" + saved.slug + "/");
  expect(article.status(), "Published Source article").toBe(200);
  const html = await article.text();
  expect(html.includes(edited.html), "Source renders adjacent lists, formatting and start").toBe(
    true,
  );
  return item.html;
}

async function verifyEmail(staff: APIRequestContext, id: string) {
  const { email_previews: previews } = await checkedAdminJson<{
    email_previews: { html: string; plaintext: string }[];
  }>("Free email preview", 200, () =>
    staff.get(admin + "email_previews/posts/" + id + "/", { params: { member_status: "free" } }),
  );
  expect(previews).toHaveLength(1);
  const [preview] = previews;
  // Ghost inlines newsletter styles. Keep the attributes that determine numbering.
  const html = preview.html.replace(/\sstyle="[^"]*"/g, "").replace(/>\s+</g, "><");
  const preheader = preview.html.match(/<span\b[^>]*class="preheader"[^>]*>([^<]*)<\/span>/)?.[1];
  expect
    .soft(preheader, "Free email preheader keeps list markers and spacing")
    .toBe(simple.plaintext);
  expect(html.includes(simple.html), "Email preserves both lists and their ordered start").toBe(
    true,
  );
  expect(
    preview.plaintext.includes(simple.plaintext),
    "Email plaintext keeps bullet and ordered markers without joining items",
  ).toBe(true);
}

test("Admin list writes preserve the editable nodes and render flat adjacent lists", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2702);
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
    const { posts, contentKey } = await adminIntegration(
      { request: staff },
      origin,
      password,
      "Sailing lists",
    );
    const draft = await one("posts", "Create flat list draft", 201, () =>
      staff.post(admin + "posts/?formats=" + formats, {
        data: { posts: [{ title: "Before sailing", lexical: simple.lexical }] },
      }),
    );
    verify(draft, simple, "draft");
    const path = admin + "posts/" + draft.id + "/?formats=" + formats;
    const read = () => one("posts", "Read saved list draft", 200, () => staff.get(path));
    const reopened = await read();
    verify(reopened, simple, "draft");

    const revised = await adminClientCall("Integration edits the list draft", () =>
      posts.edit(
        { id: draft.id, updated_at: reopened.updated_at, lexical: edited.lexical },
        { formats },
      ),
    );
    verify(revised, edited, "draft");
    const saved = await read();
    verify(saved, edited, "draft");

    const stale = await checkedAdminJson<{ errors: { code: string }[] }>(
      "Reject stale list edit",
      409,
      () =>
        staff.put(path, {
          data: { posts: [{ updated_at: "2018-01-01T00:00:00.000Z", lexical: simple.lexical }] },
        }),
    );
    expect(stale.errors[0].code).toBe("UPDATE_COLLISION");
    const after = await read();
    verify(after, edited, "draft");
    expect(after).toMatchObject({ id: saved.id, updated_at: saved.updated_at, title: saved.title });
    expect((await reader.get("/" + draft.slug + "/")).status(), "Draft permalink").toBe(404);
    const published = await adminClientCall("Integration publishes the list draft", () =>
      posts.edit({ id: draft.id, updated_at: after.updated_at, status: "published" }, { formats }),
    );
    const publicHtml = await verifyPublished(reader, "posts", published, contentKey);

    const page = await one("pages", "Create standalone list page", 201, () =>
      staff.post(admin + "pages/?formats=" + formats, {
        data: { pages: [{ title: "Boarding steps", lexical: edited.lexical }] },
      }),
    );
    verify(page, edited, "draft");
    const pagePath = admin + "pages/" + page.id + "/?formats=" + formats;
    const savedPage = await one("pages", "Read saved list page", 200, () => staff.get(pagePath));
    verify(savedPage, edited, "draft");
    const publicPage = await one("pages", "Publish standalone list page", 200, () =>
      staff.put(pagePath, {
        data: { pages: [{ updated_at: savedPage.updated_at, status: "published" }] },
      }),
    );
    await verifyPublished(reader, "pages", publicPage, contentKey);

    const emailDraft = await one("posts", "Create list draft for the free email preview", 201, () =>
      staff.post(admin + "posts/?formats=" + formats, {
        data: { posts: [{ title: "Sailing bulletin", lexical: simple.lexical }] },
      }),
    );
    await verifyEmail(staff, emailDraft.id);

    const changed = import.meta.env.MODE === "changed";
    const observedNodes = changed ? saved.lexical?.replace("Pack ", "Drop ") : saved.lexical;
    const observedHtml = changed ? publicHtml?.replace(' start="4"', "") : publicHtml;
    expect.soft(observedNodes, "Admin read keeps the first list item's text").toBe(edited.lexical);
    expect.soft(observedHtml, "Content API keeps the ordered start").toBe(edited.html);
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
