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
const original = { version: 1, buttonText: "Ferry times", buttonUrl: "/times/" };
const notice = { version: 1, calloutText: "Board here", calloutEmoji: "" };
const later = {
  version: 1,
  buttonText: "Times & fares",
  buttonUrl: "/late//boats/?pier=1&day=2#times",
  alignment: "left",
};
const other = { version: 1, buttonText: "", buttonUrl: "https://example.test/fares/" };
const blank = { version: 1, buttonText: "Hidden trip", buttonUrl: "  " };
const callout =
  '<div class="kg-card kg-callout-card kg-callout-card-blue"><div class="kg-callout-text">Board here</div></div>';

function mobile(version: string, cards: [string, object][]) {
  return JSON.stringify({
    version,
    markups: [],
    atoms: [],
    cards,
    sections: cards.map((_, index) => [10, index]),
  });
}

function web(align: string, href: string, label: string) {
  return `<div class="kg-card kg-button-card kg-align-${align}"><a href="${href}" class="kg-btn kg-btn-accent">${label}</a></div>`;
}

function check(post: AdminPost, children: object[], html: string, plaintext: string) {
  expect.soft(post).toMatchObject({ mobiledoc: null, html, plaintext, excerpt: plaintext });
  expect.soft(JSON.parse(post.lexical ?? "").root.children).toEqual(children);
}

test("legacy button destinations survive conversion, replacement and publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2767);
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
    const client = await adminIntegration({ request: staff }, origin, password, "Boat timetable");
    const view = await browser.newPage();
    await view.route("**/*", (route) => route.abort());
    async function newsletter(post: AdminPost, preheader: string, body = preheader) {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Free button preview", 200, () =>
        staff.get(admin + "email_previews/posts/" + post.id + "/?member_status=free"),
      );
      const { html, plaintext } = email_previews[0];
      await view.setContent(html);
      expect.soft(await view.locator(".preheader").textContent()).toBe(preheader);
      expect.soft(plaintext.includes(body), "Plain newsletter article").toBe(true);
      expect(html.includes(blank.buttonText) || plaintext.includes(blank.buttonText)).toBe(false);
      return view
        .locator(".kg-button-card a")
        .evaluateAll((links) =>
          links.map((link) => [
            link.closest("table.btn")?.getAttribute("align"),
            link.getAttribute("href"),
            link.getAttribute("target"),
            link.textContent,
          ]),
        );
    }

    const first = origin + "/times/";
    const converted = [{ type: "button", ...original, buttonUrl: first }];
    const initial = mobile("0.3.1", [["button", original]]);
    const before = web("center", first, original.buttonText);
    const destination = origin + "/late/boats/?pier=1&day=2#times";
    const updated = mobile("0.3.2", [
      ["callout", notice],
      ["button", later],
      ["button", blank],
      ["button", other],
    ]);
    const nodes = [
      { type: "callout", ...notice },
      { type: "button", ...later, buttonUrl: destination },
      { type: "button", ...blank },
      { type: "button", ...other },
    ];
    const replacement =
      callout +
      web("left", destination.replace("&", "&amp;"), "Times &amp; fares") +
      web("center", other.buttonUrl, "Button Title");
    const words = "Board hereTimes & faresButton Title";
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
          data: { [resource]: [{ title: "First boat " + resource, mobiledoc: initial }] },
        }),
      );
      check(draft, converted, before, original.buttonText);
      const path = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(path));
      const put = (saved: AdminPost, input: object) =>
        staff.put(path, { data: { [resource]: [{ updated_at: saved.updated_at, ...input }] } });
      const title = "Later boat " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      for (const item of [renamed, await read()]) {
        expect(item).toMatchObject({
          title,
          lexical: draft.lexical,
          updated_at: renamed.updated_at,
        });
        check(item, converted, before, original.buttonText);
      }
      const href = JSON.parse(renamed.lexical ?? "").root.children[0].buttonUrl;
      expect.soft(changed ? "/times/" : href, resource + " saved URL").toBe(first);
      if (resource === "posts") {
        const links = await newsletter(renamed, `Ferry times [${first}]`);
        expect.soft(links).toEqual([["center", first, "_blank", "Ferry times"]]);
        const heights = await view
          .locator(".kg-button-card")
          .evaluate((outer) =>
            [outer, outer.querySelector("table.btn")].map(
              (element) => element?.getBoundingClientRect().height,
            ),
          );
        expect.soft(heights, "Newsletter spacing and button height").toEqual([71, 44]);
      }
      // An exact echo preserves an older web edition. Sending the relative
      // URL again is an edit, even if the stored destination ends up identical.
      expect(draft.id).toMatch(/^[a-f0-9]{24}$/);
      const text = "db" in site ? "" : ", plaintext='Earlier'";
      const sql = `UPDATE posts SET html='<p>Earlier</p>'${text} WHERE id='${draft.id}'`;
      if ("db" in site) await site.db.prepare(sql).run();
      else site.fixtureSql(sql);
      const echo = await one("repeat saved Lexical", 200, () =>
        put(renamed, { lexical: renamed.lexical }),
      );
      expect(echo).toMatchObject({ html: "<p>Earlier</p>", updated_at: renamed.updated_at });
      const raw =
        resource === "posts"
          ? { mobiledoc: initial }
          : { lexical: echo.lexical?.replace(first, "/times/") };
      const restored = await one("submit original path", 200, () => put(echo, raw));
      expect.soft(restored.html, resource + " refreshes earlier HTML").toBe(before);
      expect.soft((await read()).html).toBe(before);
      const edit = await adminClientCall("Replace " + resource + " button", () =>
        client[resource].edit(
          { id: draft.id, updated_at: restored.updated_at, mobiledoc: updated },
          { formats },
        ),
      );
      const saved = await read();
      for (const item of [edit, saved]) check(item, nodes, replacement, words);
      const winner = {
        title,
        status: "draft",
        updated_at: edit.updated_at,
        lexical: edit.lexical,
        html: edit.html,
        mobiledoc: null,
      };
      expect(saved).toMatchObject(winner);
      const conflict = await checkedAdminJson<{ errors: object[] }>("Stale button", 409, () =>
        put(saved, { mobiledoc: initial, updated_at: "2018-01-01T00:00:00.000Z" }),
      );
      expect(conflict.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject(winner);
      const invalid = await checkedAdminJson<{ errors: object[] }>("Missing card", 422, () =>
        put(saved, { mobiledoc: JSON.stringify({ ...JSON.parse(updated), sections: [[10, 90]] }) }),
      );
      expect(invalid.errors).toMatchObject([
        { type: "ValidationError", context: "Invalid mobiledoc structure." },
      ]);
      expect(await read()).toMatchObject(winner);

      // Source and Content tag external links. Check raw attributes so browser
      // resolution cannot conceal a relative href in the returned markup.
      const external = other.buttonUrl + "?ref=" + new URL(origin).hostname;
      const visible =
        callout +
        web("left", destination, "Times &amp; fares") +
        web("center", external, "Button Title");
      const preview = await reader.get("/p/" + saved.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      expect.soft((await preview.text()).includes(visible), resource + " UUID preview").toBe(true);
      if (resource === "posts") {
        const links = await newsletter(
          saved,
          `Board here\n\nTimes & fares [${destination}]\n\nButton Title [${other.buttonUrl}]`,
        );
        if (changed) links[0][0] = "center";
        expect.soft(links, "Newsletter button alignment and destinations").toEqual([
          ["left", destination, "_blank", later.buttonText],
          ["center", other.buttonUrl, "_blank", "Button Title"],
        ]);
        const style = await view
          .locator(".kg-button-card a")
          .first()
          .evaluate((link) => {
            const cell = getComputedStyle(link.parentElement!);
            return [
              cell.padding,
              cell.borderRadius,
              cell.backgroundColor,
              getComputedStyle(link).color,
            ];
          });
        expect
          .soft(style)
          .toEqual(["8px 20px 9px", "6px", "rgb(255, 26, 117)", "rgb(255, 255, 255)"]);
      }
      async function publicRead(post: AdminPost, live: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + post.slug + "/",
          {
            params: { key: client.contentKey, formats: "html,plaintext" },
          },
        );
        const page = await reader.get("/" + post.slug + "/");
        for (const response of [api, page]) {
          expect(response.status()).toBe(live ? 200 : 404);
          if (!live) expect((await response.text()).includes("Board here")).toBe(false);
        }
        if (live) {
          const row = (await api.json())[resource][0];
          expect.soft(row).toMatchObject({ id: post.id, html: visible, plaintext: words });
          expect(row).not.toHaveProperty("lexical");
          expect(row).not.toHaveProperty("mobiledoc");
          expect.soft((await page.text()).includes(visible), resource + " Source").toBe(true);
        }
      }
      await publicRead(saved, false);
      const published = await one("publish", 200, () => put(saved, { status: "published" }));
      expect(published).toMatchObject({ status: "published", title, lexical: saved.lexical });
      check(published, nodes, replacement, words);
      await publicRead(published, true);
    }

    const direct = [
      { type: "button", buttonText: null, buttonUrl: "/old/../new trip/", alignment: null },
      { type: "button", buttonText: "No destination", buttonUrl: null },
      { type: "button", buttonText: "  Desk    hours  ", buttonUrl: "desk/", alignment: "right" },
    ];
    const lexical = JSON.stringify({ root: { type: "root", version: 1, children: direct } });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Lexical control", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Direct button", lexical }] },
      }),
    );
    const url = origin + "/new%20trip/";
    check(
      posts[0],
      [{ ...direct[0], buttonUrl: url }, ...direct.slice(1)],
      web("center", url, "Button Title") + web("right", "desk/", "  Desk    hours  "),
      "Button Title Desk hours",
    );
    const prefix = `Button Title [${url}]\n\nDesk hours`;
    const desk = origin + "/p/" + posts[0].uuid + "/desk/";
    expect(await newsletter(posts[0], prefix + " [desk/]", prefix + " [" + desk + "]")).toEqual([
      ["center", url, "_blank", "Button Title"],
      ["right", desk, "_blank", "  Desk    hours  "],
    ]);

    const route = { ...original, buttonUrl: "/abc//../route", buttonText: "Board\n\nnow" };
    const query = {
      ...original,
      buttonUrl: origin + "?pier=1&amp;day=2",
      buttonText: "Times &amp; fares",
    };
    const quoted = { ...original, buttonUrl: '/quotes/"ferry"' };
    const mobiledoc = mobile("0.3.1", [
      ["button", route],
      ["button", query],
      ["button", quoted],
    ]);
    const {
      posts: [paths],
    } = await checkedAdminJson<{ posts: AdminPost[] }>("Button paths", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Routes", mobiledoc }] },
      }),
    );
    const quotedUrl = origin + "/quotes/%22ferry%22";
    expect
      .soft(
        JSON.parse(paths.lexical ?? "").root.children.map(
          (node: typeof original) => node.buttonUrl,
        ),
      )
      .toEqual([origin + "/route", origin + "/?pier=1&amp;day=2", quotedUrl]);
    expect.soft(paths.html).toContain(`href="${origin}/quotes/&quot;ferry&quot;"`);
    const free = await newsletter(
      paths,
      `Board now [${origin}/route]\n\nTimes & fares [${origin}/?pier=1&day=2]\n\nFerry times [${quotedUrl}]`,
    );
    expect.soft(free).toEqual([
      ["center", origin + "/route", "_blank", "Board now"],
      ["center", origin + "/?pier=1&day=2", "_blank", "Times & fares"],
      ["center", quotedUrl, "_blank", "Ferry times"],
    ]);
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});
