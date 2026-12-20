import { expect, test } from "vitest";
import { createPostRepository, publicRevision } from "../src";
import { databaseRuntime, migrate, migrateAfterAuthors, migrateLegacyPosts } from "./d1";

test("a missing staff identity aborts the upgrade and a corrected retry preserves both bylines", async () => {
  const runtime = databaseRuntime();
  try {
    const db = await runtime.getD1Database("DB");
    await migrateLegacyPosts(db);
    await migrate(db, "0008_pages.sql");
    await migrate(db, "0009_tags.sql");
    await db
      .prepare(`INSERT INTO posts
      (id, uuid, title, slug, author_id, type, lexical, html, visibility, status, created_at, updated_at)
      VALUES ('1','uuid-1','Old post','post','owner','post','{}','','public','draft','1','1'),
             ('2','uuid-2','Old page','page','absent','page','{}','','public','draft','1','1')`)
      .run();
    const revision = await publicRevision(db);
    await expect(migrate(db, "0010_authors.sql")).rejects.toThrow(/FOREIGN KEY/);
    expect(await publicRevision(db)).toBe(revision);
    expect(
      await db.prepare("SELECT name FROM sqlite_master WHERE name='posts_authors'").first(),
    ).toBeNull();
    expect(await db.prepare("SELECT author_id FROM posts WHERE id='2'").first()).toEqual({
      author_id: "absent",
    });
    await db
      .prepare(`INSERT INTO staff_user (id,name,slug,email,created_at,updated_at,status,role)
      VALUES ('absent','Restored','restored','restored@example.test',1,1,'active','Author')`)
      .run();
    await migrate(db, "0010_authors.sql");
    expect(await publicRevision(db)).not.toBe(revision);
    await migrateAfterAuthors(db);
    expect((await createPostRepository(db).findById("1"))?.authors).toMatchObject([
      { id: "owner" },
    ]);
    expect((await createPostRepository(db, "page").findById("2"))?.authors).toMatchObject([
      { id: "absent" },
    ]);
  } finally {
    await runtime.dispose();
  }
});
