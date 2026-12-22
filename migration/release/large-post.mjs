// Compare G01a through the same Admin requests on two disposable publications.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { content } from "../../packages/database/test/content.ts";
import { fixture } from "../../packages/parity/fixture.ts";
import { disposableGhost } from "../../packages/parity/target.ts";
import { workerPublication } from "../../packages/parity/worker-target.ts";

const { request } = createRequire(new URL("../../packages/parity/package.json", import.meta.url))(
  "playwright",
);

async function compareDraft(site, changed = false) {
  let staff;
  try {
    site.start?.();
    staff = await request.newContext({
      baseURL: site.origin + "/ghost/api/admin/",
      extraHTTPHeaders: { Origin: site.origin },
      maxRedirects: 0,
    });
    const { site: blogTitle, name, email, title } = fixture;
    const password = randomUUID();
    const setup = await staff.post("authentication/setup/", {
      data: { setup: [{ blogTitle, name, email, password }] },
    });
    assert.equal(setup.status(), 201, "Owner setup");
    const login = await staff.post("session/", { data: { username: email, password } });
    assert.equal(login.status(), 201, "Owner session");
    const initial = content(fixture.body);
    const created = await staff.post("posts/", {
      data: { posts: [{ title, status: "draft", lexical: initial.lexical }] },
    });
    assert.equal(created.status(), 201, "Initial draft");
    const [draft] = (await created.json()).posts;
    const path = "posts/" + draft.id + "/?formats=lexical,html";
    const results = [];
    let revision = draft.updated_at;
    let saved = initial;
    async function verifySaved(alterCopy = false) {
      const read = await staff.get(path);
      assert.equal(read.status(), 200, "Reopen draft");
      const [row] = (await read.json()).posts;
      if (alterCopy) row.lexical = initial.lexical;
      assert.equal(row.id, draft.id);
      assert.equal(row.title, title);
      assert.equal(row.status, "draft");
      assert.equal(row.updated_at, revision, "Reopened revision");
      assert.ok(row.lexical === saved.lexical, "Reopened Lexical differs");
      assert.ok(row.html === saved.html, "Reopened HTML differs");
    }

    for (const paragraphs of [1140, 1160]) {
      const next = content("Šibenik ⛴ ".repeat(60), paragraphs);
      const bytes = Buffer.byteLength(next.lexical) + Buffer.byteLength(next.html);
      // Cross a full second before each edit so the original revision is stale on SQLite.
      await delay(1100);
      const edit = await staff.put(path, {
        data: { posts: [{ lexical: next.lexical, updated_at: revision }] },
      });
      if (paragraphs === 1140) assert.equal(edit.status(), 200, "Control edit");
      if (edit.status() === 200) {
        const [updated] = (await edit.json()).posts;
        assert.ok(Date.parse(updated.updated_at) > Date.parse(revision), "Edit advances revision");
        saved = next;
        revision = updated.updated_at;
      } else {
        assert.equal(edit.status(), 422, "Unexpected edit failure");
        assert.equal((await edit.json()).errors[0].type, "ValidationError");
      }
      await verifySaved();
      // Check text and status separately against the original, superseded revision.
      for (const patch of [{ lexical: initial.lexical }, { status: "published" }]) {
        const stale = await staff.put(path, {
          data: { posts: [{ updated_at: draft.updated_at, ...patch }] },
        });
        assert.equal(stale.status(), 409, patch.status ? "Stale publication" : "Stale edit");
        assert.equal((await stale.json()).errors[0].code, "UPDATE_COLLISION");
        await verifySaved(changed && paragraphs === 1140 && !patch.status);
      }
      results.push({
        bytes,
        edit: edit.status(),
        reopened: saved === next ? "new" : "previous",
      });
    }
    return results;
  } finally {
    try {
      await staff?.dispose();
    } finally {
      await site.stop();
    }
  }
}

const ghost = await compareDraft(disposableGhost(2596), process.argv.includes("--changed"));
assert.ok(
  ghost.every((row) => row.edit === 200),
  "Ghost must accept both edits",
);
const worker = await compareDraft(await workerPublication());
console.table({
  "Ghost small": ghost[0],
  "Worker small": worker[0],
  "Ghost large": ghost[1],
  "Worker large": worker[1],
});
assert.deepEqual(worker, ghost, "G01a · Admin draft edits differ");
