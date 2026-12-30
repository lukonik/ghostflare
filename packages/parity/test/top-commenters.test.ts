import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import {
  adminComments,
  json,
  membersComments,
  readerEmail,
  readerName,
  setupDiscussion,
  signInReader,
  staffLogin,
} from "../comment-fixture";
import { admin, followLink, requestLink, withMemberPublication } from "../member-helpers";

const endpoint = admin + "stats/comments/top-commenters/";
const mode = import.meta.env.MODE;
const roles = [
  "Owner",
  "Administrator",
  "Super Editor",
  "Editor",
  "Author",
  "Contributor",
  "Guest",
] as const;

async function invite(
  owner: Page,
  viewer: Page,
  mailUrl: string,
  origin: string,
  role: string,
  id: string,
) {
  const email = "ranking-" + role.toLowerCase().replace(" ", "-") + "@example.test";
  const result = await owner.request.post(admin + "invites/", {
    data: { invites: [{ email, role_id: id }] },
  });
  expect(result.status(), role + " invite").toBe(201);
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const href = messages.find((message) => message.to === email)?.invitationLink;
  assert(href && new URL(href).origin === origin, "Missing local invitation");
  const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
  const password = randomUUID();
  const accept = await viewer.request.post(admin + "authentication/invitation/", {
    data: { invitation: [{ token, name: "Ranking " + role, email, password }] },
  });
  expect(accept.status(), role + " acceptance").toBe(200);
  await staffLogin(viewer, email, password);
}

test("Top commenters count only reported comments visible to each staff role", async () => {
  await withMemberPublication(
    async ({ page, origin, password, mailUrl, openViewer, analyticsOrigin }) => {
      assert(
        analyticsOrigin && new URL(analyticsOrigin).hostname === "127.0.0.1",
        "Local reporting only",
      );
      const postId = await setupDiscussion(page, origin, password);
      const writer = await openViewer();
      const reader = await openViewer();
      const email = "dockside@example.test";
      const created = await page.request.post(admin + "members/", {
        data: { members: [{ email }] },
      });
      const [member] = (await json(created, 201, "Create unnamed commenter")).members;
      expect(member.name).toBeNull();
      await writer.goto("/", { waitUntil: "domcontentloaded" });
      await requestLink(writer, "signin", email);
      await followLink(writer, mailUrl, "signin", 1, email);
      const reporter = await signInReader(reader, page, mailUrl, readerEmail, readerName, 2);
      expect(reporter).not.toBe(member.id);

      async function add(viewer: Page, html: string) {
        const response = await viewer.request.post(membersComments, {
          data: { comments: [{ post_id: postId, html }] },
        });
        const [comment] = (await json(response, 201, "Add a visible comment")).comments;
        expect(comment).toMatchObject({
          html,
          status: "published",
          parent_id: null,
        });
        return comment;
      }
      const first = await add(writer, "<p>Where is the landing?</p>");
      const second = await add(reader, "<p>Near the pier.</p>");
      expect(first.member.id).toBe(member.id);
      expect(second.member.id).toBe(reporter);
      expect((await reader.request.post(membersComments + first.id + "/report/")).status()).toBe(
        204,
      );

      async function snapshot() {
        const browse = await json(await page.request.get(adminComments), 200, "Read both comments");
        expect(browse.meta.pagination.total).toBe(2);
        const ids: string[] = browse.comments.map(({ id }: { id: string }) => id);
        expect(ids.sort()).toEqual([first.id, second.id].sort());
        const reports = [];
        for (const [comment, count] of [
          [first, 1],
          [second, 0],
        ] as const) {
          const row = browse.comments.find((item: { id: string }) => item.id === comment.id);
          expect(row).toMatchObject({
            status: "published",
            html: comment.html,
            count: { reports: count },
            member: { id: comment.member.id },
          });
          const result = await json(
            await page.request.get(adminComments + row.id + "/reports/"),
            200,
            "Read reports",
          );
          expect(result.meta.pagination.total).toBe(count);
          expect(result.comment_reports).toHaveLength(count);
          if (count)
            expect(result.comment_reports[0]).toMatchObject({
              comment_id: first.id,
              member_id: reporter,
            });
          reports.push(result);
        }
        return { comments: browse.comments, reports };
      }

      const { roles: available } = await json(
        await page.request.get(admin + "roles/?permissions=assign"),
        200,
        "Assignable roles",
      );
      const actors = new Map<string, Page>();
      for (const role of roles) {
        const viewer = role === "Owner" ? page : await openViewer();
        if (role !== "Owner" && role !== "Guest") {
          const target = available.find((entry: { name: string }) => entry.name === role);
          assert(target, role);
          await invite(page, viewer, mailUrl, origin, role, target.id);
        }
        if (role !== "Guest") {
          const identity = await json(
            await viewer.request.get(admin + "users/me/?include=roles"),
            200,
            role,
          );
          expect(identity.users[0].roles).toEqual([expect.objectContaining({ name: role })]);
        }
        actors.set(role, viewer);
      }

      const before = await snapshot();
      const days = [first, second]
        .map((row) => new Date(row.created_at).toISOString().slice(0, 10))
        .sort();
      const windows = {
        included: { date_from: days[0], date_to: days[1] },
        empty: { date_from: "2020-01-01", date_to: "2020-01-02" },
      };
      const ranked = { member_id: member.id, name: null, avatar_image: null, comments: 1 };
      for (const [role, viewer] of actors) {
        for (const [period, range] of Object.entries(windows)) {
          const label = role + " " + period;
          async function read() {
            const response = await viewer.request.get(endpoint, {
              params: { ...range, timezone: "UTC", filter: "count.reports:>0" },
              maxRedirects: 0,
            });
            expect(response.headers()["content-type"], label).toContain("application/json");
            const body = await response.json();
            // Each refusal carries its own request identifier.
            if (body.errors) for (const error of body.errors) delete error.id;
            return { status: response.status(), body };
          }
          const observed = await read();
          expect(await read(), label + " repeat").toEqual(observed);
          const { status, body } = observed;
          const error = body?.errors?.[0]?.type ?? null;
          const access = { status, error };
          if (role === "Guest" && period === "empty" && mode === "changed-access")
            access.status = 200;
          expect
            .soft(access, label + " access")
            .toEqual(
              ["Guest", "Editor", "Author", "Contributor"].includes(role)
                ? { status: 403, error: "NoPermissionError" }
                : { status: 200, error: null },
            );
          if (status === 200) {
            const stats = structuredClone(body.stats);
            if (mode === "changed" && role === "Owner" && period === "included" && stats.length)
              stats[0].comments++;
            expect(stats, label).toEqual(period === "included" ? [ranked] : []);
            expect(body.meta).toEqual({ filters: true });
          } else {
            expect(body.stats).toBeUndefined();
            expect(body.errors).toHaveLength(1);
          }
        }
      }
      const params = { ...windows.included, timezone: "UTC", filter: "count.reports:>0" };
      for (const limit of ["1", "all", "1001"]) {
        const response = await page.request.get(endpoint, { params: { ...params, limit } });
        expect(await json(response, 200, "Ranking limit " + limit)).toEqual({
          stats: [ranked],
          meta: { filters: true },
        });
      }
      for (const [label, changes, status] of [
        ["unsupported field", { filter: "members.email:secret" }, 400],
        ["invalid date", { date_from: "2020-02-30" }, 422],
        ["reversed range", { date_from: "2020-01-03", date_to: "2020-01-02" }, 422],
        ["oversized range", { date_from: "2001-01-01", date_to: "2020-01-02" }, 422],
        ["future end", { date_to: "9999-12-31" }, 422],
        ["zero limit", { limit: "0" }, 422],
      ] as const) {
        const response = await page.request.get(endpoint, { params: { ...params, ...changes } });
        const body = await json(response, status, label);
        expect(body.stats, label).toBeUndefined();
        expect(body.errors, label).toHaveLength(1);
        expect(body.errors[0].type, label).toBe(
          status === 400 ? "BadRequestError" : "ValidationError",
        );
      }
      expect(await snapshot()).toEqual(before);
    },
    { port: 28489, analytics: true },
  );
});
