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
const start = "Before boarding.";
const end = "After arrival.";
const legacy = {
  version: 1,
  backgroundColor: "rgba(0, 0, 0, 0.05)",
  calloutText: "<strong>Bring a lantern</strong>",
};
const linked = {
  version: 1,
  backgroundColor: "green",
  calloutEmoji: "",
  calloutText:
    '<p dir="ltr"><span>Take </span><em>care</em><br><a href="/times/">Ferry times</a></p>',
};

function documentWith(cards: [string, object][], version = "0.3.1") {
  return JSON.stringify({
    version,
    markups: [],
    atoms: [],
    cards,
    sections: [
      [1, "p", [[0, [], 0, start]]],
      ...cards.map((_, index) => [10, index]),
      [1, "p", [[0, [], 0, end]]],
    ],
  });
}

const body = (payload: object, version?: string) => documentWith([["callout", payload]], version);
const article = (middle: string) => [start, middle, end].join("\n\n");
function web(color: string, emoji: string, html: string) {
  const icon = emoji ? '<div class="kg-callout-emoji">' + emoji + "</div>" : "";
  return `<p>${start}</p><div class="kg-card kg-callout-card kg-callout-card-${color}">${icon}<div class="kg-callout-text">${html}</div></div><p>${end}</p>`;
}

function checkCard(post: AdminPost, payload: object, html: string, text: string) {
  expect
    .soft(post)
    .toMatchObject({ mobiledoc: null, html, plaintext: article(text), excerpt: article(text) });
  const nodes = JSON.parse(post.lexical ?? "").root.children;
  expect(nodes).toMatchObject([
    { type: "paragraph", children: [{ text: start }] },
    { type: "callout" },
    { type: "paragraph", children: [{ text: end }] },
  ]);
  expect(nodes[1]).toEqual({ type: "callout", ...payload });
}

test("legacy callouts keep their editable fields, web defaults and free newsletter presentation", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2765);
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
    const client = await adminIntegration({ request: staff }, origin, password, "Ferry notices");
    const view = await browser.newPage();
    await view.route("**/*", (route) => route.abort());
    async function previewText(id: string) {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Free newsletter", 200, () =>
        staff.get(admin + "email_previews/posts/" + id + "/?member_status=free"),
      );
      const { html, plaintext } = email_previews[0];
      await view.setContent(html);
      return { plaintext, preheader: await view.locator(".preheader").textContent() };
    }
    async function newsletter(id: string) {
      const text = await previewText(id);
      const card = view.locator(".kg-callout-card");
      const appearance = await card.evaluate((element) => {
        const css = getComputedStyle(element);
        return [css.display, css.padding, css.borderRadius, css.backgroundColor, css.borderTop];
      });
      return { card, appearance, ...text };
    }
    const white = { ...legacy, backgroundColor: "white" };
    const original = web("white", "💡", legacy.calloutText);
    const light = "💡Bring a lantern";
    const href = origin + "/times/";
    const replacement = web("green", "", `Take <em>care</em><br><a href="${href}">Ferry times</a>`);
    const words = "Take care\nFerry times";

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
      const create = (title: string, payload: object) =>
        one(title, 201, () =>
          staff.post(collection, {
            params: { formats },
            data: { [resource]: [{ title, mobiledoc: body(payload) }] },
          }),
        );
      const draft = await create("Old notice " + resource, legacy);
      checkCard(draft, white, original, light);
      const path = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(path));
      const put = (saved: AdminPost, input: object) =>
        staff.put(path, { data: { [resource]: [{ updated_at: saved.updated_at, ...input }] } });
      const title = "New notice " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      for (const item of [renamed, await read()]) {
        expect(item).toMatchObject({
          title,
          lexical: draft.lexical,
          updated_at: renamed.updated_at,
        });
        checkCard(item, white, original, light);
      }
      const color = JSON.parse(renamed.lexical ?? "").root.children[1].backgroundColor;
      expect.soft(changed ? "grey" : color, resource + " converts legacy color").toBe("white");
      if (resource === "posts") {
        const mail = await newsletter(draft.id);
        expect
          .soft(mail.appearance)
          .toEqual(["flex", "24px", "8px", "rgb(255, 255, 255)", "1px solid rgb(221, 222, 223)"]);
        expect(await mail.card.locator(".kg-callout-emoji").textContent()).toBe("💡");
        expect(await mail.card.locator("strong").textContent()).toBe("Bring a lantern");
        expect.soft(mail.preheader).toBe(article(light));
        const observed = changed
          ? mail.plaintext.replace(light, "Bring a lantern")
          : mail.plaintext;
        expect
          .soft(observed.includes(article(light)), "Newsletter keeps the lightbulb beside its text")
          .toBe(true);
      }
      const mobile = body(linked, "0.3.2");
      const updated = await adminClientCall("Replace " + resource + " callout", () =>
        client[resource].edit(
          { id: draft.id, updated_at: renamed.updated_at, mobiledoc: mobile },
          { formats },
        ),
      );
      checkCard(updated, linked, replacement, words);
      const saved = await read();
      checkCard(saved, linked, replacement, words);
      const winner = {
        title,
        status: "draft",
        updated_at: updated.updated_at,
        lexical: updated.lexical,
        html: updated.html,
        mobiledoc: null,
      };
      expect(saved).toMatchObject(winner);
      const stale = "2018-01-01T00:00:00.000Z";
      const conflict = await checkedAdminJson<{ errors: object[] }>("Stale callout", 409, () =>
        put(saved, { mobiledoc: body(legacy), updated_at: stale }),
      );
      expect(conflict.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject(winner);
      const invalid = await checkedAdminJson<{ errors: object[] }>("Missing card", 422, () =>
        put(saved, { mobiledoc: JSON.stringify({ ...JSON.parse(mobile), sections: [[10, 99]] }) }),
      );
      expect(invalid.errors).toMatchObject([
        { type: "ValidationError", context: "Invalid mobiledoc structure." },
      ]);
      expect(await read()).toMatchObject(winner);
      const preview = await reader.get("/p/" + saved.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      expect.soft((await preview.text()).includes(replacement), "UUID callout preview").toBe(true);
      if (resource === "posts") {
        const mail = await newsletter(saved.id);
        expect.soft(mail.appearance[3]).toBe("rgb(232, 248, 234)");
        expect(await mail.card.locator(".kg-callout-emoji").count()).toBe(0);
        expect(await mail.card.locator("em").textContent()).toBe("care");
        expect(await mail.card.locator("a").getAttribute("href")).toBe(href);
        expect(await mail.card.locator("a").getAttribute("target")).toBe("_blank");
        expect.soft(mail.preheader).toBe(article(words + " [/times/]"));
        expect(mail.plaintext.includes(article(words + " [" + href + "]"))).toBe(true);
      }
      async function publicRead(item: AdminPost, published: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + item.slug + "/",
          {
            params: { key: client.contentKey, formats: "html,plaintext" },
          },
        );
        const page = await reader.get("/" + item.slug + "/");
        for (const response of [api, page]) {
          expect(response.status()).toBe(published ? 200 : 404);
          if (!published) expect((await response.text()).includes("Ferry times")).toBe(false);
        }
        if (published) {
          const entry = (await api.json())[resource][0];
          expect
            .soft(entry)
            .toMatchObject({ id: item.id, html: replacement, plaintext: article(words) });
          expect(entry).not.toHaveProperty("lexical");
          expect(entry).not.toHaveProperty("mobiledoc");
          expect.soft((await page.text()).includes(replacement), "Source callout").toBe(true);
        }
      }
      await publicRead(saved, false);
      const published = await one("publish", 200, () => put(saved, { status: "published" }));
      expect(published).toMatchObject({ status: "published", title, lexical: saved.lexical });
      checkCard(published, linked, replacement, words);
      await publicRead(published, true);

      const defaults = { calloutEmoji: null, backgroundColor: null, calloutText: null };
      checkCard(
        await create("Default " + resource, defaults),
        defaults,
        web("blue", "💡", ""),
        "💡",
      );
      const nested = { calloutText: "<div><h4>Ticket</h4></div><span> desk</span>" };
      checkCard(
        await create("Nested " + resource, nested),
        nested,
        web("blue", "💡", "Ticket desk"),
        "💡Ticket desk",
      );
    }

    // Inline captions continue the callout text, while buttons start a new
    // block and already have absolute links in the free preheader.
    const first = { version: 1, backgroundColor: "white", calloutEmoji: "", calloutText: "One" };
    const mobiledoc = documentWith([
      ["callout", first],
      ["button", { version: 1, buttonText: "Button", buttonUrl: "/times/", alignment: "center" }],
      ["callout", first],
      ["image", { version: 1, src: "https://example.invalid/ferry.jpg", caption: "Caption" }],
      ["callout", { ...first, calloutText: "Two" }],
    ]);
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mixed callouts", 201, () =>
      staff.post(admin + "posts/", { data: { posts: [{ title: "Mixed callouts", mobiledoc }] } }),
    );
    const mixed = await previewText(posts[0].id);
    const expected = article("One\n\nButton [" + href + "]\n\nOneCaptionTwo");
    expect(mixed.preheader).toBe(expected);
    expect(mixed.plaintext.includes(expected)).toBe(true);
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});
