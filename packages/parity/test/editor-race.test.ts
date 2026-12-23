import { inviteEditor, staffLogin } from "../comment-fixture";
import { setTimeout as delay } from "node:timers/promises";
import type { APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { content } from "../../database/test/content";

const postsPath = admin + "posts/";
const formats = "?formats=lexical,html";

type PostEnvelope = { posts: [AdminPost] };
type CollisionEnvelope = { errors: [Record<string, unknown>] };

function preserved(post: AdminPost) {
  const { id, slug, lexical, html, visibility, status, published_at, authors } = post;
  return {
    id,
    slug,
    lexical,
    html,
    visibility,
    status,
    published_at,
    authors: authors.map(({ id }) => id),
  };
}

const second = (time: number) => Math.floor(time / 1000);

test("Owner and Editor race saves within one revision second and across seconds", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, mailUrl, origin, tick, owner }) => {
      const ownerRequest = page.request;
      const editor = await openViewer();
      const editorRequest = editor.request;
      await staffLogin(page, fixture.email, password);
      await inviteEditor(ownerRequest, editor, origin, mailUrl);
      const { users } = await checkedAdminJson<{ users: [{ id: string }] }>(
        "Read the Editor identity",
        200,
        () => editorRequest.get(admin + "users/me/?include=roles"),
      );
      expect(users[0]).toMatchObject({ roles: [{ name: "Editor" }] });
      expect(users[0].id).not.toBe(owner.id);
      const document = content("Leave the ferry announcement intact.");
      const ghostClock = worker ? undefined : tick;
      if (!worker) assert(ghostClock, "Expected the disposable Ghost clock");

      for (const when of ["same second", "later second"] as const) {
        // Set a fixed time for Ghost and advance it for the later race. The
        // local Worker uses real time and retries fixtures that crossed a tick.
        const now = (second(Date.now()) + 1) * 1000;
        await ghostClock?.(now, now, 0);

        let compared = false;
        for (let attempt = 0; attempt < 4 && !compared; attempt++) {
          if (worker && when === "same second") await delay(1000 - (Date.now() % 1000));
          const {
            posts: [created],
          } = await checkedAdminJson<PostEnvelope>(when + " draft creation", 201, () =>
            ownerRequest.post(postsPath + formats, {
              data: {
                posts: [
                  {
                    title: "Ferry timetable",
                    lexical: document.lexical,
                  },
                ],
              },
            }),
          );
          const route = postsPath + created.id + "/" + formats;
          async function read(staff: APIRequestContext, label: string) {
            const {
              posts: [post],
            } = await checkedAdminJson<PostEnvelope>(label, 200, () => staff.get(route));
            return post;
          }
          expect(created).toMatchObject({
            status: "draft",
            title: "Ferry timetable",
            ...document,
          });
          const inputs = await Promise.all([
            read(ownerRequest, "Owner reads the shared revision"),
            read(editorRequest, "Editor reads the shared revision"),
          ]);
          for (const copy of inputs) {
            expect(preserved(copy)).toEqual(preserved(created));
            expect(copy.title).toBe(created.title);
            expect(copy.updated_at).toBe(created.updated_at);
          }

          const baseRevision = Date.parse(created.updated_at);
          if (when === "later second") {
            if (ghostClock) await ghostClock(now + 2000, now + 2000, 0);
            else await delay(Math.max(0, (second(baseRevision) + 1) * 1000 - Date.now()));
          }
          const contenders = [
            { request: ownerRequest, title: "Owner's timetable" },
            { request: editorRequest, title: "Editor's timetable" },
          ];
          const results = await Promise.all(
            contenders.map(async ({ request, title }, index) => {
              const response = await adminClientCall(when + " concurrent save", () =>
                request.put(route, {
                  data: { posts: [{ updated_at: inputs[index].updated_at, title }] },
                }),
              );
              return {
                title,
                status: response.status(),
                body: (await response.json()) as PostEnvelope | CollisionEnvelope,
              };
            }),
          );
          if (worker && when === "same second" && second(Date.now()) !== second(baseRevision))
            continue;
          compared = true;

          const saved = await read(ownerRequest, "Fresh Owner read after competing saves");
          const editorRead = await read(editorRequest, "Fresh Editor read after competing saves");
          expect(preserved(saved)).toEqual(preserved(created));
          expect(preserved(editorRead)).toEqual(preserved(created));
          expect(editorRead.title).toBe(saved.title);
          expect(editorRead.updated_at).toBe(saved.updated_at);
          expect(contenders.map(({ title }) => title)).toContain(saved.title);

          const bothAccepted = !worker && when === "same second";
          const altered = import.meta.env.MODE === "changed" && when === "later second";
          const statuses = results
            .map(({ status }) => (altered && status === 409 ? 200 : status))
            .sort((a, b) => a - b);
          expect(statuses, when + " save statuses").toEqual(bothAccepted ? [200, 200] : [200, 409]);
          const winningRevision = Date.parse(saved.updated_at);
          if (when === "same second") {
            expect(second(winningRevision)).toBe(second(baseRevision));
          } else {
            expect(second(winningRevision)).toBeGreaterThan(second(baseRevision));
          }
          if (bothAccepted) {
            expect(saved.updated_at).toBe(created.updated_at);
          } else {
            expect(winningRevision).toBeGreaterThan(baseRevision);
          }
          for (const { title, status, body } of results) {
            if (status === 200) {
              assert("posts" in body, "A successful save returns the edited post");
              const [post] = body.posts;
              expect(preserved(post)).toEqual(preserved(created));
              expect(post.title).toBe(title);
              expect(post.updated_at).toBe(saved.updated_at);
              if (!bothAccepted) expect(title).toBe(saved.title);
            } else {
              expect(title).not.toBe(saved.title);
              expect(body).toMatchObject({
                errors: [
                  {
                    type: "UpdateCollisionError",
                    code: "UPDATE_COLLISION",
                    message: "Saving failed! Someone else is editing this post.",
                    details: {
                      changedFields: ["title"],
                      clientUpdatedAt: created.updated_at,
                      serverUpdatedAt: saved.updated_at,
                    },
                  },
                ],
              });
            }
          }
        }
        expect(compared, when + " completed within the requested timing window").toBe(true);
      }
    },
    { port: 2612, controlClock: !worker },
  );
});
