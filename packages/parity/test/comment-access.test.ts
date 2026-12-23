import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication } from "../member-helpers";

const comments = "/members/api/comments/";
const changed = import.meta.env.MODE === "changed";

async function result(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  return response.json();
}

// Ghost's members-comments/post-access.test.js distinguishes reading the discussion
// through the API from opening the article and taking part in its discussion.
test("Losing paid access preserves the discussion and authorship but stops new posts and votes", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, read }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      const email = "jetty@example.test";
      const created = await staff.post(admin + "members/", {
        data: { members: [{ name: "Rae", email, newsletters: [] }] },
      });
      const [member] = (await result(created, 201, "Add a reader")).members;
      const tier = { name: "Jetty", currency: "usd", monthly_price: 800, yearly_price: 8000 };
      const added = await staff.post(admin + "tiers/", { data: { tiers: [tier] } });
      const [pass] = (await result(added, 201, "Add a paid tier")).tiers;
      async function grant(active: boolean) {
        const saved = await staff.put(admin + "members/" + member.id + "/", {
          data: { members: [{ id: member.id, email, tiers: active ? [{ id: pass.id }] : [] }] },
        });
        expect((await result(saved, 200, "Change complimentary access")).members[0].comped).toBe(
          active,
        );
      }
      await grant(true);
      const secret = "Subscribers meet under the eastern lighthouse.";
      const draft = await staff.post(admin + "posts/", {
        data: { posts: [{ title: "At the jetty", ...content(secret) }] },
      });
      const [{ id, updated_at }] = (await result(draft, 201, "Save the draft")).posts;
      const published = await staff.put(admin + "posts/" + id + "/", {
        data: { posts: [{ updated_at, status: "published", visibility: "paid" }] },
      });
      const [post] = (await result(published, 200, "Publish to paid readers")).posts;
      const reader = await openViewer();
      await reader.goto("/");
      await requestLink(reader, "signin", email);
      await followLink(reader, mailUrl, "signin", 1, email);
      const api = reader.request;
      const checkArticle = async (access: boolean) => {
        const article = await api.get("/" + post.slug + "/");
        expect(article.status()).toBe(200);
        const html = await article.text();
        expect(html.includes(secret)).toBe(access);
        expect(html.includes('data-post-id="' + id + '"'), "Source comments mount").toBe(access);
      };
      await checkArticle(true);
      const html = "<p>What time is the boat?</p>";
      const postComment = () => api.post(comments, { data: { comments: [{ post_id: id, html }] } });
      const [root] = (await result(await postComment(), 201, "Post with access")).comments;
      const path = comments + root.id + "/";
      expect((await api.post(path + "like/")).status()).toBe(204);
      const control = await staff.get(admin + "comments/" + root.id + "/?include=post");
      const [internal] = (await result(control, 200, "Moderator can read the paid excerpt"))
        .comments;
      expect(internal.post.excerpt.trim()).toBe(secret);
      await grant(false);
      await checkArticle(false);
      for (const [viewer, get] of [
        ["Anonymous", read],
        ["Former subscriber", (endpoint: string) => api.get(endpoint)],
      ] as const) {
        for (const endpoint of [comments + "post/" + id + "/", path]) {
          const response = await get(endpoint + "?include=post");
          const status =
            typeof response.status === "function" ? response.status() : response.status;
          expect(status, viewer + " discussion status").toBe(200);
          const raw = await response.text();
          const [comment] = JSON.parse(raw).comments;
          expect(comment).toMatchObject({ html, post: { id, title: post.title } });
          expect.soft(comment.post.uuid === post.uuid, viewer + " discussion UUID").toBe(true);
          expect(comment.post).not.toHaveProperty("excerpt");
          const inspected =
            changed && viewer === "Anonymous" && endpoint === path ? raw + secret : raw;
          expect
            .soft(inspected.includes(secret), "Discussion must omit the paid paragraph")
            .toBe(false);
        }
      }
      expect((await postComment()).status()).toBe(403);
      expect((await api.delete(path + "like/")).status()).toBe(204);
      expect((await api.post(path + "dislike/")).status()).toBe(403);
      const updated = "<p>Is the ferry still running?</p>";
      const edit = await api.put(path, { data: { comments: [{ html: updated }] } });
      expect((await result(edit, 200, "Correct a previous comment")).comments[0].html).toBe(
        updated,
      );
      const removed = await api.put(path, { data: { comments: [{ status: "deleted" }] } });
      expect((await result(removed, 200, "Remove a previous comment")).comments[0]).toMatchObject({
        html: null,
        status: "deleted",
      });
      const after = await read(path);
      expect(after.status).toBe(200);
      const raw = await after.text();
      expect(raw.includes("ferry still running")).toBe(false);
      expect(JSON.parse(raw).comments?.[0]).toMatchObject({ status: "deleted", html: null });
      const final = await read(comments + "post/" + id + "/");
      expect(final.status).toBe(200);
      expect(JSON.parse(await final.text()).comments).toEqual([]);
    },
    { port: 2528, secondReader: true, complimentaryTiers: true },
  );
});
