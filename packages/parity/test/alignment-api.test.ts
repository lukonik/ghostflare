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
const changed = import.meta.env.MODE === "changed";

function leaf(text: string, format = 0) {
  return { type: "extended-text", version: 1, detail: 0, format, mode: "normal", style: "", text };
}

function document(children: object[], html: string, plaintext: string) {
  return {
    lexical: JSON.stringify({ root: { ...block, type: "root", children } }),
    html,
    plaintext,
  };
}

const paragraph = {
  ...block,
  type: "paragraph",
  format: "center",
  children: [leaf("Check the "), leaf("weather", 1), leaf(".")],
};
const heading = {
  ...block,
  type: "extended-heading",
  tag: "h2",
  format: "right",
  children: [leaf("Ferry "), leaf("timetable", 2)],
};
const list = {
  ...block,
  type: "list",
  listType: "bullet",
  tag: "ul",
  start: 1,
  format: "center",
  children: [
    { ...block, type: "listitem", format: "right", value: 1, children: [leaf("North pier")] },
    { ...block, type: "listitem", format: "left", value: 2, children: [leaf("South pier")] },
  ],
};
const paragraphHtml = "<p>Check the <strong>weather</strong>.</p>";
const headingHtml = '<h2 id="ferry-timetable">Ferry <em>timetable</em></h2>';
const listHtml = "<ul><li>North pier</li><li>South pier</li></ul>";
const listText = " * North pier\n * South pier";
const control = document(
  [paragraph, heading, list],
  paragraphHtml + headingHtml + listHtml,
  "Check the weather.\n\n\nFerry timetable\n\n" + listText,
);
const quote = {
  ...block,
  type: "quote",
  format: "center",
  children: [leaf("Arrive "), leaf("early", 1), leaf(".")],
};
const extendedQuote = {
  ...block,
  type: "extended-quote",
  format: "justify",
  children: [leaf("Bring "), leaf("your pass", 2), leaf(".")],
};
const quoteHtml = "<blockquote>Arrive <strong>early</strong>.</blockquote>";
const extendedQuoteHtml = "<blockquote>Bring <em>your pass</em>.</blockquote>";
const revised = document(
  [heading, paragraph, quote, extendedQuote, list],
  headingHtml + paragraphHtml + quoteHtml + extendedQuoteHtml + listHtml,
  "Ferry timetable\n\nCheck the weather.\n\nArrive early.\n\nBring your pass.\n\n" + listText,
);
const emailText =
  "Ferry timetable\n\nCheck the weather.\n\n> Arrive early.\n\n> Bring your pass.\n\n" + listText;
const quoteOnly = document(
  [
    {
      ...quote,
      children: [...quote.children, { type: "linebreak", version: 1 }, leaf("Wait here.")],
    },
    extendedQuote,
  ],
  "<blockquote>Arrive <strong>early</strong>.<br>Wait here.</blockquote>" + extendedQuoteHtml,
  "Arrive early.\nWait here.\n\nBring your pass.",
);

type Resource = "posts" | "pages";
type FormattedPost = AdminPost & { plaintext?: string | null };

async function one(
  resource: Resource,
  label: string,
  status: number,
  action: () => Promise<APIResponse>,
) {
  const response = await checkedAdminJson<Record<Resource, FormattedPost[]>>(label, status, action);
  expect(response[resource], label).toHaveLength(1);
  return response[resource][0];
}

function verify(saved: FormattedPost, expected: typeof revised, status: "draft" | "published") {
  expect(saved.status).toBe(status);
  expect(saved.lexical, "Admin retains the submitted block alignment and inline formats").toBe(
    expected.lexical,
  );
  expect(saved.html, "Rendered HTML omits block alignment and retains inline formatting").toBe(
    expected.html,
  );
  expect(saved.plaintext, "Admin plaintext retains the text and block boundaries").toBe(
    expected.plaintext,
  );
}

function contentPath(resource: Resource, slug: string) {
  return "/ghost/api/content/" + resource + "/slug/" + slug + "/";
}

async function verifyPublished(
  reader: APIRequestContext,
  resource: Resource,
  published: FormattedPost,
  key: string,
  expected = revised,
) {
  verify(published, expected, "published");
  const item = await one(resource, "Read published article through Content API", 200, () =>
    reader.get(contentPath(resource, published.slug), {
      params: { key, formats: "html,plaintext" },
    }),
  );
  expect(item).toMatchObject({
    id: published.id,
    title: published.title,
    html: expected.html,
    plaintext: expected.plaintext,
  });
  const article = await reader.get("/" + published.slug + "/");
  expect(article.status(), "Published Source article").toBe(200);
  expect((await article.text()).includes(expected.html), "Source renders the same blocks").toBe(
    true,
  );
  return item;
}

async function verifyEmail(staff: APIRequestContext, id: string) {
  const { email_previews: previews } = await checkedAdminJson<{
    email_previews: { html: string; plaintext: string }[];
  }>("Free email preview", 200, () =>
    staff.get(admin + "email_previews/posts/" + id + "/", { params: { member_status: "free" } }),
  );
  expect(previews).toHaveLength(1);
  const [preview] = previews;
  const rawQuotes = preview.html.match(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/g) ?? [];
  expect(rawQuotes).toHaveLength(2);
  const observedQuotes = changed
    ? rawQuotes.join("").replace("<p", '<p style="text-align:center"')
    : rawQuotes.join("");
  expect
    .soft(observedQuotes, "Email quote and its inner paragraph omit submitted alignment")
    .not.toMatch(/<(?:blockquote|p)\b[^>]*\sstyle=["'][^"']*\btext-align\s*:/i);
  // Ghost inlines newsletter styles. Match the meaningful quote markup.
  const markup = preview.html.replace(/\sstyle="[^"]*"/g, "").replace(/>\s+</g, "><");
  const emailQuotes =
    "<blockquote><p>Arrive <strong>early</strong>.</p></blockquote>" +
    "<blockquote><p>Bring <em>your pass</em>.</p></blockquote>";
  expect
    .soft(markup.includes(emailQuotes), "Email puts each quote's inline text in a paragraph")
    .toBe(true);
  const articleText = preview.plaintext.match(/Ferry timetable[\s\S]*? \* South pier/)?.[0];
  expect
    .soft(articleText, "Email plaintext retains both quote markers and block boundaries")
    .toBe(emailText);
  const preheader = preview.html.match(/<span\b[^>]*class="preheader"[^>]*>([^<]*)<\/span>/)?.[1];
  expect
    .soft(preheader, "Free email preheader retains both quote markers")
    .toBe(emailText.replaceAll(">", "&gt;"));
}

async function verifyEmptyQuote(staff: APIRequestContext, reader: APIRequestContext, key: string) {
  const empty = document(
    [{ ...quote, children: [leaf("   ")] }],
    "<blockquote>   </blockquote>",
    "",
  );
  const title = "Empty quote";
  const saved = await one("posts", "Create a whitespace-only aligned quote", 201, () =>
    staff.post(admin + "posts/?formats=" + formats, {
      data: { posts: [{ title, lexical: empty.lexical, status: "published" }] },
    }),
  );
  expect(saved).toMatchObject({ status: "published", lexical: empty.lexical, html: empty.html });
  expect.soft(saved, "Admin omits plaintext for an empty quote").not.toHaveProperty("plaintext");
  const item = await one("posts", "Read the empty quote through Content API", 200, () =>
    reader.get(contentPath("posts", saved.slug), { params: { key, formats: "html,plaintext" } }),
  );
  expect.soft(item).toMatchObject({ id: saved.id, html: empty.html, excerpt: null });
  expect
    .soft(item, "Content API omits plaintext for an empty quote")
    .not.toHaveProperty("plaintext");
  const { email_previews: previews } = await checkedAdminJson<{
    email_previews: { html: string }[];
  }>("Free email preview of the empty quote", 200, () =>
    staff.get(admin + "email_previews/posts/" + saved.id + "/", {
      params: { member_status: "free" },
    }),
  );
  expect(previews).toHaveLength(1);
  const preheader = previews[0].html.match(
    /<span\b[^>]*class="preheader"[^>]*>([^<]*)<\/span>/,
  )?.[1];
  // The dash may be literal or escaped by the newsletter template.
  const text = preheader?.replace(/&#x2013;|&#8211;|&ndash;/g, "–");
  expect.soft(text, "Free email preheader falls back to the title").toBe(title + " – ");
}

test("Direct Admin writes retain block alignment in Lexical and omit it from rendered output", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2703);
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
      "Ferry alignment client",
    );
    const draft = await one("posts", "Create aligned paragraph, heading and flat list", 201, () =>
      staff.post(admin + "posts/?formats=" + formats, {
        data: { posts: [{ title: "Sailing advice", lexical: control.lexical }] },
      }),
    );
    verify(draft, control, "draft");
    const path = admin + "posts/" + draft.id + "/?formats=" + formats;
    const read = () => one("posts", "Read saved draft", 200, () => staff.get(path));
    const reopened = await read();
    verify(reopened, control, "draft");

    const edited = await adminClientCall("Integration adds aligned quote and extended quote", () =>
      posts.edit(
        { id: draft.id, updated_at: reopened.updated_at, lexical: revised.lexical },
        { formats },
      ),
    );
    verify(edited, revised, "draft");
    const saved = await read();
    verify(saved, revised, "draft");
    await verifyEmail(staff, draft.id);

    const conflict = await checkedAdminJson<{ errors: { code: string }[] }>(
      "Reject stale edit of block alignment",
      409,
      () =>
        staff.put(path, {
          data: { posts: [{ updated_at: "2018-01-01T00:00:00.000Z", lexical: control.lexical }] },
        }),
    );
    expect(conflict.errors[0].code).toBe("UPDATE_COLLISION");
    const after = await read();
    verify(after, revised, "draft");
    expect(after).toMatchObject({ id: saved.id, updated_at: saved.updated_at, title: saved.title });
    expect((await reader.get("/" + draft.slug + "/")).status(), "Draft permalink").toBe(404);
    expect(
      (
        await reader.get(contentPath("posts", draft.slug), { params: { key: contentKey } })
      ).status(),
      "Keyed draft lookup",
    ).toBe(404);

    const published = await adminClientCall("Integration publishes aligned post", () =>
      posts.edit({ id: draft.id, updated_at: after.updated_at, status: "published" }, { formats }),
    );
    const content = await verifyPublished(reader, "posts", published, contentKey);

    const page = await one("pages", "Create page with two aligned quotes", 201, () =>
      staff.post(admin + "pages/?formats=" + formats, {
        data: { pages: [{ title: "Sailing instructions", lexical: revised.lexical }] },
      }),
    );
    verify(page, revised, "draft");
    const pagePath = admin + "pages/" + page.id + "/?formats=" + formats;
    const savedPage = await one("pages", "Read saved page", 200, () => staff.get(pagePath));
    verify(savedPage, revised, "draft");
    const publishedPage = await one("pages", "Publish aligned page", 200, () =>
      staff.put(pagePath, {
        data: { pages: [{ updated_at: savedPage.updated_at, status: "published" }] },
      }),
    );
    await verifyPublished(reader, "pages", publishedPage, contentKey);

    const updatedPage = await one(
      "pages",
      "Revise the published page to adjacent quotes",
      200,
      () =>
        staff.put(pagePath, {
          data: { pages: [{ updated_at: publishedPage.updated_at, lexical: quoteOnly.lexical }] },
        }),
    );
    const pageContent = await verifyPublished(reader, "pages", updatedPage, contentKey, quoteOnly);
    expect(
      pageContent,
      "Page excerpt keeps the explicit line break and the quote boundary",
    ).toHaveProperty("excerpt", quoteOnly.plaintext);
    await verifyEmptyQuote(staff, reader, contentKey);

    const lexical = changed
      ? saved.lexical?.replace('"format":"justify"', '"format":""')
      : saved.lexical;
    const html = changed
      ? content.html?.replace("<blockquote>", '<blockquote style="text-align:center">')
      : content.html;
    expect.soft(lexical, "Stored data keeps the extended quote alignment").toBe(revised.lexical);
    expect.soft(html, "Published HTML omits the stored quote alignment").toBe(revised.html);
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
