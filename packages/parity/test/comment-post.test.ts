import type { APIRequestContext, APIResponse } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import type { AdminPost, PostInput } from "../admin-client-helpers";
import { adminComments, json, membersComments, signInReader, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const original = "The footbridge opens this afternoon.";
const restricted = "The survey starts at the old lookout.";
const revised = "The survey moves to the southern landing.";
const excerpt = "A note for the publication team.";
type CommentRow = {
  id: string;
  html?: string | null;
  member?: unknown;
  pinned?: boolean;
  post?: {
    id: string;
    uuid?: string;
    title: string;
    feature_image: string | null;
    url?: string;
    excerpt?: string;
  };
};

async function rows(response: APIResponse, label: string) {
  return (await json(response, 200, label)).comments as CommentRow[];
}

test("Comment relations identify published posts while reserving excerpts for staff", async () => {
  await withMemberPublication(
    async ({ page, origin, password, openViewer, mailUrl }) => {
      await staffLogin(page, fixture.email, password);
      const staff = page.request;
      const created = await staff.post(admin + "posts/", {
        data: {
          posts: [{ title: "Footbridge survey", status: "published", ...content(original) }],
        },
      });
      let [post]: AdminPost[] = (await json(created, 201, "Publish the discussion article")).posts;
      const { id, uuid, slug } = post;
      expect(/^[a-f0-9-]{36}$/.test(uuid), "Admin UUID exists").toBe(true);
      const permalink = "/" + slug + "/";
      expect(post.url === origin + permalink, "Admin permalink").toBe(true);
      const member = await openViewer();
      const anonymous = await openViewer();
      await signInReader(member, page, mailUrl, "surveyor@example.test", "Survey Reader", 1);
      const added = await member.request.post(membersComments + "?include=post", {
        data: { comments: [{ post_id: id, html: "<p>Can I join the survey?</p>" }] },
      });
      const [root] = (await json(added, 201, "Member posts a comment")).comments;
      expect.soft(root.post?.uuid === uuid, "New member comment post UUID").toBe(true);
      expect(root.post?.excerpt, "New member comment omits post excerpt").toBeUndefined();
      const reply = await member.request.post(membersComments + "?include=post", {
        data: {
          comments: [{ post_id: id, parent_id: root.id, html: "<p>I'll bring the site plan.</p>" }],
        },
      });
      const [child] = (await json(reply, 201, "Member replies to the comment")).comments;
      expect(child.post?.uuid === uuid, "Reply carries the same post UUID").toBe(true);
      const pin = await staff.put(adminComments + root.id + "/?include=post", {
        data: { comments: [{ pinned: true }] },
      });
      const [pinned] = await rows(pin, "Pin the comment");
      expect("post" in pinned, "Moderation writes ignore include").toBe(false);
      const paths = [
        { suffix: "post/" + id + "/", kind: "thread", commentId: root.id },
        { suffix: root.id + "/", kind: "detail", commentId: root.id },
        { suffix: root.id + "/replies/", kind: "replies", commentId: child.id },
      ];

      async function edit(label: string, patch: PostInput & { custom_excerpt?: string | null }) {
        const saved = await staff.put(admin + "posts/" + id + "/", {
          data: { posts: [{ updated_at: post.updated_at, ...patch }] },
        });
        [post] = (await json(saved, 200, label)).posts;
        expect(post.uuid === uuid, label + " keeps the post UUID").toBe(true);
      }

      async function checkRelation(
        api: APIRequestContext,
        path: string,
        commentId: string,
        label: string,
        options: {
          expectedExcerpt?: string;
          omitUuid?: boolean;
          omitUrl?: boolean;
        } = {},
      ) {
        const { expectedExcerpt, omitUuid, omitUrl } = options;
        const response = await api.get(path);
        const comments = await rows(response, label);
        const comment = comments.find((row) => row.id === commentId);
        expect.soft(!!comment, label + " returns the requested comment").toBe(true);
        if (!comment) return;
        const relation = comment.post;
        expect.soft(relation, label + " relation").toBeDefined();
        if (!relation) return;
        const observed = { ...relation };
        if (omitUuid) delete observed.uuid;
        expect.soft(observed.uuid === uuid, label + " post UUID").toBe(true);
        expect(relation.id, label + " post ID").toBe(id);
        expect(relation.title, label + " post title").toBe(post.title);
        expect(relation.feature_image, label + " post image").toBeNull();
        if (omitUrl) expect.soft(relation, label + " omits post link").not.toHaveProperty("url");
        else expect.soft(relation.url === post.url, label + " post link").toBe(true);
        expect(relation.excerpt?.trim(), label + " post excerpt").toBe(expectedExcerpt);
        for (const field of ["html", "plaintext", "lexical", "mobiledoc", "custom_excerpt"]) {
          expect(relation, label + " omits post " + field).not.toHaveProperty(field);
        }
        if (!expectedExcerpt) {
          const raw = await response.text();
          expect(
            [original, restricted, revised, excerpt].some((text) => raw.includes(text)),
            label + " omits article text and excerpts",
          ).toBe(false);
        }
      }

      async function checkPublished(state: string, expectedExcerpt: string) {
        for (const [viewer, api] of [
          ["anonymous", anonymous.request],
          ["member", member.request],
          ["staff", staff],
        ] as const) {
          const prefix = viewer === "staff" ? adminComments : membersComments;
          for (const { suffix, kind, commentId } of paths) {
            const label = state + " " + viewer + " " + kind;
            await checkRelation(api, prefix + suffix + "?include=post", commentId, label, {
              expectedExcerpt: viewer === "staff" ? expectedExcerpt : undefined,
              omitUuid:
                changed && state === "public" && viewer === "anonymous" && kind === "thread",
            });
          }
          const detail = prefix + root.id + "/";
          for (const [path, kind] of [
            [detail, "default detail"],
            [detail + "?fields=id&include=post", "projected detail"],
            [prefix + paths[0].suffix + "?fields=id&include=post", "projected thread"],
          ]) {
            const label = state + " " + viewer + " " + kind;
            const [omitted] = await rows(await api.get(path), label);
            expect(omitted.id, label + " has the comment ID").toBe(root.id);
            expect.soft("post" in omitted, label + " omits post").toBe(false);
            if (kind.startsWith("projected"))
              expect(omitted, label + " omits comment HTML").not.toHaveProperty("html");
          }
          if (state === "public")
            await checkSelections(api, viewer, prefix, detail, expectedExcerpt);
        }
        await checkRelation(staff, adminComments, root.id, state + " moderation list", {
          expectedExcerpt,
        });
      }

      async function checkSelections(
        api: APIRequestContext,
        viewer: string,
        prefix: string,
        detail: string,
        expectedExcerpt: string,
      ) {
        // No comment column matches uuid. The list falls back to all
        // columns. A single lookup still loads the ID and status.
        const projection = "?fields=uuid&include=post";
        const [single] = await rows(await api.get(detail + projection), viewer + " detail");
        expect("post" in single, viewer + " detail omits the relation").toBe(false);
        const thread = prefix + paths[0].suffix;
        for (const path of viewer === "staff" ? [thread] : [thread, membersComments]) {
          const [listed] = await rows(await api.get(path + projection), viewer + " list");
          expect.soft(listed.post?.uuid === uuid, viewer + " list includes the UUID").toBe(true);
          expect(listed.post?.url).toBeUndefined();
          expect(listed.post?.excerpt?.trim()).toBe(
            viewer === "staff" ? expectedExcerpt : undefined,
          );
        }
        const [selected] = await rows(
          await api.get(thread + "?include=post,member&fields=id,post_id,html"),
          viewer + " list without status or member ID",
        );
        expect.soft(selected.member === null, "Unselected member").toBe(true);
        expect.soft(selected.html).toBe(viewer === "staff" ? root.html : null);
        for (const path of [thread, detail]) {
          const [narrow] = await rows(
            await api.get(path + "?include=post&fields=id&fields=post_id"),
            viewer + " repeated fields",
          );
          expect.soft(narrow.post?.uuid === uuid).toBe(true);
          expect.soft(narrow.pinned, viewer + " repeated fields omit pin time").toBe(false);
          const [pinState] = await rows(
            await api.get(path + "?include=post&fields=id,post_id,pinned"),
            viewer + " explicit pinned field",
          );
          expect.soft(pinState.pinned).toBe(path === thread);
          const [withLikes] = await rows(
            await api.get(path + "?include=post,count.likes&fields=id,pinned,html"),
            viewer + " post with likes",
          );
          expect.soft(withLikes.post?.uuid === uuid, "Counts load the post ID").toBe(true);
          expect.soft(withLikes.post?.url).toBeUndefined();
          expect.soft(withLikes.pinned).toBe(true);
          expect.soft("count" in withLikes).toBe(path === detail);
          expect
            .soft(withLikes.html)
            .toBe(path === thread && viewer !== "staff" ? null : root.html);
          const keys = ["id", "in_reply_to_id", "in_reply_to_snippet", "member", "pinned", "post"];
          if (path === detail) keys.push("status");
          else if (viewer !== "staff") keys.push("html");
          expect.soft(Object.keys(narrow).sort()).toEqual(keys.sort());
          if (path === thread && viewer !== "staff") expect.soft(narrow.html).toBeNull();
        }
        const [withPinTime] = await rows(
          await api.get(detail + "?include=post&fields=id,post_id,pinned,pinned_at"),
          viewer + " pin time available",
        );
        expect(withPinTime.pinned).toBe(true);
        for (const query of [
          "?include=POST",
          "?include=member&include=post",
          "?include[]=post",
          "?fields=&include=post",
        ]) {
          await checkRelation(api, detail + query, root.id, viewer + " detail " + query, {
            expectedExcerpt: viewer === "staff" ? expectedExcerpt : undefined,
          });
        }
        for (const selection of ["id,post_id", "id,post_id,url"]) {
          const query = "?fields=" + selection + "&include=post";
          await checkRelation(api, detail + query, root.id, viewer + " detail " + selection, {
            expectedExcerpt: viewer === "staff" ? expectedExcerpt : undefined,
            omitUrl: selection === "id,post_id",
          });
        }
      }

      await checkPublished("public", original);
      await edit("Restrict the article to members", {
        visibility: "members",
        ...content(restricted),
        custom_excerpt: excerpt,
      });
      expect(post.visibility).toBe("members");
      const publicArticle = await anonymous.request.get(permalink);
      expect(publicArticle.status()).toBe(200);
      expect((await publicArticle.text()).includes(restricted)).toBe(false);
      const memberArticle = await member.request.get(permalink);
      expect(memberArticle.status()).toBe(200);
      expect((await memberArticle.text()).includes(restricted)).toBe(true);
      await checkPublished("members-only", excerpt);

      async function checkWithdrawn(state: string, expectedExcerpt: string) {
        for (const [viewer, api] of [
          ["anonymous", anonymous.request],
          ["member", member.request],
        ] as const) {
          expect((await api.get(permalink)).status(), state + " " + viewer + " permalink").toBe(
            404,
          );
          for (const { suffix, kind, commentId } of paths) {
            const label = state + " " + viewer + " " + kind;
            const path = membersComments + suffix + "?include=post";
            // Ghost retains former discussion relations. The Worker keeps its
            // published-post check pending the G06c withdrawal decision.
            if (!worker) {
              await checkRelation(api, path, commentId, label);
            } else {
              const response = await api.get(path);
              expect(response.status(), label + " status").toBe(kind === "detail" ? 404 : 200);
              const raw = await response.text();
              expect(raw.includes(uuid), label + " withholds the draft UUID").toBe(false);
              expect(raw.includes(revised), label + " withholds the revised text").toBe(false);
              if (kind !== "detail") expect(JSON.parse(raw).comments).toEqual([]);
            }
          }
        }
        for (const { suffix, kind, commentId } of paths) {
          await checkRelation(
            staff,
            adminComments + suffix + "?include=post",
            commentId,
            state + " staff " + kind,
            {
              expectedExcerpt,
            },
          );
        }
        await checkRelation(staff, adminComments, root.id, state + " moderation list", {
          expectedExcerpt,
        });
      }
      await edit("Withdraw the article", { status: "draft" });
      expect(post.status).toBe("draft");
      expect(post.url === origin + "/p/" + uuid + "/", "Admin withdrawn preview link").toBe(true);
      await checkWithdrawn("withdrawn", excerpt);
      await edit("Save a later edit to the withdrawn article", {
        ...content(revised),
        custom_excerpt: null,
      });
      expect(post.status).toBe("draft");
      await checkWithdrawn("revised draft", revised);
    },
    { port: 2685 },
  );
});
