import type { APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { adminComments, json, membersComments, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication } from "../member-helpers";

const mode = import.meta.env.MODE;
// Ghost's comment mapper takes the first 500 plaintext characters for staff only.
const opening = "The private survey starts at dawn. ";
const excerpt = opening.padEnd(499, "a") + "Z";
const suffix = "Q marks the private landing.";
const body = excerpt + suffix;

function checkPrivacy(raw: string, label: string) {
  expect.soft(raw, label + " omits the introduction").not.toContain(opening);
  expect.soft(raw, label + " omits the generated excerpt").not.toContain(excerpt);
  expect.soft(raw, label + " omits the private suffix").not.toContain(suffix);
}

test("Only staff see the full 500-character comment excerpt across paid access revocation", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, origin }) => {
      await staffLogin(page, fixture.email, password);
      const staff = page.request;
      const email = "pier@example.test";
      const created = await staff.post(admin + "members/", {
        data: { members: [{ name: "Rae", email, newsletters: [] }] },
      });
      const [member] = (await json(created, 201, "Add a reader")).members;
      const tier = { name: "Pier", currency: "usd", monthly_price: 800, yearly_price: 8000 };
      const added = await staff.post(admin + "tiers/", { data: { tiers: [tier] } });
      const [pass] = (await json(added, 201, "Add a paid tier")).tiers;
      async function grant(active: boolean) {
        const saved = await staff.put(admin + "members/" + member.id + "/", {
          data: { members: [{ id: member.id, email, tiers: active ? [{ id: pass.id }] : [] }] },
        });
        expect((await json(saved, 200, "Change complimentary access")).members[0].comped).toBe(
          active,
        );
      }
      await grant(true);
      const draft = await staff.post(admin + "posts/", {
        data: { posts: [{ title: "At the pier", ...content(body) }] },
      });
      const [{ id, updated_at }] = (await json(draft, 201, "Save the draft")).posts;
      const published = await staff.put(admin + "posts/" + id + "/", {
        data: { posts: [{ updated_at, status: "published", visibility: "paid" }] },
      });
      const [post] = (await json(published, 200, "Publish to paid readers")).posts;
      const reader = await openViewer();
      await reader.goto("/");
      await requestLink(reader, "signin", email);
      await followLink(reader, mailUrl, "signin", 1, email);
      const api = reader.request;
      const guest = await openViewer();
      expect((await guest.request.get("/members/api/member/")).status()).toBe(204);
      const path = "/" + post.slug + "/";
      expect(post.uuid).toMatch(/^[a-f0-9-]{36}$/);
      expect(post.url).toBe(origin + path);
      expect(post.custom_excerpt).toBeNull();
      expect(post.visibility).toBe("paid");
      const relation = {
        id,
        uuid: post.uuid,
        title: post.title,
        url: post.url,
        feature_image: null,
      };

      async function checkReader(paid: boolean) {
        const account = await json(await api.get("/members/api/member/"), 200, "Reader identity");
        expect(account).toMatchObject({
          uuid: member.uuid,
          email,
          paid,
          status: paid ? "comped" : "free",
        });
      }

      async function article(client: APIRequestContext, access: boolean, label: string) {
        const response = await client.get(path);
        expect(response.status(), label).toBe(200);
        const html = await response.text();
        expect(html.includes('data-post-id="' + id + '"'), label + " discussion mount").toBe(
          access,
        );
        if (access) expect(html, label).toContain(body);
        else checkPrivacy(html, label);
      }

      await checkReader(true);
      await article(api, true, "Paid reader");
      const html = "<p>When does the ferry leave?</p>";
      const createdComment = await api.post(membersComments, {
        data: { comments: [{ post_id: id, html }] },
      });
      const [root] = (await json(createdComment, 201, "Start the paid discussion")).comments;
      const expectedComment = { id: root.id, html, status: "published", member: { id: member.id } };
      const detail = root.id + "/?include=post,member";
      const thread = "post/" + id + "/?include=post,member";

      async function moderation(state: string) {
        const response = await staff.get(adminComments + detail);
        const [comment] = (await json(response, 200, state)).comments;
        expect(comment).toMatchObject(expectedComment);
        const observed = { ...comment.post };
        if (mode === "changed-staff" && state === "After revocation")
          observed.excerpt = observed.excerpt.slice(0, 499);
        expect.soft(observed.excerpt, state + " staff excerpt ends at character 500").toBe(excerpt);
        expect(comment.post).toEqual({ ...relation, excerpt });
        expect(await response.text(), state + " staff omit the private suffix").not.toContain(
          suffix,
        );
      }

      await moderation("Before revocation");
      await grant(false);
      await moderation("After revocation");
      await checkReader(false);
      for (const [viewer, client] of [
        ["Former subscriber", api],
        ["Guest", guest.request],
      ] as const) {
        await article(client, false, viewer);
        for (const [kind, endpoint] of [
          ["detail", detail],
          ["thread", thread],
        ]) {
          const label = viewer + " " + kind;
          const response = await client.get(membersComments + endpoint);
          const { comments } = await json(response, 200, label);
          expect(comments, label).toHaveLength(1);
          const [comment] = comments;
          expect(comment, label).toMatchObject(expectedComment);
          const projected = { ...comment.post };
          if (mode === "changed-reader" && viewer === "Former subscriber" && kind === "detail")
            projected.excerpt = excerpt;
          expect.soft(projected, label + " public post projection").toEqual(relation);
          checkPrivacy(await response.text(), label);
        }
      }
    },
    { port: 28635, secondReader: true, complimentaryTiers: true },
  );
});
