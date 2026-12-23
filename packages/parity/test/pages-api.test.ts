import { createRequire } from "node:module";
import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";
import { archive, readUploadedTheme, themeApi } from "../theme-helpers";

const pages = admin + "pages/";
const posts = admin + "posts/";
const api = "/ghost/api/content/";
const title = "Ticket office";
const text = "The last boat leaves at sunset.";
const document = content(text);

async function checked(response: APIResponse, expected = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(expected);
  return response.json();
}

test("Page identifiers, title display and audience changes stay separate from posts", async () => {
  await withMemberPublication(async ({ origin, page, openViewer, password, mailUrl }) => {
    const staff = page.request;
    const reader = await openViewer();
    const member = await openViewer();
    expect(
      (
        await staff.post(admin + "session/", { data: { username: fixture.email, password } })
      ).status(),
    ).toBe(201);
    await member.goto("/");
    await requestLink(member, "signup");
    await followLink(member, mailUrl, "signup", 1);
    const key = (await (await reader.request.get("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    const data = (record: object) => ({ data: { pages: [record] } });
    const initial = data({ title, lexical: document.lexical });
    for (const viewer of [reader, member]) {
      expect((await viewer.request.get(pages)).status()).toBe(403);
      expect((await viewer.request.post(pages, initial)).status()).toBe(403);
    }
    const draft = (await checked(await staff.post(pages, initial), 201)).pages[0];
    expect(draft).toMatchObject({
      title,
      status: "draft",
      slug: "ticket-office",
      show_title_and_feature_image: true,
    });
    expect(draft).not.toHaveProperty("email_only");
    expect(draft).not.toHaveProperty("email_subject");
    const path = pages + draft.id + "/";
    const byId = api + "pages/" + draft.id + "/?key=" + key;
    const slugPath = "/ticket-office/";
    const edit = await reader.request.get("/p/" + draft.uuid + "/edit/", { maxRedirects: 0 });
    expect(edit.status()).toBe(302);
    expect(new URL(edit.headers().location, origin).href).toBe(
      origin + "/ghost/#/editor/page/" + draft.id + "/",
    );
    expect((await staff.get(pages + "slug" + slugPath)).status()).toBe(200);
    expect((await reader.request.get(byId)).status()).toBe(404);
    const control = (
      await checked(
        await staff.post(posts, {
          data: { posts: [{ title, status: "published" }] },
        }),
        201,
      )
    ).posts[0];
    expect(control.slug).toBe("ticket-office-2");
    const second = (
      await checked(await staff.post(pages, data({ title: "Boat hire", status: "published" })), 201)
    ).pages[0];
    const draftsFirst = await checked(await staff.get(pages + "?limit=1"));
    expect(draftsFirst.pages[0].id).toBe(draft.id);
    expect(JSON.parse(draftsFirst.pages[0].lexical)).toEqual(JSON.parse(document.lexical));
    expect(draftsFirst.pages[0]).not.toHaveProperty("html");
    const filtered = await checked(await staff.get(pages + "?filter=slug:ticket-office&limit=1"));
    expect(filtered.meta.pagination.total).toBe(1);
    expect(filtered.pages[0].id).toBe(draft.id);
    for (const [resource, record] of [
      ["posts", draft],
      ["pages", control],
    ] as const) {
      const wrong = resource + "/" + record.id + "/";
      for (const response of [
        await staff.get(admin + wrong),
        await reader.request.get(api + wrong + "?key=" + key),
      ]) {
        expect((await checked(response, 404)).errors[0]).toMatchObject({
          type: "NotFoundError",
          context: resource === "pages" ? "Page not found." : "Post not found.",
        });
      }
    }
    const stale = await staff.put(
      path,
      data({ title: "Lost edit", updated_at: "2018-01-01T00:00:00.000Z" }),
    );
    expect((await checked(stale, 409)).errors[0].code).toBe("UPDATE_COLLISION");
    const save = async (updated_at: string, patch: object) => {
      const response = await staff.put(path, data({ updated_at, ...patch }));
      expect(response.headers()["x-cache-invalidate"]).toBe("/*");
      return (await checked(response)).pages[0];
    };
    const published = await save(draft.updated_at, {
      status: "published",
      show_title_and_feature_image: false,
    });
    const url = origin + slugPath;
    expect(published).toMatchObject({ title, url, show_title_and_feature_image: false });
    expect((await reader.request.get(api + "pages/")).status()).toBe(403);
    expect((await reader.request.get(api + "pages/?key=wrong")).status()).toBe(401);
    const GhostContentAPI = createRequire(import.meta.url)("@tryghost/content-api");
    const client = new GhostContentAPI({ url: origin, key, version: "v6.0" });
    const [bySlug, listing] = await Promise.all([
      client.pages.read({ slug: draft.slug }, { include: "authors" }),
      client.pages.browse({ include: "authors" }),
    ]).catch(() => {
      throw new Error("Could not read pages using the Ghost Content API client");
    });
    const pageIds = listing.map((row: { id: string }) => row.id);
    expect(pageIds.filter((id: string) => id === draft.id || id === second.id)).toEqual([
      second.id,
      draft.id,
    ]);
    const projection = await checked(
      await reader.request.get(api + "pages/?fields=title,url&key=" + key),
    );
    expect(projection.pages.find((item: { title: string }) => item.title === title)).toEqual({
      title,
      url,
    });
    const matches = await checked(
      await reader.request.get(api + "pages/?filter=slug:ticket-office&limit=1&key=" + key),
    );
    expect(matches.meta.pagination.total).toBe(1);
    expect(matches.pages[0].id).toBe(draft.id);
    for (const item of [bySlug, listing.find((row: { id: string }) => row.id === draft.id)]) {
      expect(item.uuid === draft.uuid, "The Content client receives the saved page UUID").toBe(
        true,
      );
      expect(item).toMatchObject({
        id: draft.id,
        title,
        url,
        html: document.html,
        show_title_and_feature_image: false,
        primary_author: { name: fixture.name },
      });
    }
    await reader.goto(slugPath);
    expect(await reader.title()).toBe(title);
    expect(await reader.locator(".gh-article-header").count()).toBe(0);
    expect(await reader.locator(".gh-content").innerText()).toBe(text);
    for (const warm of [false, true]) {
      const response = await reader.request.get(byId);
      expect((await checked(response)).pages[0]).toMatchObject({
        id: draft.id,
        title,
        url,
        slug: draft.slug,
        html: document.html,
        access: true,
        show_title_and_feature_image: false,
      });
      if (worker && warm) expect(response.headers()["x-ghostflare-cache"]).toBe("HIT");
    }
    const { upload, activate } = themeApi(page);
    const extra: Record<string, string> = worker
      ? { "page.liquid": "<h1>Map · {{ post.title }}</h1>" }
      : {
          "page.hbs":
            "<!doctype html><html><head>{{ghost_head}}</head><body><h1>Map · {{#post}}{{title}}{{/post}}</h1>{{ghost_foot}}</body></html>",
        };
    expect((await upload(archive("harbor", "Post", true, extra))).status()).toBe(200);
    await activate("harbor");
    await readUploadedTheme(reader, url, "Map · " + title);
    await readUploadedTheme(reader, control.url, "Post · " + title);
    await activate("source");
    const restricted = await save(published.updated_at, {
      visibility: "members",
      show_title_and_feature_image: true,
    });
    for (const viewer of [member, reader, reader, member]) {
      const response = await viewer.goto(slugPath);
      expect(response?.status()).toBe(200);
      expect((await response!.text()).includes(text)).toBe(viewer === member);
      expect(await viewer.locator(".gh-article-title").innerText()).toBe(title);
      if (viewer === reader)
        expect(await viewer.locator(".gh-content").innerText()).toContain(
          "This page is for subscribers only",
        );
      const record = (await checked(await viewer.request.get(byId))).pages[0];
      expect(record.uuid === draft.uuid, "The page UUID is independent of reader membership").toBe(
        true,
      );
      expect(record.access).toBe(false);
      expect(JSON.stringify(record).includes(text), "Keyed page body stays restricted").toBe(false);
    }
    const withdrawn = await save(restricted.updated_at, { status: "draft" });
    for (const viewer of [member, reader]) {
      expect((await viewer.request.get(byId)).status()).toBe(404);
      expect((await viewer.request.get(slugPath)).status()).toBe(404);
    }
    expect(withdrawn.published_at).toBe(published.published_at);
    const preview = await reader.request.get("/p/" + draft.uuid + "/?member_status=free");
    expect(preview.status()).toBe(200);
    expect((await preview.text()).includes(text)).toBe(true);
    expect((await staff.delete(path)).status()).toBe(204);
    expect((await staff.get(path)).status()).toBe(404);
    expect((await reader.request.get(control.url)).status()).toBe(200);
  });
});
