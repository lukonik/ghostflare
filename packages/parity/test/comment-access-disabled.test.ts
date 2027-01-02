import type { APIRequestContext, APIResponse } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminComments,
  json,
  membersComments,
  staffLogin,
  checkMode,
  setMode,
  settings,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
// Ghost's error middleware wraps mapped operations and uses the service reason
// as context. Strict mode keeps that contract visible on both publications.
const serviceMessageOnly = worker && mode !== "strict";
const opening = "Meet below the north signal tower. ";
const excerpt = opening.padEnd(499, "a") + "Z";
const suffix = "Boats return by midnight.";
const parentText = "Which signal should we watch?";
const replyText = "Look for the green light.";

test("Disabling and restoring comments preserves a paid thread after its author loses access", async () => {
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

      async function check(stage: "paid" | "revoked" | "disabled" | "after refusals" | "restored") {
        const disabled = stage === "disabled" || stage === "after refusals";
        const revoked = stage !== "paid";
        await checkMode(await staff.get(settings), disabled ? "off" : "all");
        await author.identify(!revoked);
        await peer.identify(true);
        expect((await guest.get("/members/api/member/")).status()).toBe(204);
        const me = await json(
          await staff.get(admin + "users/me/?include=roles"),
          200,
          "Verify moderator",
        );
        expect(me.users[0]).toMatchObject({ id: owner.id, roles: [{ name: "Owner" }] });
        const saved = await json(
          await staff.get(admin + "posts/" + id + "/"),
          200,
          stage + " article",
        );
        expect(saved.posts[0], stage).toMatchObject({
          id,
          status: "published",
          visibility: "paid",
        });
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
            for (const marker of [opening, suffix])
              expect(html.includes(marker), label + " article access").toBe(access);
            expect(html.includes('data-post-id="' + id + '"'), label + " discussion mount").toBe(
              access && !disabled,
            );
            for (const marker of [parentText, replyText, "Any update?"])
              expect(html.includes(marker), label + " no inline discussion").toBe(false);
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
            if (disabled) {
              await unavailable(
                response,
                action,
                kind === "replies" && moderator ? "thread" : kind,
              );
              continue;
            }
            const { comments } = await json(response, 200, action);
            expect(comments.length, action).toBe(1);
            const [row] = comments;
            const raw = await response.text();
            expect(raw.includes(suffix), action + " private suffix").toBe(false);
            expect(raw.includes(opening), action + " article text").toBe(moderator);
            expect(raw.includes(parentText), action + " parent marker").toBe(kind !== "replies");
            if (!moderator) {
              expect(raw.includes("@example.test"), action + " member emails").toBe(false);
              expect(raw.includes(fixture.email), action + " staff email").toBe(false);
            }
            expect(raw.includes("Any update?"), action + " denied reply").toBe(false);
            const observed = { ...row.post };
            if (mode === "changed-excerpt" && stage === "restored" && moderator && kind === "reply")
              observed.excerpt = excerpt.slice(0, 499);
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
              status: "published",
            });
            if (isRoot) expect(parent.member.id, action).toBe(author.id);
            const projected = { html: parent.html };
            if (
              mode === "changed-visibility" &&
              stage === "revoked" &&
              viewer === "author" &&
              kind === "thread"
            )
              projected.html = null;
            expect
              .soft(projected.html, action + " parent visibility")
              .toBe("<p>" + parentText + "</p>");
          }
        }
      }

      async function unavailable(
        response: APIResponse,
        action: string,
        kind: "parent" | "thread" | "reply" | "replies" | "write" = "write",
      ) {
        const reason = "Comments are not enabled for this site.";
        const operation = serviceMessageOnly
          ? null
          : {
              parent: "read comment",
              thread: "list comments",
              reply: "read comment",
              replies: null,
              write: "save comment",
            }[kind];
        const body = await json(response, 405, action);
        expect(body.errors, action).toHaveLength(1);
        expect.soft(body.errors[0], action).toMatchObject({
          type: "MethodNotAllowedError",
          message: operation ? "Method not allowed, cannot " + operation + "." : reason,
          context: operation ? reason : null,
        });
        expect(body, action).not.toHaveProperty("comments");
        const raw = await response.text();
        for (const marker of [
          opening,
          suffix,
          parentText,
          replyText,
          "Any update?",
          "@example.test",
          fixture.email,
        ])
          expect(raw.includes(marker), action + " private content").toBe(false);
      }

      async function denied() {
        const refused = await write(author.api, "Any update?", root.id);
        expect(
          (await json(refused, 403, "Former subscriber cannot reply")).errors[0],
        ).toMatchObject({
          type: "NoPermissionError",
          context: "You do not have permission to comment on this post.",
        });
      }

      await check("paid");
      await author.grant(false);
      await denied();
      await check("revoked");
      await setMode(page, "off");
      await check("disabled");
      await unavailable(
        await write(author.api, "Any update?", root.id),
        "Disabled former reader reply",
      );
      await unavailable(
        await write(peer.api, "Any update?", root.id),
        "Disabled paid reader reply",
      );
      await check("after refusals");
      await setMode(page, "all");
      await denied();
      await check("restored");
    },
    { port: 28674, secondReader: true, complimentaryTiers: true },
  );
});
