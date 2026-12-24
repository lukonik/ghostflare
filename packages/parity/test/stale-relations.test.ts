import { setTimeout as delay } from "node:timers/promises";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { admin, worker, withMemberPublication } from "../member-helpers";
import { inviteAuthor } from "../author-helpers";
import { adminClientCall, adminIntegration, type AdminPost } from "../admin-client-helpers";

type Draft = AdminPost & { feature_image_alt: string | null; tags: { id: string }[] };
const reference = ({ id }: { id: string }) => ({ id });

function fields({
  id,
  title,
  status,
  lexical,
  updated_at,
  feature_image_alt,
  tags,
  authors,
}: Draft) {
  return {
    id,
    title,
    status,
    lexical,
    updated_at,
    feature_image_alt,
    tags: tags.map(reference),
    authors: authors.map(reference),
  };
}

test("Stale tag and byline changes conflict, but unchanged assignments can be retried", async () => {
  await withMemberPublication(
    async ({ page, owner, openViewer, mailUrl, origin, password, collisions }) => {
      const staff = page.request;
      const { posts } = await adminIntegration(page, origin, password, "Publication desk");
      const authorPage = await openViewer();
      const author = await inviteAuthor(page, authorPage, mailUrl, origin);
      const data = (row: object) => ({ data: { posts: [row] } });
      const route = admin + "posts/";
      const lexical = content("Unchanged ferry timetable.").lexical;
      const created = await staff.post(
        route,
        data({
          title: "Night crossing",
          lexical,
          feature_image_alt: "Old alt",
          tags: [{ name: "Timetable" }, { name: "Harbor" }],
        }),
      );
      expect(created.status()).toBe(201);
      const draft: Draft = (await created.json()).posts[0];
      const path = route + draft.id + "/";
      const read = async () => {
        const res = await staff.get(path);
        expect(res.status()).toBe(200);
        return fields((await res.json()).posts[0]);
      };
      const { updated_at, id } = draft;
      const edit = (changes: object) => staff.put(path, data({ updated_at, ...changes }));
      // Cross a Ghost timestamp boundary before the winning edit and before retries.
      await delay(1100);
      const saved = await edit({ title: "New timetable", feature_image_alt: "New alt" });
      expect(saved.status()).toBe(200);
      const winner = fields((await saved.json()).posts[0]);
      expect(winner).toEqual({
        ...fields(draft),
        id,
        title: "New timetable",
        feature_image_alt: "New alt",
        lexical,
        authors: [{ id: owner.id }],
        updated_at: expect.any(String),
      });
      expect(winner.tags).toHaveLength(2);
      expect(Date.parse(winner.updated_at)).toBeGreaterThan(Date.parse(updated_at));
      await delay(1100);

      for (const [changes, changedFields] of [
        [{ tags: [{ name: "Refused tag" }] }, ["tags"]],
        [{ authors: [{ id: author.id }] }, ["authors"]],
        [{ tags: winner.tags, title: "Stale title" }, ["title"]],
      ] as const) {
        const res = await edit(changes);
        expect(res.status(), changedFields.join(",")).toBe(409);
        const { errors } = await res.json();
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({
          type: "UpdateCollisionError",
          code: "UPDATE_COLLISION",
          details: {
            changedFields,
            clientUpdatedAt: updated_at,
            serverUpdatedAt: winner.updated_at,
          },
        });
        expect(await read()).toEqual(winner);
      }
      expect((await staff.get(admin + "tags/slug/refused-tag/")).status()).toBe(404);

      for (const retry of [
        { updated_at, tags: winner.tags },
        { updated_at: winner.updated_at, lexical },
      ]) {
        const denied = await authorPage.request.put(path, data(retry));
        expect(denied.status(), "An unrelated Author cannot retry this draft").toBe(403);
        expect(denied.headers()["x-cache-invalidate"]).toBeUndefined();
        expect(await read()).toEqual(winner);
      }

      const preview = "/p/" + draft.uuid + "/";
      const previews = [
        preview,
        ...["anonymous", "free", "paid"].map((status) => preview + "?member_status=" + status),
      ].join(", ");
      for (const changes of [{ tags: winner.tags }, { authors: winner.authors }]) {
        const res = await edit(changes);
        const status = import.meta.env.MODE === "changed" ? 409 : res.status();
        expect(status, "Retry the saved " + Object.keys(changes)[0] + " without writing").toBe(200);
        expect(res.headers()["x-cache-invalidate"], "Refresh draft previews on retry").toBe(
          previews,
        );
        expect(fields((await res.json()).posts[0])).toEqual(winner);
        expect(await read()).toEqual(winner);
      }
      const retried = await adminClientCall("Integration retries the saved byline", () =>
        posts.edit({ id, updated_at, authors: winner.authors }),
      );
      expect(retried).toMatchObject(winner);
      expect(await read()).toEqual(winner);

      // G01b remains open for these differences. In particular, a reorder
      // changes the primary tag even when membership is unchanged.
      const reversed = [...winner.tags].reverse();
      const reordered = await edit({ tags: reversed });
      expect(reordered.status()).toBe(worker ? 409 : 200);
      const afterOrder = worker ? winner : { ...winner, tags: reversed };
      if (worker)
        expect((await reordered.json()).errors[0]).toMatchObject({
          code: "UPDATE_COLLISION",
          details: {
            changedFields: ["tags"],
            clientUpdatedAt: updated_at,
            serverUpdatedAt: winner.updated_at,
          },
        });
      else expect(fields((await reordered.json()).posts[0])).toEqual(afterOrder);
      expect(await read()).toEqual(afterOrder);
      const alt = await edit({ feature_image_alt: "Other alt" });
      expect(alt.status()).toBe(worker ? 409 : 200);
      const afterAlt = worker ? winner : { ...afterOrder, feature_image_alt: "Other alt" };
      if (worker)
        expect((await alt.json()).errors[0]).toMatchObject({
          code: "UPDATE_COLLISION",
          details: {
            changedFields: [],
            clientUpdatedAt: updated_at,
            serverUpdatedAt: winner.updated_at,
          },
        });
      else expect(fields((await alt.json()).posts[0])).toEqual(afterAlt);
      expect(await read()).toEqual(afterAlt);
      const nullRevision = await edit({ updated_at: null, title: "Null title" });
      expect(nullRevision.status()).toBe(worker ? 422 : 200);
      const afterNull = worker ? winner : { ...afterAlt, title: "Null title", updated_at: null };
      if (worker) expect((await nullRevision.json()).errors[0].type).toBe("ValidationError");
      else expect(fields((await nullRevision.json()).posts[0])).toEqual(afterNull);
      expect(await read()).toEqual(afterNull);
      if (!worker) {
        assert(collisions);
        await expect.poll(() => collisions().length, { timeout: 5000 }).toBe(3);
        const events = collisions();
        expect(events).toEqual(
          expect.arrayContaining(
            ["tags", "authors", "title"].map((field) =>
              expect.objectContaining({
                resource: "post",
                actor: "session",
                changedFields: [field],
                leaseFlag: true,
                behindS: (Date.parse(winner.updated_at) - Date.parse(updated_at)) / 1000,
                sinceLastSave: "under-15s",
                sinceLastSaveS: expect.any(Number),
                lastSaver: expect.stringMatching(/^(same-actor|unknown)$/),
              }),
            ),
          ),
        );
      }
    },
    { port: 2614, collisionMetrics: true },
  );
});
