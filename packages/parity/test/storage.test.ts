import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { request } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { publication } from "../target";

// Exercise the same document sizes as the D1 tests on a dedicated SQLite reference.
test("Ghost reopens large Lexical posts and rejects stale publication", async () => {
  const target = publication(undefined);
  const staff = await request.newContext({
    baseURL: target.origin + "/ghost/api/admin/",
    extraHTTPHeaders: { Origin: target.origin },
  });
  try {
    target.start?.();
    const password = randomUUID();
    const { name, email, site, title } = fixture;
    const setup = await staff.post("authentication/setup/", {
      data: { setup: [{ blogTitle: site, name, email, password }] },
    });
    expect(setup.status()).toBe(201);
    const login = await staff.post("session/", { data: { username: email, password } });
    expect(login.status()).toBe(201);
    const draft = await staff.post("posts/", {
      data: { posts: [{ title, lexical: content(fixture.body).lexical }] },
    });
    expect(draft.status()).toBe(201);
    const [post] = (await draft.json()).posts;
    const path = "posts/" + post.id + "/?formats=lexical,html";
    let revision = post.updated_at;
    // Ghost stores revisions to the second. Two edits can otherwise share a timestamp.
    await setTimeout(1100);
    for (const paragraphs of [1140, 1160]) {
      const { lexical, html } = content("Šibenik ⛴ ".repeat(60), paragraphs);
      const edit = await staff.put(path, {
        data: { posts: [{ lexical, updated_at: revision }] },
      });
      expect(edit.status(), "Large draft edit").toBe(200);
      const saved = await staff.get(path);
      expect(saved.status()).toBe(200);
      const [row] = (await saved.json()).posts;
      expect(row.lexical === lexical, "Reopened Lexical bytes").toBe(true);
      expect(row.html === html, "Reopened paragraph HTML").toBe(true);
      revision = row.updated_at;
    }
    expect(Date.parse(revision)).toBeGreaterThan(Date.parse(post.updated_at));
    const conflict = await staff.put(path, {
      data: { posts: [{ status: "published", updated_at: post.updated_at }] },
    });
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).errors[0].code).toBe("UPDATE_COLLISION");
    const [after] = (await (await staff.get(path)).json()).posts;
    expect(after.updated_at).toBe(revision);
    expect(after.status).toBe("draft");
  } finally {
    await staff.dispose();
    target.stop?.();
  }
});
