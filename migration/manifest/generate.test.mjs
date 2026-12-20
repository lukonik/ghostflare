import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { digest } from "../inventory/generate.mjs";
import { generate, loadBaseline, nextModules, reconcile } from "./generate.mjs";

function fixture() {
  const modules = ["a", "b", "c"].map((id) => ({ id, paths: 1, tests: 0 }));
  const packages = modules.map(({ id }) => ({
    dir: id,
    path: id + "/package.json",
    name: "@test/" + id,
    workspace: true,
    dependencies: {
      dependencies: id === "b" ? [["@test/a", "workspace:~"]] : [],
      devDependencies: id === "c" ? [["@test/b", "workspace:"]] : [],
    },
  }));
  const index = {
    summary: { pin: "fixture" },
    modules,
    packages,
    files: packages.map((p) => ({ path: p.path, module: p.dir })),
  };
  const records = modules.map(({ id }) => ({
    id,
    work: {
      classification: "adapt",
      target: "worker/" + id,
      gaps: ["G01"],
      issues: [8],
      status: "planned",
      evidence: [],
      review: [],
    },
  }));
  return { index, register: new Set(["G01"]), records };
}

function scratch(t, { index, records }) {
  const dir = mkdtempSync(join(tmpdir(), "ghostflare-manifest-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = pathToFileURL(join(dir, "manifest.json"));
  writeFileSync(
    file,
    JSON.stringify({ pin: index.summary.pin, inventorySha256: digest(index), modules: records }),
  );
  return file;
}

test("regeneration preserves review, progress and split decisions by ID across reorder and reruns", async (t) => {
  const baseline = fixture();
  const [a, b, c] = baseline.records;
  Object.assign(a.work, {
    status: "complete",
    evidence: ["fixture HTTP comparison passed"],
    review: ["checked independently"],
    operations: [
      {
        path: "a/package.json",
        operation: "test script",
        classification: "retire",
        rationale: "fixture only",
      },
    ],
  });
  Object.assign(b.work, {
    status: "in-progress",
    evidence: ["baseline run"],
    review: ["repeat with cold cache", 'response contains "status": "draft"'],
  });
  baseline.records.reverse();
  const file = scratch(t, baseline);
  await assert.rejects(generate(baseline, file), /Stale manifest/);
  const first = await generate(baseline, file, true);
  const bytes = readFileSync(file);
  assert.deepEqual(
    first.modules.map((m) => m.work),
    [a.work, b.work, c.work],
  );
  assert.deepEqual(nextModules(first), ["b"]);
  assert.equal(first.counts.complete, 1);
  assert.deepEqual(await generate(baseline, file, true), first);
  assert.deepEqual(readFileSync(file), bytes);
  await generate(baseline, file);
});

test("a duplicate JSON field cannot silently replace a previous review", async (t) => {
  const baseline = fixture();
  const file = scratch(t, baseline);
  const before = readFileSync(file, "utf8").replace(
    '"review":[]',
    '"review":["prior"],"review":["next"]',
  );
  writeFileSync(file, before);
  await assert.rejects(generate(baseline, file, true), /Duplicate JSON field/);
  assert.equal(readFileSync(file, "utf8"), before);
});

test("a missing record, orphan or duplicate is reported without replacing progress", async (t) => {
  const baseline = fixture();
  baseline.records[1].work.review.push("pending review");
  baseline.records.shift();
  baseline.records.push(baseline.records[0], { id: "orphan" });
  const file = scratch(t, baseline);
  const before = readFileSync(file);
  await assert.rejects(
    generate(baseline, file, true),
    /Duplicate entry: b\nMissing entry: a\nUnknown entry: orphan/,
  );
  assert.deepEqual(readFileSync(file), before);
});

test("reports a workspace cycle, missing provider and all affected consumers", () => {
  const { index, records, register } = fixture();
  index.packages[0].dependencies.dependencies.push(["@test/b", "workspace:*"]);
  index.packages[1].dependencies.devDependencies.push(["@test/lost", "workspace:*"]);
  const { manifest, problems } = reconcile(index, records, register);
  assert.deepEqual(manifest.graph.cycles, [["a", "b"]]);
  assert.deepEqual(manifest.graph.missing, [{ id: "b", dependency: "workspace:@test/lost" }]);
  assert.deepEqual(manifest.graph.blocked, ["a", "b", "c"]);
  assert.deepEqual(nextModules(manifest), []);
  assert.deepEqual(problems, [
    "b: missing dependency workspace:@test/lost",
    "Dependency cycle: a, b",
  ]);
});

test("unassigned, blocked and undecided work stays visible and cannot unlock other groups", () => {
  const { index, records, register } = fixture();
  const work = records[0].work;
  for (const change of [
    { status: "blocked" },
    { issues: [] },
    { classification: null, decisionNeeded: "Which storage adapter?" },
  ]) {
    records[0].work = { ...work, ...change };
    const { manifest, problems } = reconcile(index, records, register);
    assert.deepEqual(problems, []);
    assert.deepEqual(nextModules(manifest), []);
    if (change.issues) assert.deepEqual(manifest.gaps.unassigned, ["a"]);
    if (change.decisionNeeded) assert.deepEqual(manifest.gaps.pending, [{ id: "a" }]);
  }
});

test("an unassigned operation holds the whole group even when other work has a ticket", () => {
  const { index, records, register } = fixture();
  const { work } = records[0];
  work.operations = [
    {
      path: "a/package.json",
      operation: "export",
      classification: "adapt",
      target: "download",
      issues: [],
    },
  ];
  const { manifest, problems } = reconcile(index, records, register);
  assert.deepEqual(problems, []);
  assert.deepEqual(manifest.gaps.unassignedOperations, [
    { id: "a", path: "a/package.json", operation: "export" },
  ]);
  assert.deepEqual(nextModules(manifest), []);
  Object.assign(work, {
    status: "complete",
    evidence: ["other checks passed"],
    review: ["reviewed"],
  });
  assert.deepEqual(reconcile(index, records, register).problems, [
    "a: unassigned work cannot be marked complete",
  ]);
  delete work.operations;
  work.issues = [];
  assert.deepEqual(reconcile(index, records, register).problems, [
    "a: unassigned work cannot be marked complete",
  ]);
});

test("rejects incomplete evidence, missing rationale, invalid operation owner and unmapped gaps", () => {
  const { index, records, register } = fixture();
  Object.assign(records[0].work, {
    status: "complete",
    classification: "retire",
    operations: [
      { path: "b/package.json", operation: "load", classification: null, target: "TBD" },
    ],
  });
  register.add("G02");
  const { problems } = reconcile(index, records, register);
  assert.deepEqual(problems, [
    "a: missing rationale for a",
    "a: unknown operation or wrong source owner for b/package.json",
    "a: unexplained open decision",
    "a: completion requires settled decisions, evidence and independent review",
    "Unmapped gap or exception: G02",
  ]);
});

test("a changed inventory cannot inherit evidence silently", async (t) => {
  const baseline = fixture();
  const file = scratch(t, baseline);
  baseline.index.files[0].path = "renamed";
  await assert.rejects(generate(baseline, file, true), /Baseline changed/);
});

test("the committed manifest covers every pinned group, declaration and theme gitlink", async () => {
  const baseline = loadBaseline();
  const current = await generate(baseline, new URL("../manifest.json", import.meta.url));
  assert.deepEqual(
    current.modules.map((m) => m.id),
    baseline.index.modules.map((m) => m.id),
  );
  const { paths, modules, workspace, runtimeEdges, developmentEdges, externalDeclarations } =
    current.counts;
  assert.deepEqual(
    [paths, modules, workspace, runtimeEdges, developmentEdges, externalDeclarations],
    [10202, 69, 59, 68, 128, 1134],
  );
  assert.deepEqual(
    current.graph.waves.map((wave) => wave.length),
    [18, 28, 12, 5, 4, 2],
  );
  assert.equal(
    digest(current.graph.waves),
    "a50109230a607986174a4d4a54a14b5f8178b042655c85c3e8da84e66ed8b98a",
  );
  assert.deepEqual(current.graph.blocked, []);
  assert.deepEqual(
    current.gitlinks.map((g) => g.path),
    ["ghost/content/themes/casper", "ghost/content/themes/source"],
  );
  assert.deepEqual(current.modules.find((m) => m.id === "packages/checkout").dependencies.runtime, [
    "contracts/metafield-types",
  ]);
  const ghost = current.modules.find((m) => m.id === "ghost");
  assert.ok(ghost.dependencies.runtime.includes("packages/adapters/storage-base"));
  assert.equal(ghost.dependencies.external.optionalDependencies, 1);
  const images = current.modules.find((m) => m.id === "packages/image-transform");
  assert.equal(images.dependencies.external.optionalDependencies, 1);
  assert.equal(current.gaps.noTestPaths.length, 15);
  assert.equal(
    Object.values(current.gaps.signalPaths).reduce((a, b) => a + b, 0),
    1215,
  );
});
