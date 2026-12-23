// Check the audit index against the pinned inventory, work commits and actual test files.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generate, loadBaseline } from "../manifest/generate.mjs";
import { checkRemediation } from "./remediation.mjs";
import { census } from "./routes.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const rows = (file, pattern) =>
  read(file)
    .split(/\r?\n/)
    .filter((line) => pattern.test(line))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
const equalSets = (a, b) => assert.deepEqual([...a].sort(), [...b].sort());
const issuesIn = (text) => [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
const manifest = await generate(loadBaseline(), new URL("../manifest.json", import.meta.url));
const commits = new Set(
  execFileSync("git", ["rev-list", "HEAD"], { cwd: root, encoding: "utf8" }).trim().split(/\s+/),
);
const scenarios = new Set();
const tests = new Set();
for (const [ticket, work, scope, files, comparisons] of rows("evidence.md", /^\| \[#/)) {
  const [number] = issuesIn(ticket);
  assert.ok(
    ticket.includes("/issues/" + number + "#issuecomment-") && !scenarios.has(number),
    ticket,
  );
  const sha = work.match(/commit\/([a-f0-9]{40})\)/)?.[1];
  assert.ok(commits.has(sha) && work.startsWith("[" + sha.slice(0, 7) + "]"), work);
  assert.ok(
    scope && files.includes("](../../") && comparisons.includes("](../../packages/parity/test/"),
    ticket,
  );
  scenarios.add(number);
  for (const m of comparisons.matchAll(/parity\/test\/([\w-]+\.test\.ts)\)/g)) tests.add(m[1]);
}
equalSets(
  scenarios,
  Array.from({ length: 37 }, (_, i) => i + 7),
);
const proposals = new Map();
const proposalRow = /^\s*\|\s*G/;
for (const [id, finding, requires, repro, acceptance] of rows("follow-ups.md", proposalRow)) {
  assert.match(id, /^G\d\d[a-z]$/);
  assert.ok(!proposals.has(id) && finding && requires && repro && acceptance, id);
  proposals.set(id, requires.split(" "));
}
equalSets(
  new Set([...proposals.keys()].map((id) => id.slice(0, 3))),
  Object.keys(manifest.gaps.register).filter((id) => id.startsWith("G")),
);
const seen = new Set();
function visit(id, stack = []) {
  if (seen.has(id)) return;
  assert.ok(proposals.has(id) && !stack.includes(id), [...stack, id].join(" -> "));
  for (const dep of proposals.get(id)) {
    if (dep.startsWith("#")) assert.ok(dep === "#1" || scenarios.has(Number(dep.slice(1))), dep);
    else visit(dep, [...stack, id]);
  }
  seen.add(id);
}
for (const id of proposals.keys()) visit(id);

if (process.argv.includes("--release")) {
  const coverage = rows("../release/coverage.md", proposalRow);
  const ids = new Set();
  for (const [id, evidence] of coverage) {
    assert.ok(proposals.has(id) && !ids.has(id) && evidence, `Invalid release coverage for ${id}`);
    ids.add(id);
  }
  equalSets(ids, proposals.keys());
  console.log("Release coverage matches", ids.size, "audit proposals");
}

// These early records inherit a broad group scope. Narrow them for this audit only.
// Empty lists have no direct evidence. Do not turn inferred links into issue assignments.
const early = new Map([
  ["Selection after a click that leaves the caret in place", []],
  ["Inlining malformed CSS", []],
  ["Radix modal visibility and focus", []],
  ["Route matching and redirects", [30]],
  ["Owner setup and sign-in", [9, 43]],
  ["useEditorSession autosave and recovery", [11, 17]],
  ["Create and edit posts", [11, 41]],
  ["Router integration", [30]],
  ["HTTP listener and process lifecycle", [43]],
  ["Route precedence", [29]],
  ["Staff sign-in decisions", [9]],
  ["createSession, authenticate, verifyAuthCode and logout", [9]],
  ["Verification and rotation", [9]],
  ["Credential lookup and password verification in User.check", [9]],
  ["Legacy session storage", [9, 10]],
  ["Member session backend", [10]],
  ["Resolve API identities", [10, 40]],
  ["permissible, publication time and publishedForPublic", [14, 18]],
  ["Database setup", [8]],
  ["editPost persistence", [8, 35, 41]],
  ["createLexicalHtmlRenderer and buildRenderOptions", [11, 24]],
  ["Multipart staging", [12, 26]],
  ["Durable file reads and writes", [12, 26]],
  ["Runtime Handlebars compilation", [13, 28]],
  ["Discover themes on disk", [13, 28]],
  ["content and restrictedCta", [16, 32]],
  ["Default restricted content prompt", [16, 32]],
  ["entryLookup", [16, 32]],
  ["checkPostAccess and segment checks", [16, 32, 34]],
  ["forPost", [16, 32, 39]],
  ["Email template loading and compilation", [34]],
  ["Billing notifications", [33]],
]);

const groups = new Map();
for (const [key, evidence, scope, refs] of rows("groups.md", /^\| `/)) {
  const id = key.slice(1, -1);
  assert.ok(!groups.has(id) && evidence && scope && refs, key);
  for (const n of issuesIn(evidence)) assert.ok(scenarios.has(n), key);
  const entry = manifest.modules.find((m) => m.id === id);
  assert.ok(entry, key);
  if (id === "ghost") {
    assert.equal(refs, "G01–G17");
    equalSets(
      entry.work.gaps.filter((g) => g.startsWith("G")),
      Array.from({ length: 17 }, (_, i) => "G" + String(i + 1).padStart(2, "0")),
    );
  } else {
    for (const ref of refs.split(" ")) {
      assert.ok(proposals.has(ref) && entry.work.gaps.includes(ref.slice(0, 3)), key + " " + ref);
    }
  }
  groups.set(id, refs);
}
equalSets(
  groups.keys(),
  manifest.modules.map((m) => m.id),
);
// Findings added after the audit must have their own assignment in the
// gap register. Keep the historical proposal and release sets unchanged.
const laterFindings = new Map();
for (const [, id, issue] of read("../gaps.md").matchAll(
  /^\*\*(G\d{2}[a-z]) · \[#(\d+)\]\(https:\/\/github\.com\/lukonik\/ghostflare\/issues\/\2\)/gm,
)) {
  assert.ok(!proposals.has(id) && !laterFindings.has(id), id);
  laterFindings.set(id, Number(issue));
}
const original = checkRemediation(
  manifest.modules,
  readdirSync(root + "packages/parity/test").filter((file) => file.endsWith(".test.ts")),
  tests,
  proposals,
  laterFindings,
);
let operations = 0;
let unassigned = 0;
for (const { id, work } of original) {
  for (const issue of work.issues) assert.ok(scenarios.has(issue), id);
  for (const op of work.operations ?? []) {
    const refs = op.issues ?? early.get(op.operation);
    assert.ok(refs && refs.every((i) => scenarios.has(i)), op.operation);
    if (!op.issues) early.delete(op.operation);
    if (op.issues?.length === 0) unassigned++;
    operations++;
    if (process.argv.includes("--operations")) {
      console.log(
        [
          id,
          op.path,
          op.operation,
          op.classification ?? "pending",
          refs.map((i) => "#" + i).join(" ") || (op.issues ? "unassigned" : "no direct proof"),
          op.gaps?.join(" ") || groups.get(id),
        ].join("\t"),
      );
    }
  }
}
assert.equal(early.size, 0);
assert.equal(unassigned, manifest.gaps.unassignedOperations.length);
assert.equal(operations, 359);
for (const file of ["README.md", "groups.md", "evidence.md", "follow-ups.md"]) {
  for (const [, link] of read(file).matchAll(/\]\(([^)]+)\)/g)) {
    if (!link.startsWith("https://")) assert.ok(existsSync(new URL(link, import.meta.url)), link);
  }
}
console.log({
  groups: groups.size,
  operations,
  unassigned,
  scenarios: scenarios.size,
  files: tests.size,
  proposals: proposals.size,
});
console.table(census(manifest.pin, proposals));
