import type { APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { adminComments, json, membersComments, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication } from "../member-helpers";

const mode = import.meta.env.MODE;
const opening = "Meet below the north signal tower. ";
const excerpt = opening.padEnd(499, "a") + "Z";
const suffix = "Boats return by midnight.";
const parentText = "Which signal should we watch?";
const replyText = "Look for the green light.";

test("A hidden parent keeps its visible reply when the author loses paid access", async () => {
  await withMemberPublication(
    async ({ page, password, owner, openViewer, mailUrl }) => {
      await staffLogin(page, fixture.email, password);
      const staff = page.request;
      const tier = { name: "Signal", currency: "usd", monthly_price: 800, yearly_price: 8000 };
      const added = await staff.post(admin + "tiers/", { data: { tiers: [tier] } });
      const [pass] = (await json(added, 201, "Create a tier")).tiers;

      async function reader(name: string, links: number) {
        const email = name.toLowerCase() + "@example.test";
        const created = await staff.post(admin + "members/", {
          data: { members: [{ name, email, newsletters: [] }] },
        });
        const [member] = (await json(created, 201, "Create reader")).members;
        async function grant(active: boolean) {
          const saved = await staff.put(admin + "members/" + member.id + "/", {
            data: { members: [{ id: member.id, email, tiers: active ? [{ id: pass.id }] : [] }] },
          });
          expect((await json(saved, 200, "Update complimentary tier")).members[0].comped).toBe(
            active,
          );
        }
        await grant(true);
        const viewer = await openViewer();
        await viewer.goto("/");
        await requestLink(viewer, "signin", email);
        await followLink(viewer, mailUrl, "signin", links, email);
        const api = viewer.request;
        async function identify(paid: boolean) {
          const account = await json(await api.get("/members/api/member/"), 200, "Reader identity");
          expect(account).toMatchObject({
            uuid: member.uuid,
            email,
            paid,
            status: paid ? "comped" : "free",
          });
        }
        await identify(true);
        return { api, id: member.id, grant, identify };
      }

      const author = await reader("Rae", 1);
      const peer = await reader("Kai", 2);
      expect(author.id).not.toBe(peer.id);
      const guest = (await openViewer()).request;
      const draft = await staff.post(admin + "posts/", {
        data: { posts: [{ title: "Night crossing", ...content(excerpt + suffix) }] },
      });
      const [{ id, updated_at }] = (await json(draft, 201, "Save draft")).posts;
      const published = await staff.put(admin + "posts/" + id + "/", {
        data: { posts: [{ updated_at, status: "published", visibility: "paid" }] },
      });
      const [post] = (await json(published, 200, "Publish paid article")).posts;
      expect(post).toMatchObject({ visibility: "paid", status: "published", custom_excerpt: null });
      const relation = {
        id,
        uuid: post.uuid,
        title: post.title,
        url: post.url,
        feature_image: null,
      };

      function write(api: APIRequestContext, text: string, parent_id?: string) {
        return api.post(membersComments, {
          data: { comments: [{ post_id: id, html: "<p>" + text + "</p>", parent_id }] },
        });
      }
      const [root] = (await json(await write(author.api, parentText), 201, "Start thread"))
        .comments;
      const [child] = (await json(await write(peer.api, replyText, root.id), 201, "Post reply"))
        .comments;
      expect(child.id).not.toBe(root.id);
      const reply = {
        id: child.id,
        parent_id: root.id,
        html: "<p>" + replyText + "</p>",
        status: "published",
        member: { id: peer.id },
      };
      const include = "?include=post,member,count.replies,count.direct_replies";
      const nested = include + ",replies,replies.member";

      async function check(stage: "published" | "hidden" | "revoked") {
        const hidden = stage !== "published";
        const revoked = stage === "revoked";
        await author.identify(!revoked);
        await peer.identify(true);
        expect((await guest.get("/members/api/member/")).status()).toBe(204);
        const me = await json(
          await staff.get(admin + "users/me/?include=roles"),
          200,
          "Verify moderator",
        );
        expect(me.users[0]).toMatchObject({ id: owner.id, roles: [{ name: "Owner" }] });
        for (const [viewer, api, access] of [
          ["author", author.api, !revoked],
          ["peer", peer.api, true],
          ["guest", guest, false],
          ["staff", staff, false],
        ] as const) {
          const moderator = viewer === "staff";
          const label = stage + " " + viewer;
          if (!moderator) {
            const article = await api.get("/" + post.slug + "/");
            expect(article.status(), label).toBe(200);
            const html = await article.text();
            for (const marker of [opening, suffix, 'data-post-id="' + id + '"'])
              expect(html.includes(marker), label + " article access").toBe(access);
            expect(html.includes(parentText), label + " no inline parent").toBe(false);
          }
          const prefix = moderator ? adminComments : membersComments;
          for (const [kind, path] of [
            ["parent", root.id + "/" + nested],
            ["thread", "post/" + id + "/" + nested],
            ["reply", child.id + "/" + include + ",parent"],
            ["replies", root.id + "/replies/" + include],
          ] as const) {
            const action = label + " " + kind;
            const response = await api.get(prefix + path);
            const { comments } = await json(response, 200, action);
            expect(comments.length, action).toBe(1);
            const [row] = comments;
            const raw = await response.text();
            expect(raw.includes(suffix), action + " private suffix").toBe(false);
            expect(raw.includes(opening), action + " article text").toBe(moderator);
            expect(raw.includes(parentText), action + " parent marker").toBe(
              (!hidden || moderator) && kind !== "replies",
            );
            if (!moderator) {
              expect(raw.includes("@example.test"), action + " member emails").toBe(false);
              expect(raw.includes(fixture.email), action + " staff email").toBe(false);
            }
            expect(raw.includes("Any update?"), action + " denied reply").toBe(false);
            const observed = { ...row.post };
            if (mode === "changed-projection" && revoked && viewer === "guest" && kind === "reply")
              observed.excerpt = "unexpected";
            expect
              .soft(observed, action + " post relation")
              .toEqual(moderator ? { ...relation, excerpt } : relation);
            const isRoot = kind === "parent" || kind === "thread";
            const count = isRoot ? 1 : 0;
            expect(row.count, action).toMatchObject({ replies: count, direct_replies: count });
            if (isRoot) {
              expect(row.replies.length, action).toBe(1);
              expect(row.replies[0], action).toMatchObject(reply);
            } else {
              expect(row, action).toMatchObject(reply);
            }
            if (kind === "replies") continue;
            const parent = isRoot ? row : row.parent;
            expect(parent, action).toMatchObject({
              id: root.id,
              status: hidden ? "hidden" : "published",
            });
            if (isRoot) expect(parent.member.id, action).toBe(author.id);
            const projected = { html: parent.html };
            if (
              mode === "changed-visibility" &&
              revoked &&
              viewer === "author" &&
              kind === "thread"
            )
              projected.html = "unexpected";
            expect
              .soft(
                projected.html === (hidden && !moderator ? null : "<p>" + parentText + "</p>"),
                action + " parent visibility",
              )
              .toBe(true);
          }
        }
      }

      await check("published");
      const moderated = await staff.put(adminComments + root.id + "/", {
        data: { comments: [{ status: "hidden" }] },
      });
      expect((await json(moderated, 200, "Hide parent")).comments[0]).toMatchObject({
        id: root.id,
        status: "hidden",
      });
      await check("hidden");
      await author.grant(false);
      const refused = await write(author.api, "Any update?", root.id);
      expect((await json(refused, 403, "Former subscriber cannot reply")).errors[0]).toMatchObject({
        type: "NoPermissionError",
        context: "You do not have permission to comment on this post.",
      });
      await check("revoked");
    },
    { port: 28292, secondReader: true, complimentaryTiers: true },
  );
});
