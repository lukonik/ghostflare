import { randomUUID } from "node:crypto";
import { chromium, request, type APIResponse } from "playwright";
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

const changed = import.meta.env.MODE === "changed";
const formats = "mobiledoc,lexical,html,plaintext";
const before = "Board at noon.";
const after = "Meet on deck.";
const web = `<p>${before}</p><p>${after}</p>`;
const words = before + "\n\n" + after;
const initial = { version: 1, html: "<p>Original dispatch for {name}.</p>" };
const empty = [{}, { html: "" }, { html: " \n  " }];
const path = "/berths//today/?bay=1&amp;pier=2#map";
const html =
  '<p>\n  Harbor   note for <code><span>{first_name, "guest"}</span></code>. ' +
  `<a href="${path}" title="For {name}"><strong>Pier guide</strong></a>.</p>` +
  '<p>Pass: <code>Q17</code>. Plan: {status}. <a href="desk/">Ticket desk</a>.</p>';
const markers = [
  "Original dispatch",
  "Harbor",
  "first_name",
  "Pier guide",
  "/berths/",
  "Q17",
  "Ticket desk",
];

function body(version: string, ...cards: object[]) {
  return JSON.stringify({
    version,
    atoms: [],
    markups: [],
    cards: cards.map((payload) => ["email", payload]),
    sections: [
      [1, "p", [[0, [], 0, before]]],
      ...cards.map((_, index) => [10, index]),
      [1, "p", [[0, [], 0, after]]],
    ],
  });
}

test("legacy email content stays editable and appears only in newsletter previews", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2780);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const reader = await request.newContext({ baseURL: origin });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const client = await adminIntegration({ request: staff }, origin, password, "Sailing notices");
    const view = await browser.newPage({ javaScriptEnabled: false });
    await view.route("**/*", (route) => route.abort());
    const savedPath = origin + "/berths/today/?bay=1&amp;pier=2#map";
    const destination = savedPath.replace("&amp;", "&");
    const first = body("0.3.1", initial);
    const replacement = body("0.3.2", ...empty, { html });

    async function preview(post: AdminPost) {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string; subject: string }[];
      }>("Free newsletter", 200, () =>
        staff.get(admin + "email_previews/posts/" + post.id + "/?member_status=free"),
      );
      const [mail] = email_previews;
      expect(mail.subject).toBe(post.title);
      await view.setContent(mail.html);
      return {
        article: view.getByTestId("email-preview-content"),
        preheader: await view.locator(".preheader").textContent(),
        plaintext: mail.plaintext,
      };
    }

    async function revisedPreview(post: AdminPost) {
      const { article, preheader, plaintext } = await preview(post);
      const desk =
        origin + (post.status === "published" ? "/" + post.slug : "/p/" + post.uuid) + "/desk/";
      const greeting = "Harbor note for Jamie. Pier guide";
      const pass = "Pass: Q17. Plan: free. Ticket desk";
      const text = (url: string) =>
        [before, greeting + " [" + destination + "].", pass + " [" + url + "].", after].join(
          "\n\n",
        );
      expect.soft(preheader, "Preheader before document link expansion").toBe(text("desk/"));
      expect.soft(plaintext.includes(text(desk)), "Resolved message text").toBe(true);
      expect(plaintext).not.toContain("Original dispatch");
      const paragraphs = await article.locator("p").allTextContents();
      expect(paragraphs.map((value) => value.trim())).toEqual([
        before,
        greeting + ".",
        pass + ".",
        after,
      ]);
      expect(await article.locator("code").allTextContents()).toEqual(["Q17"]);
      expect(await article.locator("span").allTextContents()).toContain("Jamie");
      expect(await article.locator("strong").allTextContents()).toEqual(["Pier guide"]);
      const links = await article
        .locator("a")
        .evaluateAll((nodes) =>
          nodes.map((a) => [
            a.getAttribute("href"),
            a.getAttribute("target"),
            a.getAttribute("title"),
          ]),
        );
      if (changed && post.status === "published") links[1][0] = "desk/";
      expect.soft(links, "Free newsletter links").toEqual([
        [destination, "_blank", "For Jamie Larson"],
        [desk, "_blank", null],
      ]);
    }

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
      const draft = await one("create", 201, () =>
        staff.post(collection, {
          params: { formats },
          data: { [resource]: [{ title: "Early crossing " + resource, mobiledoc: first }] },
        }),
      );
      const url = collection + draft.id + "/?formats=" + formats;
      const read = () => one("read", 200, () => staff.get(url));
      const put = (post: AdminPost, input: object) =>
        staff.put(url, { data: { [resource]: [{ updated_at: post.updated_at, ...input }] } });
      const title = "Noon crossing " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      const rendered = { mobiledoc: null, html: web, plaintext: words, excerpt: words };
      for (const post of [draft, renamed, await read()]) {
        expect(post).toMatchObject({ ...rendered, status: "draft", lexical: draft.lexical });
        expect(JSON.parse(post.lexical ?? "").root.children[1]).toEqual({
          type: "email",
          ...initial,
        });
      }
      if (resource === "posts") {
        const mail = await preview(renamed);
        const text = [before, "Original dispatch for Jamie Larson.", after].join("\n\n");
        expect(mail.preheader).toBe(text);
        expect(mail.plaintext.includes(text)).toBe(true);
      }
      const edit = await adminClientCall("Replace " + resource + " email", () =>
        client[resource].edit(
          { id: draft.id, updated_at: renamed.updated_at, mobiledoc: replacement },
          { formats },
        ),
      );
      const saved = await read();
      const winner = {
        ...rendered,
        title,
        status: "draft",
        updated_at: edit.updated_at,
        lexical: edit.lexical,
      };
      for (const post of [edit, saved]) {
        expect(post).toMatchObject(winner);
        expect
          .soft(
            JSON.parse(post.lexical ?? "").root.children.slice(1, -1),
            resource + " saved email cards",
          )
          .toEqual([
            ...empty.map((payload) => ({ type: "email", ...payload })),
            { type: "email", html: html.replace(path, savedPath) },
          ]);
      }
      const stale = await checkedAdminJson<{ errors: object[] }>("Stale revision", 409, () =>
        put(saved, { mobiledoc: first, updated_at: "2018-01-01T00:00:00.000Z" }),
      );
      expect(stale.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject(winner);
      const invalid = await checkedAdminJson<{ errors: object[] }>("Missing card", 422, () =>
        put(saved, {
          mobiledoc: JSON.stringify({ ...JSON.parse(replacement), sections: [[10, 99]] }),
        }),
      );
      expect(invalid.errors).toMatchObject([
        { type: "ValidationError", context: "Invalid mobiledoc structure." },
      ]);
      expect(await read()).toMatchObject(winner);

      async function checkReaders(post: AdminPost, live: boolean) {
        const uuid = await reader.get("/p/" + post.uuid + "/?member_status=free");
        const page = await reader.get("/" + post.slug + "/");
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + post.slug + "/",
          {
            params: { key: client.contentKey, formats: "html,plaintext" },
          },
        );
        expect(uuid.status()).toBe(200);
        expect((await uuid.text()).includes(web)).toBe(true);
        for (const response of [page, api]) expect(response.status()).toBe(live ? 200 : 404);
        for (const response of [uuid, page, api]) {
          const raw = await response.text();
          const observed = changed && live && response === api ? raw + "Pier guide" : raw;
          const leaked = markers.filter((marker) => observed.includes(marker));
          expect.soft(leaked, resource + " web privacy").toEqual([]);
        }
        if (!live) return;
        expect((await page.text()).includes(web)).toBe(true);
        const row = (await api.json())[resource][0];
        expect(row).toMatchObject({ id: post.id, html: web, plaintext: words, excerpt: words });
        expect(row).not.toHaveProperty("lexical");
        expect(row).not.toHaveProperty("mobiledoc");
      }
      await checkReaders(saved, false);
      if (resource === "posts") await revisedPreview(saved);
      const published = await one("publish", 200, () => put(saved, { status: "published" }));
      expect(published).toMatchObject({
        ...rendered,
        title,
        status: "published",
        lexical: saved.lexical,
      });
      await checkReaders(published, true);
      if (resource === "posts") await revisedPreview(published);
    }

    // A paragraph link is public. Only the email card can personalize a link.
    const mixed = JSON.stringify({
      version: "0.3.1",
      atoms: [],
      markups: [["a", ["href", "/trip/"]]],
      cards: [
        [
          "email",
          {
            html: '<p><a href="https://{first_name}.example.test/times">Times</a> <a href="/desk/?reader={name}">Desk</a></p>',
          },
        ],
      ],
      sections: [
        [1, "p", [[0, [0], 1, "Trip"]]],
        [10, 0],
      ],
    });
    const {
      posts: [linked],
    } = await checkedAdminJson<{ posts: AdminPost[] }>("Mixed links", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Connections", mobiledoc: mixed }] },
      }),
    );
    expect(linked.html).toBe(`<p><a href="${origin}/trip/">Trip</a></p>`);
    expect(JSON.parse(linked.lexical ?? "").root.children[0].children[0].url).toBe(
      origin + "/trip/",
    );
    const links = await preview(linked);
    const line = `Trip [${origin}/trip/]

Times [https://Jamie.example.test/times] Desk [${origin}/desk/?reader=Jamie Larson]`;
    expect(links.preheader).toBe(line);
    expect(links.plaintext).toContain(line);
    expect(
      await links.article
        .locator("a")
        .evaluateAll((nodes) => nodes.map((a) => a.getAttribute("href"))),
    ).toEqual([
      origin + "/trip/",
      "https://Jamie.example.test/times",
      origin + "/desk/?reader=Jamie Larson",
    ]);

    const note = {
      type: "email",
      html: "<p>Only for <code>{first_name}</code>. Reference {route}.</p>",
    };
    const children = [{ type: "email", html: null }, note];
    const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Direct email-only draft",
      201,
      () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title: "Tides", lexical }] },
        }),
    );
    expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual(children);
    expect(posts[0]).toMatchObject({ html: null, excerpt: null });
    expect(posts[0]).not.toHaveProperty("plaintext");
    const mail = await preview(posts[0]);
    expect(mail.preheader).toBe("Tides – ");
    expect(mail.plaintext).toContain("Only for Jamie. Reference %%{route}%%.");
    expect(await mail.article.locator("p").allTextContents()).toEqual([
      "Only for Jamie. Reference %%{route}%%.",
    ]);
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});
