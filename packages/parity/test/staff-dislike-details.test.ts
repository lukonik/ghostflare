import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  json,
  membersComments,
  opener,
  readerEmail,
  readerName,
  setMode,
  setupDiscussion,
  signInReader,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const timestamp = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
const uuid = expect.stringMatching(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);

test("Only staff can list the two readers who disliked a public comment", async () => {
  await withMemberPublication(
    async ({ page: staff, password, origin, openViewer, mailUrl }) => {
      const postId = await setupDiscussion(staff, origin, password);
      await setMode(staff, "all");
      const author = await openViewer();
      await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      const created = await author.request.post(membersComments, {
        data: { comments: [{ post_id: postId, html: `<p>${opener}</p>` }] },
      });
      const [comment] = (await json(created, 201, "Publish one question")).comments;
      expect(comment).toMatchObject({ id: expect.any(String), status: "published" });
      const path = adminComments + comment.id + "/";

      async function vote(email: string, name: string, index: number, action: "like" | "dislike") {
        const page = await openViewer();
        const id = await signInReader(page, staff, mailUrl, email, name, index);
        const cast = await page.request.post(membersComments + comment.id + "/" + action + "/");
        expect(cast.status(), "Record a reader " + action).toBe(204);
        return { page, id, name, email, action };
      }
      const first = await vote(readerEmail, readerName, 2, "dislike");
      const positive = await vote("north@example.test", "North Reader", 3, "like");
      const second = await vote("south@example.test", "South Reader", 4, "dislike");
      expect(new Set([first.id, second.id, positive.id]).size).toBe(3);

      async function totals() {
        const body = await json(await staff.request.get(path), 200, "Read staff voting totals");
        expect(body.comments).toMatchObject([{ id: comment.id, count: { likes: 1, dislikes: 2 } }]);
      }
      await totals();
      const list = path + "dislikes/";
      const guest = await openViewer();
      const owner = await staff.request.get(list);
      const member = await first.page.request.get(list);
      const anonymous = await guest.request.get(list);
      for (const voter of [first, positive, second]) {
        const discussion = await json(
          await voter.page.request.get(membersComments + "post/" + postId + "/"),
          200,
          "Read the saved vote in its member session",
        );
        const [saved] = discussion.comments;
        const selection =
          mode === "changed" && voter === second ? { ...saved, disliked: false } : saved;
        expect
          .soft(selection.disliked, "Negative vote classification")
          .toBe(voter.action === "dislike");
        expect(saved).toMatchObject({ id: comment.id, liked: voter.action === "like" });
      }
      await totals();
      for (const [viewer, response] of [
        ["Member", member],
        ["Guest", anonymous],
      ] as const) {
        const denied = { status: response.status(), body: await response.text() };
        const refusal =
          mode === "changed-guest" && viewer === "Guest" ? { ...denied, status: 200 } : denied;
        expect.soft(refusal.status, viewer + " refusal").toBe(403);
        expect.soft(response.headers()["content-type"], viewer).toContain("application/json");
        expect.soft(response.headers()["cache-control"], viewer).toContain("private");
        expect.soft(response.headers()["cache-control"], viewer).toContain("no-store");
        const privateFields = [
          comment.id,
          first.id,
          second.id,
          positive.id,
          first.email,
          second.email,
          positive.email,
          "comment_dislikes",
          "member_id",
        ];
        expect
          .soft(
            privateFields.some((value) => refusal.body.includes(value)),
            viewer + " privacy",
          )
          .toBe(false);
        if (response.status() === 403) {
          expect.soft(await response.json(), viewer).toEqual({
            errors: [
              {
                type: "NoPermissionError",
                message: "Authorization failed",
                context:
                  "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
                id: uuid,
                code: null,
                property: null,
                details: null,
                help: null,
                ghostErrorCode: null,
              },
            ],
          });
        }
      }
      const status = owner.status();
      const headers = owner.headers();
      const cache = headers["cache-control"];
      const type = headers["content-type"];
      // The Worker currently has no plural route. Strict mode still requires the staff list.
      if (worker && mode !== "strict") {
        const missing = { status, bytes: (await owner.body()).length, cache, type };
        const observed = mode === "changed-list" ? { ...missing, bytes: 1 } : missing;
        expect(observed, "Empty Worker response for the Owner list").toStrictEqual({
          status: 404,
          bytes: 0,
          cache: undefined,
          type: undefined,
        });
        return;
      }
      expect.soft(status, "Owner list route").toBe(200);
      expect.soft(cache, "Owner private cache").toEqual(expect.stringContaining("private"));
      expect.soft(cache, "Owner response storage").toEqual(expect.stringContaining("no-store"));
      expect.soft(type, "Owner list format").toEqual(expect.stringContaining("application/json"));
      if (status !== 200) return;
      const body = await owner.json();
      expect.soft(body.meta).toEqual({
        pagination: { page: 1, limit: 15, pages: 1, total: 2, next: null, prev: null },
      });
      const rows: { member_id: string }[] = body.comment_dislikes ?? [];
      const observed = mode === "changed-list" ? rows.slice(1) : rows;
      expect.soft(observed.length, "Both negative votes listed").toBe(2);
      for (const voter of [first, second]) {
        const row = observed.find((item) => item.member_id === voter.id);
        expect.soft(!!row, "Negative voter listed").toBe(true);
        if (!row) continue;
        expect.soft(row, "Negative voter identity").toMatchObject({
          id: expect.stringMatching(/^[a-f0-9]{24}$/),
          comment_id: comment.id,
          member_id: voter.id,
          created_at: timestamp,
          updated_at: timestamp,
          member: {
            id: voter.id,
            name: voter.name,
            email: voter.email,
            status: "free",
            uuid,
            transient_id: expect.any(String),
            created_at: timestamp,
            updated_at: timestamp,
          },
        });
      }
      const staffDetail = await owner.text();
      expect(
        staffDetail.includes(positive.id) || staffDetail.includes(positive.email),
        "Positive voter excluded",
      ).toBe(false);
    },
    { port: 28168 },
  );
});
