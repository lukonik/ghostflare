import { randomUUID } from "node:crypto";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const formats = "lexical,html";
const paragraphText = "Seats open at noon.";
const simple = lexicalDocument(
  [
    { type: "extended-heading", tag: "h2", children: [leaf(fixture.body)] },
    { type: "paragraph", children: [leaf(paragraphText)] },
  ],
  '<h2 id="the-morning-ferry-leaves-at-seven">The morning ferry leaves at seven.</h2>' +
    "<p>Seats open at noon.</p>",
);
const extended = lexicalDocument(
  [
    { type: "heading", tag: "h1", children: [leaf("Sailing notices")] },
    {
      type: "extended-heading",
      tag: "h2",
      children: [leaf("Café & "), leaf("Harbor", 2)],
    },
    { type: "heading", tag: "h3", children: [leaf("Café & Harbor")] },
    { type: "extended-heading", tag: "h4", children: [leaf("Boarding")] },
    { type: "heading", tag: "h5", children: [leaf("Café & Harbor")] },
    {
      type: "extended-heading",
      tag: "h6",
      children: [leaf('Tickets: "A"\u00a0& Jane\'s seat')],
    },
    { type: "heading", tag: "other", children: [leaf("A < B")] },
    { type: "heading", tag: "h7", children: [leaf("Next")] },
    {
      type: "extended-heading",
      tag: "h2",
      children: [
        leaf("Route"),
        { type: "linebreak", version: 1 },
        {
          type: "link",
          version: 1,
          direction: "ltr",
          format: "",
          indent: 0,
          url: "#next",
          children: [leaf("North")],
        },
      ],
    },
    { type: "heading", tag: "h3", children: [leaf("Route North")] },
    { type: "extended-heading", tag: "h2", children: [] },
  ],
  '<h1 id="sailing-notices">Sailing notices</h1>' +
    '<h2 id="caf%C3%A9-harbor">Café &amp; <em>Harbor</em></h2>' +
    '<h3 id="caf%C3%A9-harbor-1">Café &amp; Harbor</h3>' +
    '<h4 id="boarding">Boarding</h4>' +
    '<h5 id="caf%C3%A9-harbor-2">Café &amp; Harbor</h5>' +
    `<h6 id="tickets-a-janes-seat">Tickets: "A"&nbsp;&amp; Jane's seat</h6>` +
    '<h2 id="a-b">A &lt; B</h2><h7 id="next">Next</h7>' +
    '<h2 id="route-north">Route<br><a href="#next">North</a></h2>' +
    '<h3 id="route-north-1">Route North</h3><h2 id=""></h2>',
);

function leaf(text: string, format = 0) {
  return { type: "extended-text", version: 1, detail: 0, format, mode: "normal", style: "", text };
}

function lexicalDocument(
  blocks: (
    | { type: "heading" | "extended-heading"; tag: string; children: object[] }
    | { type: "paragraph"; children: object[] }
  )[],
  html: string,
) {
  const block = { direction: "ltr", format: "", indent: 0, version: 1 };
  return {
    lexical: JSON.stringify({
      root: {
        ...block,
        type: "root",
        children: blocks.map((node) => ({ ...block, ...node })),
      },
    }),
    html,
  };
}

type Resource = "posts" | "pages";
async function one(
  resource: Resource,
  label: string,
  status: number,
  action: () => Promise<APIResponse>,
) {
  const response = await checkedAdminJson<Record<Resource, AdminPost[]>>(label, status, action);
  expect(response[resource].length, label).toBe(1);
  return response[resource][0];
}

function verify(
  post: AdminPost,
  expected: { lexical: string; html: string },
  status: "draft" | "published",
) {
  expect(post.status).toBe(status);
  expect(post.lexical).toBe(expected.lexical);
  expect(post.html).toBe(expected.html);
}

async function verifyPublished(
  reader: APIRequestContext,
  resource: Resource,
  saved: AdminPost,
  key: string,
) {
  verify(saved, extended, "published");
  const item = await one(resource, "Reader Content API", 200, () =>
    reader.get("/ghost/api/content/" + resource + "/slug/" + saved.slug + "/", { params: { key } }),
  );
  expect(item).toMatchObject({ id: saved.id, title: saved.title, html: extended.html });
  const article = await reader.get("/" + saved.slug + "/");
  expect(article.status(), "Published Source article").toBe(200);
  expect((await article.text()).includes(extended.html), "Source retains each heading").toBe(true);
}

test("Admin heading saves retain Lexical and publish anchored HTML for posts and pages", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2622);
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
      "Ferry timetables",
    );
    const postRoute = admin + "posts/";
    const paragraph = content(fixture.body);
    const control = await one("posts", "Create paragraph control", 201, () =>
      staff.post(postRoute + "?formats=" + formats, {
        data: { posts: [{ title: "Paragraph", lexical: paragraph.lexical }] },
      }),
    );
    verify(control, paragraph, "draft");

    const draft = await one("posts", "Create extended H2 draft", 201, () =>
      staff.post(postRoute + "?formats=" + formats, {
        data: { posts: [{ title: "Crossing times", lexical: simple.lexical }] },
      }),
    );
    verify(draft, simple, "draft");
    const path = postRoute + draft.id + "/?formats=" + formats;
    const read = () => one("posts", "Reopen heading draft", 200, () => staff.get(path));
    const reopened = await read();
    verify(reopened, simple, "draft");
    const { email_previews } = await checkedAdminJson<{
      email_previews: { html: string; plaintext: string }[];
    }>("Owner email preview of the H2 draft", 200, () =>
      staff.get(admin + "email_previews/posts/" + draft.id + "/", {
        params: { member_status: "free" },
      }),
    );
    expect(email_previews.length).toBe(1);
    expect(
      email_previews[0].html.match(/<h2\b[^>]*>The morning ferry leaves at seven\.<\/h2>/),
      "Email preview HTML renders the H2",
    ).not.toBeNull();
    expect(
      email_previews[0].plaintext.includes("\n" + fixture.body + "\n\n" + paragraphText + "\n"),
      "Email plaintext preserves heading case and separates the heading and paragraph",
    ).toBe(true);
    const edited = await adminClientCall("Integration edits the heading draft", () =>
      posts.edit(
        { id: draft.id, updated_at: reopened.updated_at, lexical: extended.lexical },
        { formats },
      ),
    );
    verify(edited, extended, "draft");
    const stored = await read();
    verify(stored, extended, "draft");
    const observed =
      import.meta.env.MODE === "changed"
        ? stored.html?.replace('id="caf%C3%A9-harbor-1"', 'id="caf%C3%A9-harbor"')
        : stored.html;
    expect(observed, "Formatted and duplicate headings retain their anchor IDs").toBe(
      extended.html,
    );

    const stale = await checkedAdminJson<{ errors: { code: string }[] }>(
      "Reject stale heading edit",
      409,
      () =>
        staff.put(path, {
          data: { posts: [{ updated_at: "2018-01-01T00:00:00.000Z", lexical: simple.lexical }] },
        }),
    );
    expect(stale.errors[0].code).toBe("UPDATE_COLLISION");
    const after = await read();
    verify(after, extended, "draft");
    expect(after).toMatchObject({
      id: stored.id,
      title: stored.title,
      updated_at: stored.updated_at,
    });
    expect((await reader.get("/" + draft.slug + "/")).status(), "Draft permalink").toBe(404);
    const published = await adminClientCall("Integration publishes the heading draft", () =>
      posts.edit({ id: draft.id, updated_at: after.updated_at, status: "published" }, { formats }),
    );
    await verifyPublished(reader, "posts", published, contentKey);

    const pageRoute = admin + "pages/";
    const page = await one("pages", "Create heading page", 201, () =>
      staff.post(pageRoute + "?formats=" + formats, {
        data: { pages: [{ title: "Harbor map", lexical: extended.lexical }] },
      }),
    );
    verify(page, extended, "draft");
    const pagePath = pageRoute + page.id + "/?formats=" + formats;
    const savedPage = await one("pages", "Reopen heading page", 200, () => staff.get(pagePath));
    verify(savedPage, extended, "draft");
    const publicPage = await one("pages", "Publish heading page", 200, () =>
      staff.put(pagePath, {
        data: { pages: [{ updated_at: savedPage.updated_at, status: "published" }] },
      }),
    );
    await verifyPublished(reader, "pages", publicPage, contentKey);
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
