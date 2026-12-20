import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  classify,
  discoverEntries,
  inventory,
  digest,
  moduleTable,
  parseTree,
  workspacePatterns,
} from "./generate.mjs";

test("classifies fixtures, tests, generated paths and gitlinks independently", () => {
  assert.equal(classify("tools/scripts/build/task.ts", "100644").generated, false);
  assert.equal(classify("ghost/test/unit/a.test.js", "100644").test, true);
  const fixture = classify("ghost/test/fixtures/a.js", "100644");
  assert.equal(fixture.fixture, true);
  assert.equal(fixture.test, false);
  assert.equal(classify("ghost/test/fixtures/a.test.js", "100644").test, true);
  assert.equal(
    classify("ghost/core/server/data/schema/fixtures/index.ts", "100644").fixture,
    false,
  );
  assert.equal(classify("packages/testing/test-data/test/builders.test.ts", "100644").spec, true);
  assert.equal(classify("a/dist/b.js", "100644").generated, true);
  assert.equal(classify("a/assets/built/b.js", "100644").generated, true);
  assert.equal(classify("themes/source", "160000").gitlink, true);
});

test("reads tree records without splitting paths on whitespace", () => {
  assert.equal(parseTree("100644 blob abc123\ta file.js\0")[0].path, "a file.js");
  assert.throws(() => parseTree("invalid\0"));
  assert.deepEqual(
    workspacePatterns("packages:\n  - 'ghost'\n  - '!packages/_template'\nother: true\n"),
    ["ghost", "!packages/_template"],
  );
});

test("discovers literal test and route candidates", () => {
  assert.deepEqual(discoverEntries("router.get('/posts', handler);", false), [
    { line: 1, kind: "get", label: "/posts" },
  ]);
  assert.deepEqual(discoverEntries("describe('posts', () => {});", true), [
    { line: 1, kind: "describe", label: "posts" },
  ]);
  assert.deepEqual(
    discoverEntries("test('edit', f);\n\ntest('save', g);", true).map((e) => e.line),
    [1, 3],
  );
});

test("keeps the entire source label across escaped quotes", () => {
  assert.equal(discoverEntries("it('doesn\\'t change', fn)", true)[0].label, "doesn\\'t change");
  assert.equal(discoverEntries('app.get("/a\\"b", fn)', false)[0].label, '/a\\"b');
});

test("pinned inventory covers every path and regenerates identically", () => {
  const first = inventory();
  const second = inventory();
  assert.equal(digest(first), digest(second));
  assert.equal(
    moduleTable(first),
    readFileSync(new URL("modules.tsv", import.meta.url), "utf8").replaceAll("\r\n", "\n"),
  );
  assert.equal(first.summary.trackedPaths, first.files.length);
  assert.equal(new Set(first.files.map((f) => f.path)).size, first.files.length);
  assert.equal(
    first.modules.reduce((n, m) => n + m.paths, 0),
    first.files.length,
  );
  assert.ok(first.files.every((f) => first.modules.some((m) => m.id === f.module)));
  assert.equal(first.summary.gitlinks, 2);
  assert.equal(first.summary.trackedPaths, 10202);
  assert.equal(first.summary.workspacePackages, 59);
  const routes = first.files.find(
    (f) => f.path === "ghost/core/server/web/api/endpoints/admin/routes.js",
  );
  assert.equal(routes.module, "ghost");
  assert.ok(routes.entries.some((e) => e.kind === "put" && e.label === "/posts/:id"));
  assert.ok(
    first.packages.find((p) => p.dir === "ghost").runtime.some((d) => d.name === "better-sqlite3"),
  );
  assert.ok(first.packages.some((p) => p.dir === "ghost" && p.workspace));
  assert.ok(first.packages.some((p) => p.dir === "packages/_template" && !p.workspace));
});
