import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { request, type APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { worker } from "../member-helpers";
import { publication } from "../target";

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

test("Ordered tag assignments, filtered queries and warm archives follow the same publication", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication({}, true)
    : publication(undefined, 2386);
  const { origin } = target;
  const staff = await request.newContext({
    baseURL: origin + "/ghost/api/admin/",
    extraHTTPHeaders: { Origin: origin },
  });
  try {
    if ("start" in target) target.start?.();
    const other = "reader" in target ? target.reader : null;
    if (worker) assert(other, "A separate reader Worker must be running");
    const read = (path: string) =>
      other
        ? other.fetch(origin + path, { redirect: "manual" })
        : fetch(origin + path, { redirect: "manual" });
    const password = randomUUID();
    const { name, email, site } = fixture;
    await checked(
      await staff.post("authentication/setup/", {
        data: { setup: [{ blogTitle: site, name, email, password }] },
      }),
      201,
    );
    expect((await staff.post("session/", { data: { username: email, password } })).status()).toBe(
      201,
    );
    const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    const query = async (path: string, status = 200, hit = false) => {
      const result = await read(
        "/ghost/api/content/" + path + (path.includes("?") ? "&" : "?") + "key=" + key,
      );
      expect(result.status, path).toBe(status);
      if (worker && hit) expect(result.headers.get("x-ghostflare-cache"), path).toBe("HIT");
      return JSON.parse(await result.text());
    };
    const tagData = (tag: object) => ({ data: { tags: [tag] } });
    const postData = (post: object) => ({ data: { posts: [post] } });
    const api = "tags/";
    const label = "Wind & Water";
    const slug = "wind-water";
    const archive = "/tag/" + slug + "/";
    const url = origin + archive;
    const slugQuery = api + "slug/" + slug + "/?include=count.posts";
    const listing = "posts/?include=tags&filter=tag:" + slug;
    const title = "Departures";
    const text = "A clear morning for sailing.";
    const body = content(text).lexical;
    for (const [path, status] of [
      ["/ghost/api/admin/tags/", 403],
      ["/ghost/api/content/tags/", 403],
      ["/ghost/api/content/tags/?key=wrong", 401],
    ] as const)
      expect((await read(path)).status).toBe(status);
    const invalid = await staff.post(api, tagData({ name: "" }));
    expect((await checked(invalid, 422)).errors[0]).toMatchObject({
      type: "ValidationError",
      property: "name",
    });
    const created = await staff.post(api, tagData({ name: label, description: "Sea conditions" }));
    const [tag] = (await checked(created, 201)).tags;
    const tagPath = api + tag.id + "/";
    expect(new URL(created.headers().location, origin).pathname).toBe(
      "/ghost/api/admin/" + tagPath,
    );
    expect(created.headers()["x-cache-invalidate"]).toBe("/*");
    expect(tag).toMatchObject({ name: label, slug, visibility: "public", url });
    const proof = (
      await checked(await staff.post(api, tagData({ name: "#Proof", slug: null })), 201)
    ).tags[0];
    expect(proof).toMatchObject({
      slug: "hash-proof",
      visibility: "internal",
      url: origin + "/404/",
    });
    const [draft] = (
      await checked(
        await staff.post(
          "posts/",
          postData({
            title,
            lexical: body,
            tags: ["#Proof", { id: tag.id }, "Ferries", "FERRIES"],
          }),
        ),
        201,
      )
    ).posts;
    const path = "posts/" + draft.id + "/";
    const internal = {
      name: "#Proof",
      visibility: "internal",
      slug: "hash-proof",
      url: origin + "/404/",
    };
    const visible = { name: label, id: tag.id, slug, url };
    expect(draft).toMatchObject({
      tags: [internal, visible, { slug: "ferries" }],
      primary_tag: null,
    });
    expect(draft.tags[0].id).toBe(proof.id);
    expect((await checked(await staff.get(slugQuery))).tags[0].count.posts).toBe(1);
    expect((await query(slugQuery, 404)).errors[0].context).toBe("Tag not found.");
    const unused = await query("tags/?filter=slug:" + slug);
    // Ghost drops unused tags after calculating the matching page.
    expect(unused.tags).toEqual([]);
    expect(unused.meta.pagination.total).toBe(1);
    expect((await read(archive)).status).toBe(404);
    const edit = async (updated_at: string, patch: object) =>
      (await checked(await staff.put(path, postData({ updated_at, ...patch })))).posts[0];
    const post = await edit(draft.updated_at, { status: "published" });
    expect(post.tags).toEqual(draft.tags);
    const bySlug = "posts/slug/departures/";
    const full = bySlug + "?include=tags";
    expect((await query(bySlug)).posts[0]).not.toHaveProperty("tags");
    const first = (await query(full)).posts[0];
    const primary = import.meta.env.MODE === "changed" ? first.tags[1] : first.primary_tag;
    expect(primary, "Internal first tag suppresses the primary tag").toBeNull();
    expect(first.tags).toMatchObject([internal, visible, { slug: "ferries" }]);
    expect(first.tags[1]).not.toHaveProperty("updated_at");
    const ordered = await query("tags/?filter=slug:[wind-water,ferries]&fields=name,slug");
    expect(ordered.tags).toEqual([
      { name: label, slug },
      { name: "Ferries", slug: "ferries" },
    ]);
    expect(
      (await query("posts/?filter=tag:[wind-water,ferries]&limit=all")).meta.pagination,
    ).toMatchObject({ limit: 100, total: 1 });
    expect((await query("posts/?filter=primary_tag:" + slug)).posts).toEqual([]);
    for (const filter of ["tag:hash-proof", "tags.slug:ferries", "tags.id:" + tag.id]) {
      expect((await query("posts/?filter=" + filter)).posts).toMatchObject([{ id: post.id }]);
      expect((await checked(await staff.get("posts/?filter=" + filter))).posts).toMatchObject([
        { id: post.id },
      ]);
    }
    expect((await query("tags/slug/hash-proof/")).tags[0]).toMatchObject(internal);
    expect(
      (await query("tags/?filter=visibility:internal&include=count.posts")).tags,
    ).toMatchObject([{ ...internal, count: { posts: 1 } }]);
    expect((await read("/tag/hash-proof/")).status).toBe(404);
    expect((await read("/tag/hash-proof/rss/")).status).toBe(404);
    for (const feed of ["/rss/", archive + "rss/"]) {
      const response = await read(feed);
      expect(response.status, feed).toBe(200);
      const xml = await response.text();
      expect(xml).toContain("<link>" + origin + "/</link>");
      expect(xml).toContain('<atom:link href="' + origin + feed + '"');
      expect(xml).toContain("<category><![CDATA[Wind & Water]]></category>");
      expect(xml).toContain("<category><![CDATA[Ferries]]></category>");
      expect(xml).not.toContain("#Proof");
      if (feed !== "/rss/") expect(xml.match(/<item>/g)).toHaveLength(1);
    }
    const unlinked = await (await read("/departures/")).text();
    expect(unlinked).not.toContain('gh-article-tag" href');
    expect(unlinked).not.toContain("#Proof");
    const invalidEdit = await staff.put(
      path,
      postData({ updated_at: "2001-01-01T00:00:00.000Z", tags: ["Lost"] }),
    );
    expect((await checked(invalidEdit, 409)).errors[0].code).toBe("UPDATE_COLLISION");
    expect((await staff.get("tags/slug/lost/")).status()).toBe(404);
    const reordered = await edit(post.updated_at, {
      tags: [{ id: tag.id }, { id: draft.tags[0].id }],
    });
    expect(reordered).toMatchObject({ tags: [visible, internal], primary_tag: visible });
    expect((await read("/tag/ferries/")).status).toBe(404);
    const GhostContentAPI = createRequire(import.meta.url)("@tryghost/content-api");
    const client = new GhostContentAPI({ url: origin, key, version: "v6.0" });
    const [topic, matches] = await Promise.all([
      client.tags.read({ slug }, { include: "count.posts" }),
      client.posts.browse({ filter: "primary_tag:" + slug, include: "tags" }),
    ]).catch(() => {
      throw new Error("Could not query tags with the Ghost client");
    });
    expect(topic).toMatchObject({ ...visible, count: { posts: 1 } });
    expect(matches.meta.pagination.total).toBe(1);
    expect([...matches]).toMatchObject([
      { id: post.id, primary_tag: visible, tags: [visible, internal] },
    ]);
    const [another] = (
      await checked(await staff.post("posts/", postData({ title: "On deck", tags: [label] })), 201)
    ).posts;
    expect(another.tags).toMatchObject([visible]);
    const filtered = await checked(await staff.get("posts/?filter=tag:" + slug + "&limit=1"));
    expect(filtered.meta.pagination).toMatchObject({ next: 2, total: 2 });
    expect((await checked(await staff.get(slugQuery))).tags[0].count.posts).toBe(2);
    for (const suffix of ["", "page/1/"]) {
      const redirect = await read(suffix ? archive + suffix : archive.slice(0, -1));
      expect(redirect.status).toBe(301);
      expect(new URL(redirect.headers.get("location")!, origin).href).toBe(url);
    }
    expect((await read(archive + "page/2/")).status).toBe(404);
    for (const warm of [false, true]) {
      const result = await read(archive);
      expect(result.status).toBe(200);
      if (worker && warm) expect(result.headers.get("x-ghostflare-cache")).toBe("HIT");
      const raw = await result.text();
      expect(raw).toContain("Wind &amp; Water");
      expect(raw).toContain("Sea conditions");
      expect(raw).toContain(text);
      expect(raw).not.toContain("On deck");
      expect((await query(listing, 200, warm)).posts).toMatchObject([
        { id: post.id, primary_tag: visible },
      ]);
      expect((await query(slugQuery, 200, warm)).tags[0]).toMatchObject({
        ...visible,
        count: { posts: 1 },
      });
      expect((await query(full, 200, warm)).posts[0].primary_tag).toMatchObject(visible);
    }
    const changed = await staff.put(tagPath, tagData({ name: "Weather", slug: "weather" }));
    expect((await checked(changed)).tags[0]).toMatchObject({ id: tag.id, slug: "weather" });
    expect(changed.headers()["x-cache-invalidate"]).toBe("/*");
    expect((await read(archive)).status).toBe(404);
    expect((await query(listing)).posts).toEqual([]);
    await query(slugQuery, 404);
    expect((await query(full)).posts[0].primary_tag.slug).toBe("weather");
    const weather = "/tag/weather/";
    expect(await (await read(weather)).text()).toContain(title);
    const current = (await checked(await staff.get(path))).posts[0];
    const cleared = await edit(current.updated_at, { tags: [] });
    expect(cleared).toMatchObject({ tags: [], primary_tag: null });
    expect((await query(full)).posts[0]).toMatchObject({ tags: [], primary_tag: null });
    expect((await read(weather)).status).toBe(404);
    await edit(cleared.updated_at, { tags: ["Weather", "Ferries"] });
    expect((await read(weather)).status).toBe(200);
    const removed = await staff.delete(tagPath);
    expect(removed.status()).toBe(204);
    expect(removed.headers()["x-cache-invalidate"]).toBe("/*");
    expect((await read(weather)).status).toBe(404);
    expect((await staff.get(tagPath)).status()).toBe(404);
    expect((await checked(await staff.delete(tagPath), 404)).errors[0]).toMatchObject({
      type: "NotFoundError",
      message: "Resource not found error, cannot delete tag.",
    });
    expect((await checked(await staff.get(path))).posts[0]).toMatchObject({
      tags: [{ name: "Ferries" }],
      primary_tag: { slug: "ferries" },
    });
    expect((await query(full)).posts[0].primary_tag.slug).toBe("ferries");
    // Ghost renders the first remaining relation but its primary_tag
    // filter still requires the original sort_order of zero.
    expect((await query("posts/?filter=primary_tag:ferries")).posts).toEqual([]);
    expect((await query("posts/?filter=tag:ferries")).posts).toMatchObject([{ id: post.id }]);
    expect((await read("/tag/ferries/")).status).toBe(200);
    const final = (await checked(await staff.get(path))).posts[0];
    await edit(final.updated_at, { status: "draft" });
    expect((await read("/tag/ferries/")).status).toBe(404);
    expect((await query("posts/?filter=tag:ferries")).posts).toEqual([]);
  } finally {
    try {
      await staff.dispose();
    } finally {
      await target.stop?.();
    }
  }
});
