import { randomUUID } from "node:crypto";
import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import {
  adminComments,
  authorName,
  checkMode,
  json,
  membersComments,
  opener,
  readerEmail,
  readerName,
  reply,
  revision,
  setMode,
  settings,
  setupDiscussion,
  signInReader,
  staffLogin,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const html = (body: string) => `<p>${body}</p>`;

async function refused(response: APIResponse, status: number, type: string, description: string) {
  const body = await json(response, status, description);
  expect(body.errors[0], description).toMatchObject({ type });
}

async function inviteEditor(staff: Page, editor: Page, origin: string, mailUrl: string) {
  const roles = (await json(await staff.request.get(admin + "roles/"), 200, "Staff roles")).roles;
  const role = roles.find((item: { name: string }) => item.name === "Editor");
  assert(role, "Expected Editor role");
  const email = "copy-editor@example.test";
  const invitation = await staff.request.post(admin + "invites/", {
    data: { invites: [{ email, role_id: role.id }] },
  });
  expect(invitation.status()).toBe(201);
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const link = messages.find((message) => message.to === email)?.invitationLink;
  assert(link && new URL(link).origin === origin, "Expected a local staff invite");
  const token = decodeURIComponent(new URL(link).pathname.split("/")[3]);
  const password = randomUUID();
  expect(
    (
      await editor.request.post(admin + "authentication/invitation/", {
        data: { invitation: [{ token, email, name: "Copy Editor", password }] },
      })
    ).status(),
  ).toBe(200);
  await staffLogin(editor, email, password);
  const identity = await editor.request.get(admin + "users/me/?include=roles");
  const [user] = (await json(identity, 200, "Confirm editor identity")).users;
  expect(user.roles).toEqual([expect.objectContaining({ name: "Editor" })]);
}

test("Comments enforce participation, identity and moderation rules on fresh reads", async () => {
  await withMemberPublication(
    async ({ page: staff, password, origin, openViewer, mailUrl }) => {
      const postId = await setupDiscussion(staff, origin, password);
      const author = await openViewer();
      const reader = await openViewer();
      const anonymous = await openViewer();
      const editor = await openViewer();
      const authorId = await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      const readerId = await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
      expect(readerId).not.toBe(authorId);
      await inviteEditor(staff, editor, origin, mailUrl);
      await refused(
        await editor.request.post(admin + "members/" + authorId + "/commenting/disable/", {
          data: { reason: "Only moderators may disable comments" },
        }),
        403,
        "NoPermissionError",
        "Editor cannot disable member commenting",
      );

      const browse = membersComments + `post/${postId}/?limit=20&page=1`;
      const create = (actor: Page, text: string, parentId?: string) =>
        actor.request.post(membersComments, {
          data: { comments: [{ post_id: postId, html: html(text), parent_id: parentId }] },
        });
      await checkMode(await staff.request.get(settings), "all");
      await setMode(staff, "off");
      await refused(await create(author, opener), 405, "MethodNotAllowedError", "Comments off");
      await refused(
        await anonymous.request.get(browse),
        405,
        "MethodNotAllowedError",
        "Read with comments off",
      );
      await setMode(staff, "paid");
      await refused(
        await create(author, opener),
        403,
        "NoPermissionError",
        "Free reader on paid-only publication",
      );

      const tiers = (
        await json(await staff.request.get(admin + "tiers/"), 200, "List fixture tiers")
      ).tiers;
      const paidTier = tiers.find((tier: { type: string }) => tier.type === "paid");
      assert(paidTier, "A local complimentary tier is available");
      const comp = await staff.request.put(admin + `members/${readerId}/`, {
        data: { members: [{ tiers: [{ id: paidTier.id }] }] },
      });
      expect((await json(comp, 200, "Grant complimentary access")).members[0].status).toBe(
        "comped",
      );
      const paidComment = await create(reader, "I can see the weekend timetable.");
      const [leaf] = (await json(paidComment, 201, "Complimentary member can comment")).comments;

      await setMode(staff, "all");
      await refused(await create(anonymous, opener), 401, "UnauthorizedError", "Anonymous comment");
      await refused(
        await create(staff, opener),
        401,
        "UnauthorizedError",
        "Staff cookie alone cannot comment as same-email member",
      );
      const [root] = (await json(await create(author, opener), 201, "Member creates a comment"))
        .comments;
      const [child] = (
        await json(await create(reader, reply, root.id), 201, "Other member replies")
      ).comments;
      const path = `${membersComments}${root.id}/`;
      const replies = path + "replies/";
      const edit = (actor: Page, data: Record<string, unknown>) =>
        actor.request.put(path, { data: { comments: [data] } });
      const moderate = (actor: Page, id: string, status: "hidden" | "published") =>
        actor.request.put(adminComments + id + "/", { data: { comments: [{ status }] } });
      expect(root).toMatchObject({
        parent_id: null,
        html: html(opener),
        status: "published",
        member: { id: authorId, name: authorName },
      });
      expect(child).toMatchObject({
        parent_id: root.id,
        html: html(reply),
        status: "published",
        member: { id: readerId, name: readerName },
      });
      await refused(
        await edit(reader, { html: html("Forged edit") }),
        403,
        "NoPermissionError",
        "Member cannot edit another member's comment",
      );
      await refused(
        await edit(reader, { status: "deleted" }),
        403,
        "NoPermissionError",
        "Member cannot delete another member's comment",
      );
      await refused(
        await moderate(author, root.id, "hidden"),
        403,
        "NoPermissionError",
        "Same-email member cannot moderate via Admin",
      );
      await refused(
        await moderate(anonymous, root.id, "hidden"),
        403,
        "NoPermissionError",
        "Anonymous user cannot moderate",
      );
      await refused(
        await editor.request.get(adminComments),
        403,
        "NoPermissionError",
        "Editor cannot browse the moderation queue",
      );
      await refused(
        await moderate(editor, root.id, "hidden"),
        403,
        "NoPermissionError",
        "Editor cannot hide a comment",
      );
      const [edited] = (
        await json(
          await edit(author, { html: html(revision), status: "hidden" }),
          200,
          "Owner edits own text without gaining moderation",
        )
      ).comments;
      expect(edited).toMatchObject({ id: root.id, html: html(revision), status: "published" });
      expect(edited.edited_at).toEqual(expect.any(String));

      const vote = path + "like/";
      expect((await reader.request.post(vote)).status(), "Reader likes a comment").toBe(204);
      async function readThread(actor: Page, hidden: boolean, likes: number, liked: boolean) {
        const response = await actor.request.get(browse);
        expect(response.status(), "Browse discussion").toBe(200);
        expect(
          response.headers()["cache-control"],
          "Discussion stays out of shared caches",
        ).toContain("no-store");
        const raw = await response.text();
        expect(raw).not.toContain(fixture.email);
        expect(raw).not.toContain(readerEmail);
        expect(raw).not.toContain("Forged edit");
        const body = JSON.parse(raw);
        const current = body.comments.find((item: { id: string }) => item.id === root.id);
        expect(current).toMatchObject({ id: root.id, status: hidden ? "hidden" : "published" });
        const bodyHtml = hidden && changed ? html(revision) : current.html;
        expect(
          bodyHtml,
          hidden
            ? "Public response redacts the hidden parent"
            : "Public response returns newest edit",
        ).toBe(hidden ? null : html(revision));
        expect(raw.includes(revision)).toBe(!hidden);
        expect(current.replies).toEqual([
          expect.objectContaining({ id: child.id, parent_id: root.id, html: html(reply) }),
        ]);
        if (!hidden) expect(current).toMatchObject({ count: { likes }, liked });
        const [direct] = (await json(await actor.request.get(path), 200, "Direct comment read"))
          .comments;
        expect(direct).toMatchObject({ id: root.id, html: hidden ? null : html(revision) });
        const fromReplies = (
          await json(await actor.request.get(replies), 200, "Read replies separately")
        ).comments;
        expect(fromReplies).toEqual([expect.objectContaining({ id: child.id, html: html(reply) })]);
      }
      await readThread(reader, false, 1, true);
      await readThread(anonymous, false, 1, false);
      await readThread(author, false, 1, false);
      await readThread(reader, false, 1, true);
      expect((await reader.request.delete(vote)).status(), "Reader removes the vote").toBe(204);
      await readThread(reader, false, 0, false);
      expect(
        (await reader.request.post(path + "report/")).status(),
        "Member reports the comment",
      ).toBe(204);
      const reported = await staff.request.get(adminComments, {
        params: { filter: "count.reports:>0" },
      });
      expect((await json(reported, 200, "Staff reads the reported queue")).comments).toEqual([
        expect.objectContaining({ id: root.id, count: expect.objectContaining({ reports: 1 }) }),
      ]);
      const hiddenRoot = await moderate(staff, root.id, "hidden");
      expect((await json(hiddenRoot, 200, "Staff hides the parent")).comments[0]).toMatchObject({
        id: root.id,
        html: html(revision),
        status: "hidden",
      });
      expect(
        (await moderate(staff, leaf.id, "hidden")).status(),
        "Staff hides a leaf comment",
      ).toBe(200);

      const adminHidden = await staff.request.get(adminComments, {
        params: { filter: "status:hidden" },
      });
      const { comments: queue } = await json(
        adminHidden,
        200,
        "Staff sees the hidden moderation queue",
      );
      expect(queue).toHaveLength(2);
      expect(queue).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: root.id,
            status: "hidden",
            html: html(revision),
            member: expect.objectContaining({ email: fixture.email }),
            post: expect.objectContaining({ id: postId }),
          }),
          expect.objectContaining({ id: leaf.id, status: "hidden" }),
        ]),
      );
      for (const actor of [anonymous, author, reader, anonymous]) {
        await readThread(actor, true, 0, false);
        const current = (
          await json(
            await actor.request.get(browse),
            200,
            "Hidden leaf is absent from the post thread",
          )
        ).comments;
        expect(current.map(({ id }: { id: string }) => id)).toEqual([root.id]);
      }

      expect((await moderate(staff, root.id, "published")).status(), "Staff restores comment").toBe(
        200,
      );
      await readThread(anonymous, false, 0, false);
      await readThread(author, false, 0, false);
      await setMode(staff, "off");
      await refused(
        await create(author, "This write must fail", root.id),
        405,
        "MethodNotAllowedError",
        "Reply denied after turning commenting off",
      );
      await setMode(staff, "all");
      await readThread(anonymous, false, 0, false);

      // The member stays signed in through suspension and re-enablement.
      const permission = admin + "members/" + authorId + "/commenting/";
      const reason = "Please review the discussion guidelines";
      const disable = (data: object) => staff.request.post(permission + "disable/", { data });
      await refused(await disable({}), 422, "ValidationError", "A reason is required");
      await refused(
        await disable({ reason, expires_at: "invalid" }),
        422,
        "ValidationError",
        "Reject invalid expiry",
      );
      const restricted = await disable({ reason, hide_comments: false });
      expect((await json(restricted, 200, "Disable posting")).members[0]).toMatchObject({
        can_comment: false,
        commenting: { disabled: true, disabled_reason: reason, disabled_until: null },
      });
      await readThread(anonymous, false, 0, false);
      const report = membersComments + child.id + "/report/";
      for (const denied of [
        await create(author, "Suspended"),
        await create(author, "Suspended reply", root.id),
        await edit(author, { html: html("Suspended edit") }),
        await edit(author, { status: "deleted" }),
        await author.request.post(vote),
      ]) {
        expect(
          (await json(denied, 403, "A suspended member cannot write")).errors[0],
        ).toMatchObject({
          type: "NoPermissionError",
          context: reason,
        });
      }
      expect(
        (await author.request.post(report)).status(),
        "A suspended member can report another comment",
      ).toBe(204);
      const hidden = await disable({ reason, hide_comments: true });
      expect(hidden.status()).toBe(200);
      await readThread(anonymous, true, 0, false);
      const relation = await anonymous.request.get(membersComments + child.id + "/?include=parent");
      const [withParent] = (await json(relation, 200, "Public parent relation is redacted"))
        .comments;
      expect(withParent.parent).toMatchObject({ id: root.id, status: "hidden", html: null });
      expect(withParent).not.toHaveProperty("count");
      expect(withParent).not.toHaveProperty("replies");
      expect(withParent.member).toBeNull();
      for (const privateText of [reason, revision, fixture.email])
        expect(await relation.text()).not.toContain(privateText);
      const enabled = await staff.request.post(permission + "enable/", { data: {} });
      expect((await json(enabled, 200, "Allow member comments again")).members[0].can_comment).toBe(
        true,
      );
      await readThread(anonymous, true, 0, false);
      expect((await create(author, "I can comment again.")).status()).toBe(201);
      if (worker) {
        const stale = await author.request.post(membersComments, {
          headers: { "X-Ghostflare-Member": randomUUID() },
          data: { comments: [{ post_id: postId, html: html("Wrong account") }] },
        });
        await refused(stale, 409, "ConflictError", "Reject the composer after the account changes");
      }

      // Importing as staff is separate from posting with a reader cookie.
      const imported = {
        member_id: readerId,
        post_id: postId,
        created_at: "2024-01-01T00:00:00.000Z",
        html: '<p></p><p>Bring <strong>water</strong> and <a href="/maps/" target="_self">maps</a>.</p>',
      };
      const add = await staff.request.post(adminComments, { data: { comments: [imported] } });
      const [record] = (await json(add, 201, "Import a comment for a member")).comments;
      expect(record).toMatchObject({
        created_at: imported.created_at,
        member: expect.objectContaining({ id: readerId }),
        html: '<p>Bring water and <a href="/maps/" target="_blank" rel="ugc noopener noreferrer nofollow">maps</a>.</p>',
      });
      const pin = (id: string) =>
        staff.request.put(adminComments + id + "/", { data: { comments: [{ pinned: true }] } });
      expect((await pin(child.id)).status()).toBe(400);
      expect((await pin(record.id)).status()).toBe(200);
      const first = await anonymous.request.get(
        membersComments + "post/" + postId + "/?page=1&limit=1",
      );
      const pinned = await json(first, 200, "A pin outranks a newer comment");
      expect(pinned.comments).toEqual([expect.objectContaining({ id: record.id, pinned: true })]);
      expect(pinned.meta.pagination.next).toBe(2);
      const nested = await author.request.post(membersComments, {
        data: {
          comments: [
            {
              post_id: postId,
              parent_id: root.id,
              in_reply_to_id: child.id,
              html: html("Thanks for the update."),
            },
          ],
        },
      });
      const [grandchild] = (await json(nested, 201, "Address a reply within its thread")).comments;
      expect(grandchild.in_reply_to_snippet).toBe(reply);
      expect((await moderate(staff, child.id, "hidden")).status()).toBe(200);
      const fields = await anonymous.request.get(
        membersComments + grandchild.id + "/?fields=id,html,in_reply_to_snippet",
      );
      const [redacted] = (
        await json(fields, 200, "Redact a hidden reply even when status is omitted")
      ).comments;
      expect(redacted.in_reply_to_snippet).toBe("[removed]");
      expect(await fields.text()).not.toContain(reply);
    },
    { port: 2422, complimentaryTiers: true },
  );
});
