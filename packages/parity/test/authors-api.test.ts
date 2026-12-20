import { createRequire } from "node:module";
import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteAuthor, writerEmail } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const posts = admin + "posts/";
const users = admin + "users/";
const body = (fields: object) => ({ data: { posts: [fields] } });
const profile = (fields: object) => ({ data: { users: [fields] } });

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function denied(response: APIResponse, action: string) {
  expect((await checked(response, 403)).errors[0]).toMatchObject({
    type: "NoPermissionError",
    context: "You do not have permission to " + action + " posts",
  });
  expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
}

test("Ghost preserves staff restrictions and updates ordered public profiles, archives and feeds", async () => {
  await withMemberPublication(
    async ({ origin, page, owner, password, openViewer, mailUrl, read }) => {
      const manager = page.request;
      expect(
        (
          await manager.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      await singlePostFixture(manager, origin);
      const author = await openViewer();
      const writer = author.request;
      const person = await inviteAuthor(page, author, mailUrl, origin);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      const query = async (path: string, status = 200, hit = false) => {
        const response = await read(
          "/ghost/api/content/" + path + (path.includes("?") ? "&" : "?") + "key=" + key,
        );
        expect(response.status, path).toBe(status);
        if (worker && hit) expect(response.headers.get("x-ghostflare-cache"), path).toBe("HIT");
        const raw = await response.text();
        for (const secret of [
          writerEmail,
          fixture.email,
          '"last_seen"',
          '"email"',
          '"roles"',
          '"accessibility"',
        ]) {
          expect(raw.includes(secret), "Public author data must exclude staff-only fields").toBe(
            false,
          );
        }
        return JSON.parse(raw);
      };

      const user = users + person.id + "/";
      const self = { id: person.id };
      const primary = { id: owner.id };
      const slugPath = "authors/slug/" + person.slug + "/";
      const archive = "/author/" + person.slug + "/";
      const { roles }: { roles: { name: string; id: string }[] } = await checked(
        await manager.get(admin + "roles/"),
      );
      const changeRole = async (name: string) => {
        const role = roles.find((r) => r.name === name);
        assert(role, "Role available");
        const response = await manager.put(user, profile({ roles: [{ id: role.id }] }));
        await checked(response);
        expect(response.headers()["x-cache-invalidate"]).not.toBe("/*");
      };

      expect((await read("/ghost/api/content/authors/")).status).toBe(403);
      expect((await read("/ghost/api/content/authors/?key=wrong")).status).toBe(401);
      expect((await query(slugPath, 404)).errors[0].context).toBe("Author not found.");
      expect(
        (await writer.put(users + owner.id + "/", profile({ bio: "Unauthorized" }))).status(),
      ).toBe(403);
      for (const patch of [
        { name: "" },
        { bio: "x".repeat(251) },
        { website: "bad url" },
        { website: "javascript:alert(1)" },
      ]) {
        expect((await checked(await writer.put(user, profile(patch)), 422)).errors[0].type).toBe(
          "ValidationError",
        );
      }
      const cover = "/content/images/2026/01/cover.png";
      const details = {
        cover_image: origin + cover,
        facebook: "ferry",
        threads: "ferry",
        bluesky: "ferry.example.test",
        mastodon: "social.example.test/@ferry",
        tiktok: "ferry",
        youtube: "ferry",
        instagram: "ferry",
        linkedin: "ferry",
        meta_title: "Island news",
        meta_description: "The harbor beat",
      };
      const edited = await writer.put(
        user + "?include=count.posts",
        profile({ ...details, cover_image: cover }),
      );
      expect((await checked(edited)).users[0]).toMatchObject({ ...details, count: { posts: 0 } });
      expect(edited.headers()["x-cache-invalidate"]).toBe("/*");
      const expected = { ...person, ...details, url: origin + archive };

      const invalid = await manager.post(posts, body({ title: "Empty", authors: [] }));
      expect((await checked(invalid, 422)).errors[0].context).toBe(
        "At least one author is required.",
      );
      const created = await manager.post(
        posts,
        body({
          title: "Tide tables",
          authors: [{ slug: person.slug }, writerEmail, { id: "bbbbbbbbbbbbbbbbbbbbbbbb" }],
        }),
      );
      const draft = (await checked(created, 201)).posts[0];
      expect(draft.authors).toMatchObject([{ ...self, email: writerEmail }, primary]);
      expect((await query("authors/?filter=slug:" + person.slug)).meta.pagination.total).toBe(0);
      expect((await read(archive)).status).toBe(404);
      const path = posts + draft.id + "/";
      const current = async () => (await checked(await manager.get(path))).posts[0];
      const edit = async (actor: APIRequestContext, patch: object) => {
        const { updated_at } = await current();
        return actor.put(path, body({ updated_at, ...patch }));
      };
      const assign = async (actor: APIRequestContext, patch: object) => {
        const [post] = (await checked(await edit(actor, patch))).posts;
        return post;
      };
      expect((await checked(await edit(manager, { authors: [] }), 422)).errors[0].context).toBe(
        "At least one author is required.",
      );
      await denied(await edit(writer, { authors: [primary, self] }), "edit");
      expect((await current()).updated_at).toBe(draft.updated_at);
      // Only the primary author is checked on input. Ghost then drops this
      // relation entirely for Author and Contributor, preserving coauthors.
      expect((await assign(writer, { authors: [self] })).authors).toMatchObject([self, primary]);
      await assign(manager, { authors: [fixture.email, writerEmail] });
      for (const role of ["Contributor", "Author"]) {
        await changeRole(role);
        const before = await current();
        await denied(await writer.delete(path), "destroy");
        await denied(await edit(writer, { authors: [self, primary] }), "edit");
        await denied(await edit(writer, { authors: [] }), "edit");
        if (role === "Contributor")
          await denied(await edit(writer, { status: "published" }), "edit");
        expect((await current()).updated_at).toBe(before.updated_at);
        const changed = await assign(writer, {
          title: "Tide tables by " + role,
          authors: [primary],
        });
        expect(changed).toMatchObject({
          title: "Tide tables by " + role,
          authors: [primary, self],
        });
        expect(
          (await checked(await writer.get(posts + "?filter=authors.id:" + person.id))).posts,
        ).toMatchObject([{ id: draft.id }]);
      }
      const stale = await manager.put(
        path,
        body({ updated_at: "2001-01-01T00:00:00.000Z", authors: [self] }),
      );
      expect((await checked(stale, 409)).errors[0].code).toBe("UPDATE_COLLISION");
      expect((await current()).authors).toMatchObject([primary, self]);

      const pageResult = await manager.post(admin + "pages/", {
        data: { pages: [{ title: "The team", status: "published", authors: [self] }] },
      });
      const pageId = (await checked(pageResult, 201)).pages[0].id;
      expect((await query(slugPath + "?include=count.posts")).authors[0]).toEqual({
        ...expected,
        count: { posts: 0 },
      });
      const pageOnly = await read(archive);
      expect(pageOnly.status).toBe(200);
      expect(await pageOnly.text()).not.toContain("The team");
      expect((await manager.delete(admin + "pages/" + pageId + "/")).status()).toBe(204);
      expect((await read(archive)).status).toBe(404);

      const live = await assign(writer, { status: "published" });
      const item = "posts/" + draft.id + "/";
      const included = item + "?include=authors";
      expect((await query(item)).posts[0]).not.toHaveProperty("authors");
      for (const filter of [
        "author:" + person.slug,
        "authors.slug:" + person.slug,
        "authors.id:" + person.id,
      ]) {
        expect((await query("posts/?filter=" + filter)).posts).toMatchObject([{ id: draft.id }]);
      }
      expect((await query("posts/?filter=primary_author:" + person.slug)).posts).toEqual([]);
      const bySlug = await query(slugPath + "?fields=name,url");
      expect(bySlug.authors).toEqual([{ name: person.name, slug: person.slug, url: expected.url }]);
      const list = await query("authors/?fields=name,slug&filter=slug:[test," + person.slug + "]");
      expect(list.authors).toEqual([
        { name: fixture.name, slug: "test" },
        { name: person.name, slug: person.slug },
      ]);
      const browse = await query("authors/?limit=1&include=count.posts");
      expect(browse.authors).toEqual([{ ...expected, count: { posts: 1 } }]);
      expect(browse.meta.pagination).toMatchObject({ total: 2, next: 2 });
      for (const warm of [false, true]) {
        const post = (await query(included, 200, warm)).posts[0];
        expect(post.authors).toMatchObject([primary, expected]);
        const first = import.meta.env.MODE === "changed" ? post.authors[1] : post.primary_author;
        expect(first, "Content API identifies the first saved author").toEqual(post.authors[0]);
        const result = await read(archive);
        expect(result.status).toBe(200);
        if (worker && warm) expect(result.headers.get("x-ghostflare-cache")).toBe("HIT");
        const html = await result.text();
        expect(html).toContain(live.title);
        expect(html).toContain('name="description" content="The harbor beat"');
        for (const href of [
          "x.com/mayaferries",
          "www.facebook.com/ferry",
          "www.linkedin.com/in/ferry",
          "bsky.app/profile/ferry.example.test",
          "www.threads.net/@ferry",
          "social.example.test/@ferry",
          "www.tiktok.com/@ferry",
          "www.youtube.com/ferry",
          "www.instagram.com/ferry",
        ]) {
          expect(html).toContain('href="https://' + href + '"');
        }
        expect(html).not.toContain(writerEmail);
        expect((await query(slugPath + "?include=count.posts", 200, warm)).authors).toEqual([
          { ...expected, count: { posts: 1 } },
        ]);
      }
      const feed = await read(archive + "rss/");
      expect(feed.status).toBe(200);
      const xml = await feed.text();
      expect(xml.match(/<item>/g)).toHaveLength(1);
      expect(xml).toContain("<dc:creator><![CDATA[" + fixture.name + "]]></dc:creator>");
      expect(xml).toContain("<![CDATA[" + person.name + " - " + fixture.site + "]]>");
      expect((await read(archive + "page/2/")).status).toBe(404);
      expect((await read(archive + "page/1/")).status).toBe(301);

      const rename = await writer.put(
        user,
        profile({ name: "Maya at Sea", slug: "test", bio: "New biography" }),
      );
      const [updated] = (await checked(rename)).users;
      expect(updated.slug).toBe("test-2");
      expect((await read(archive)).status).toBe(404);
      await query(slugPath, 404);
      expect((await query(included)).posts[0].authors[1]).toMatchObject({
        slug: "test-2",
        bio: "New biography",
      });
      const next = "/author/test-2/";
      expect(await (await read(next)).text()).toContain("New biography");
      await changeRole("Editor");
      const reordered = await assign(writer, { authors: [self, primary] });
      expect(reordered).toMatchObject({ authors: [self, primary], primary_author: self });
      const GhostContentAPI = createRequire(import.meta.url)("@tryghost/content-api");
      const client = new GhostContentAPI({ url: origin, key, version: "v6.0" });
      const [authorRecord, matches] = await Promise.all([
        client.authors.read({ id: person.id }, { include: "count.posts" }),
        client.posts.browse({ filter: "primary_author:test-2", include: "authors" }),
      ]).catch(() => {
        throw new Error("Could not query author and posts using the Ghost client");
      });
      expect(authorRecord).toEqual({
        ...expected,
        name: updated.name,
        slug: updated.slug,
        bio: updated.bio,
        url: origin + next,
        count: { posts: 1 },
      });
      expect([...matches]).toMatchObject([
        { id: draft.id, authors: [self, primary], primary_author: self },
      ]);
      await assign(writer, { authors: [primary] });
      expect((await read(next)).status).toBe(404);
      expect((await query("posts/?filter=author:test-2")).posts).toEqual([]);
      await assign(manager, { authors: [self, primary] });
      expect((await read(next)).status).toBe(200);
      await assign(manager, { status: "draft" });
      expect((await read(next)).status).toBe(404);
      await query("authors/" + person.id + "/", 404);
      await changeRole("Author");
      expect((await writer.delete(path)).status()).toBe(204);

      // A supplied publication time controls archive ordering. Ghost makes
      // both posts public immediately when explicitly marked published.
      const dates = ["2099-03-04T08:00:00.000Z", "2020-01-02T15:00:00.000Z"];
      for (const published_at of dates) {
        const response = await manager.post(
          posts,
          body({
            title: "Crossing " + published_at.slice(0, 4),
            status: "published",
            published_at,
            authors: [primary, self],
          }),
        );
        expect((await checked(response, 201)).posts[0].published_at).toBe(published_at);
      }
      const archivePosts = await query("posts/?filter=author:test-2");
      expect(
        archivePosts.posts.map((p: { published_at: string }) =>
          new Date(p.published_at).toISOString(),
        ),
      ).toEqual(dates);
      const html = await (await read(next)).text();
      expect(html).toMatch(/Crossing 2099[\s\S]*Crossing 2020/);
    },
    { port: 2388, secondReader: true },
  );
});
