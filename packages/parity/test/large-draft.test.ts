import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { request, type APIRequestContext } from "playwright";
import type { workerPublication } from "../worker-target";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

// The failure must come after the body update and the new tag assignment.
// A pre-save validation error would not exercise the transaction.
const failEdit = `CREATE TRIGGER fail_large_edit AFTER UPDATE ON posts
  WHEN NEW.title = 'Revised timetable' AND NEW.lexical <> OLD.lexical
    AND EXISTS (SELECT 1 FROM posts_tags pt JOIN tags t ON pt.tag_id = t.id
      WHERE pt.post_id = NEW.id AND t.slug = 'replacement-' || NEW.slug)
  BEGIN SELECT RAISE(ABORT, 'Fixture edit failed'); END`;

type Tagged = AdminPost & { tags: { slug: string }[] };
const formats = "lexical,html";
function verify(
  post: AdminPost,
  expected: ReturnType<typeof content>,
  title: string,
  status: string,
) {
  expect(post.title).toBe(title);
  expect(post.status).toBe(status);
  expect(post.lexical === expected.lexical, "Exact Lexical document").toBe(true);
  expect(post.html === expected.html, "Exact rendered HTML").toBe(true);
}

test("A failed large draft edit rolls back the document, revision and tag before retry", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2597);
  const { origin } = target;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  async function fixtureSql(statement: string) {
    if ("db" in target) await target.db.prepare(statement).run();
    else target.fixtureSql(statement);
  }
  try {
    if ("start" in target) target.start();
    const password = randomUUID();
    const { name, email, site, title } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle: site, name, email, password }] },
      }),
    );
    const { posts } = await adminIntegration({ request: staff }, origin, password, "Timetables");
    const route = admin + "posts/";
    // At the middle size the bodies alone fit, but leave just 98 bytes
    // for identity, timestamps, byline and other required fields.
    for (const [size, bytes] of [
      [1140, 1_995_090],
      [1144, 1_999_802],
      [1160, 2_030_090],
    ]) {
      const slug = "timetable-" + size;
      const replacement = "replacement-" + slug;
      const tag = admin + "tags/slug/" + replacement + "/";
      const text = "Šibenik ⛴ ".repeat(60);
      const paragraph = size === 1144 ? text.trimEnd() : text;
      const original = content(paragraph, size);
      const next = content(paragraph.toUpperCase(), size);
      expect(Buffer.byteLength(original.lexical) + Buffer.byteLength(original.html)).toBe(bytes);
      const {
        posts: [draft],
      } = await checkedAdminJson<{ posts: Tagged[] }>(`Create ${bytes}-byte draft`, 201, () =>
        staff.post(route + "?formats=" + formats, {
          data: {
            posts: [
              {
                title,
                slug,
                lexical: original.lexical,
                tags: [{ name: "Departures" }],
              },
            ],
          },
        }),
      );
      verify(draft, original, title, "draft");
      expect(draft.tags.map((t) => t.slug)).toEqual(["departures"]);
      expect((await staff.get(tag)).status()).toBe(404);
      const { id } = draft;
      const path = route + id + "/?formats=" + formats;
      const revision = draft.updated_at;
      const revised = "Revised timetable";
      const write = () =>
        staff.put(path, {
          data: {
            posts: [
              {
                updated_at: revision,
                title: revised,
                lexical: next.lexical,
                tags: [{ name: replacement }],
              },
            ],
          },
        });
      // Ghost stores whole-second revisions. Make an accidental advance observable.
      await delay(1100);
      await fixtureSql(failEdit);
      const failure = await write();
      expect(failure.status(), "Failure during the edit").toBe(500);
      await fixtureSql("DROP TRIGGER fail_large_edit");
      const {
        posts: [after],
      } = await checkedAdminJson<{ posts: Tagged[] }>("Read after rollback", 200, () =>
        staff.get(path),
      );
      verify(after, original, title, "draft");
      expect(after.id).toBe(id);
      const observed =
        import.meta.env.MODE === "changed" && size === 1160 ? "altered" : after.updated_at;
      expect(observed, "Rolled-back revision").toBe(revision);
      expect(after.tags.map((t) => t.slug)).toEqual(["departures"]);
      expect((await staff.get(tag)).status()).toBe(404);

      const {
        posts: [saved],
      } = await checkedAdminJson<{ posts: Tagged[] }>("Retry original request", 200, write);
      verify(saved, next, revised, "draft");
      expect(saved.id).toBe(id);
      expect(Date.parse(saved.updated_at)).toBeGreaterThan(Date.parse(revision));
      expect(saved.tags.map((t) => t.slug)).toEqual([replacement]);
      expect((await staff.get(tag)).status()).toBe(200);
      const reopened = await adminClientCall("Integration reads the retried draft", () =>
        posts.read({ id }, { formats }),
      );
      verify(reopened, next, revised, "draft");
      expect(reopened.id).toBe(id);
      expect(reopened.updated_at).toBe(saved.updated_at);
      const live = await adminClientCall("Integration publishes without replacing the body", () =>
        posts.edit({ id, updated_at: saved.updated_at, status: "published" }, { formats }),
      );
      verify(live, next, revised, "published");
      expect(live.id).toBe(id);
      expect(live.slug).toBe(slug);
      const article = await fetch(origin + "/" + slug + "/", { redirect: "manual" });
      expect(article.status).toBe(200);
      const html = await article.text();
      expect(html.includes(next.html), "Published article includes the full revision").toBe(true);
      expect(html.includes(paragraph), "Published article omits the superseded text").toBe(false);
    }
    if ("db" in target) await checkLegacyHistory(target.db, staff);
  } finally {
    try {
      await staff.dispose();
    } finally {
      await target.stop();
    }
  }
});

// Compare the same Worker edit on pre-upgrade and newly stored rows.
// Ghost's background revision policy is tracked separately in G09e.
async function checkLegacyHistory(
  db: Awaited<ReturnType<typeof workerPublication>>["db"],
  staff: APIRequestContext,
) {
  const route = admin + "posts/";
  const document = content("Šibenik ⛴ ".repeat(60), 1140);
  const title = "Archived timetable";
  const create = async (slug: string) => {
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Create comparison draft",
      201,
      () =>
        staff.post(route, {
          data: { posts: [{ title, slug, lexical: document.lexical }] },
        }),
    );
    return posts[0];
  };
  const draft = await create("legacy");
  const { id } = draft;
  const twin = await create("current");
  const aged = new Date(Date.now() - 660_000).toISOString();
  await db.batch([
    db.prepare("UPDATE posts SET lexical = ? WHERE id = ?").bind(document.lexical, id),
    db
      .prepare("UPDATE post_revisions SET lexical = ? WHERE post_id = ?")
      .bind(document.lexical, id),
    db
      .prepare("UPDATE post_revisions SET created_at = ? WHERE post_id IN (?, ?)")
      .bind(aged, id, twin.id),
  ]);
  const feature = async (post: AdminPost) => {
    const {
      posts: [featured],
    } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Feature a draft without changing the document",
      200,
      () =>
        staff.put(route + post.id + "/?formats=" + formats, {
          data: { posts: [{ updated_at: post.updated_at, featured: true }] },
        }),
    );
    verify(featured, document, title, "draft");
    expect(featured).toMatchObject({ id: post.id, featured: true });
  };
  await feature(draft);
  await feature(twin);
  const history = async (postId: string) => {
    const { results } = await db
      .prepare("SELECT reason FROM post_revisions WHERE post_id = ? ORDER BY created_at")
      .bind(postId)
      .all();
    return results.map((row) => row.reason);
  };
  const control = await history(twin.id);
  expect(control[0]).toBe("initial_revision");
  expect(await history(id), "History is independent of storage format").toEqual(control);
}
