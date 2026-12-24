import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { request, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { disposableGhost } from "../target";

type Resource = "posts" | "pages";
const title = "Boarding time";
const base = "boarding-time";

test.each(["posts", "pages"] as const)(
  "Admin %s keep drafts with identical titles past the 32nd slug",
  async (resource) => {
    const site = worker
      ? await (await import("../worker-target")).workerPublication()
      : disposableGhost(2727);
    const { origin } = site;
    const staff = await request.newContext({
      baseURL: origin,
      extraHTTPHeaders: { Origin: origin },
    });
    try {
      if ("start" in site) site.start();
      const password = randomUUID();
      const { email, name, site: blogTitle } = fixture;
      await checkedAdminJson("Owner setup", 201, () =>
        staff.post(admin + "authentication/setup/", {
          data: { setup: [{ blogTitle, name, email, password }] },
        }),
      );
      const session = await adminClientCall("Owner sign-in", () =>
        staff.post(admin + "session/", { data: { username: email, password } }),
      );
      expect(session.status()).toBe(201);

      async function one(
        kind: Resource,
        label: string,
        status: number,
        send: () => Promise<APIResponse>,
      ) {
        const result = await checkedAdminJson<Record<Resource, AdminPost[]>>(label, status, send);
        expect(result[kind], label).toHaveLength(1);
        return result[kind][0];
      }
      async function create(kind: Resource, number: number, slug: string) {
        const lexical = content("Boarding group " + number).lexical;
        const label = kind + " draft " + number;
        const draft = await one(kind, label, 201, () =>
          staff.post(admin + kind + "/", { data: { [kind]: [{ title, lexical }] } }),
        );
        expect(draft, label).toMatchObject({ title, slug, status: "draft", lexical });
        return draft;
      }
      async function read(kind: Resource, id: string) {
        return one(kind, "Reopen " + kind, 200, () => staff.get(admin + kind + "/" + id + "/"));
      }

      const drafts: AdminPost[] = [];
      for (let number = 1; number <= 34; number++) {
        drafts.push(await create(resource, number, number === 1 ? base : base + "-" + number));
      }
      const other = resource === "posts" ? "pages" : "posts";
      const shared = await create(other, 35, "boarding-time-35");
      expect(new Set([...drafts, shared].map(({ id }) => id)).size).toBe(35);
      for (const draft of drafts) {
        const { id, slug, lexical } = draft;
        const saved = await read(resource, id);
        const actual =
          import.meta.env.MODE === "changed" && slug === "boarding-time-33"
            ? { ...saved, slug: "boarding-time-32" }
            : saved;
        expect(actual, "Reopen " + slug).toMatchObject({
          id,
          title,
          slug,
          lexical,
          status: "draft",
        });
      }

      // Ghost records revisions in whole seconds. Give the later edit a distinct timestamp.
      await delay(1100);
      const second = drafts[1];
      const put = (draft: AdminPost, slug: string) =>
        staff.put(admin + resource + "/" + draft.id + "/", {
          data: { [resource]: [{ updated_at: draft.updated_at, slug }] },
        });
      const same = await one(resource, "Keep the saved slug", 200, () => put(second, second.slug));
      expect(same).toMatchObject({ id: second.id, slug: "boarding-time-2" });
      const conflict = await one(resource, "Request a taken slug", 200, () => put(same, base));
      expect(conflict).toMatchObject({ id: second.id, slug: "boarding-time-36" });
      await create(resource, 36, "boarding-time-2");

      // Free an early suffix, leaving the higher numbers in place.
      const ninth = drafts[8];
      const moved = await one(resource, "Free suffix nine", 200, () =>
        put(ninth, "later-boarding"),
      );
      expect(moved).toMatchObject({ id: ninth.id, slug: "later-boarding" });
      const path = admin + other + "/" + shared.id + "/";
      const edit = (slug: string) =>
        staff.put(path, {
          data: { [other]: [{ updated_at: shared.updated_at, slug }] },
        });
      const winner = await one(other, "Request the occupied base", 200, () => edit(base));
      expect(winner).toMatchObject({
        id: shared.id,
        slug: "boarding-time-9",
        lexical: shared.lexical,
      });
      expect(Date.parse(winner.updated_at)).toBeGreaterThan(Date.parse(shared.updated_at));
      const rejected = await checkedAdminJson<{ errors: { code: string }[] }>(
        "Reject a stale slug change",
        409,
        () => edit("refused-boarding"),
      );
      expect(rejected.errors[0].code).toBe("UPDATE_COLLISION");
      expect(await read(other, shared.id)).toMatchObject({
        id: shared.id,
        slug: "boarding-time-9",
        lexical: shared.lexical,
        updated_at: winner.updated_at,
      });
      expect(await read(resource, ninth.id)).toMatchObject({
        id: ninth.id,
        slug: "later-boarding",
      });
      await create(resource, 37, "boarding-time-35");

      // A title edit that normalizes to the same slug keeps the current URL.
      // An explicit change to the spelling of the slug runs the generator.
      const original = await one(resource, "Create the punctuation control", 201, () =>
        staff.post(admin + resource + "/", { data: { [resource]: [{ title: "Flight times" }] } }),
      );
      expect(original.slug).toBe("flight-times");
      const renamed = await one(resource, "Change title punctuation", 200, () =>
        staff.put(admin + resource + "/" + original.id + "/", {
          data: { [resource]: [{ updated_at: original.updated_at, title: "Flight times!" }] },
        }),
      );
      expect(renamed).toMatchObject({
        id: original.id,
        title: "Flight times!",
        slug: "flight-times",
      });
      const requested = await one(resource, "Change slug spelling", 200, () =>
        put(renamed, "Flight times!"),
      );
      expect(requested.slug).toBe("flight-times-2");
      expect((await read(resource, original.id)).slug).toBe("flight-times-2");

      // The literal title supplies the next free suffix. A title-only
      // edit can keep the draft's own URL even when the base is taken.
      const numbered = await one(resource, "Save a numbered title", 201, () =>
        staff.post(admin + resource + "/", {
          data: { [resource]: [{ title: "Boarding time 37" }] },
        }),
      );
      expect(numbered.slug).toBe("boarding-time-37");
      const shorter = await one(resource, "Remove the number from the title", 200, () =>
        staff.put(admin + resource + "/" + numbered.id + "/", {
          data: { [resource]: [{ updated_at: numbered.updated_at, title }] },
        }),
      );
      expect(shorter).toMatchObject({ id: numbered.id, title, slug: "boarding-time-37" });
      expect((await read(resource, numbered.id)).slug).toBe("boarding-time-37");
    } finally {
      try {
        await staff.dispose();
      } finally {
        await site.stop();
      }
    }
  },
);

test("An integration can change a duplicate slug and retain its suffix on publication", async () => {
  await withMemberPublication(
    async ({ page, origin, password }) => {
      const { posts } = await adminIntegration(page, origin, password, "Flight schedules");
      // The original base fits the Worker normalization limit. Appending a
      // suffix must not cause a later save to truncate the assigned slug.
      const long = "a".repeat(180);
      const first = await adminClientCall("Reserve the original slug", () =>
        posts.add({ title: "First flight", slug: long }),
      );
      const second = await adminClientCall("Request the same slug", () =>
        posts.add({ title: "Second flight", slug: long }),
      );
      expect(first.slug).toBe(long);
      expect(second.slug).toBe(long + "-2");
      const { id } = second;
      const next = await adminClientCall("Request the original again", () =>
        posts.edit({ id, updated_at: second.updated_at, slug: long }),
      );
      expect(next.slug).toBe(long + "-3");
      const published = await adminClientCall("Publish with the assigned slug", () =>
        posts.edit({ id, updated_at: next.updated_at, status: "published", slug: next.slug }),
      );
      expect(published.slug).toBe(long + "-3");
      const saved = await adminClientCall("Reopen the publication", () => posts.read({ id }));
      const actual = import.meta.env.MODE === "changed" ? second.slug : saved.slug;
      expect(actual, "Published integration slug").toBe(long + "-3");
      expect(saved).toMatchObject({ id, status: "published", url: origin + "/" + actual + "/" });
    },
    { port: 31057 },
  );
});
