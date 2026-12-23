import assert from "node:assert/strict";

// New assignments have no work SHA or completion comment until publication.
// Keep them separate from the 37 published scenarios in evidence.md.
const assignments = [
  {
    issue: 46,
    finding: "G12g",
    group: "ghost",
    tests: ["private-site.test.ts"],
    operations: [
      [
        "ghost/core/server/api/endpoints/settings.js",
        "Save private settings and regenerate the site access code",
      ],
      [
        "ghost/core/server/models/settings.js",
        "Store private settings and the publication feed identifier",
      ],
      [
        "ghost/core/shared/private-site-access/index.js",
        "Grant and verify private publication access",
      ],
      [
        "ghost/core/frontend/apps/private-blogging/lib/middleware.js",
        "Gate navigation and private feeds",
      ],
      [
        "ghost/core/server/web/comments/routes.js",
        "Authorize private discussion reads and set count cache policy",
      ],
    ],
  },
];

// Return only the original records for the historical audit. Any extra
// reference, even in a group with a known assignment, must still fail.
export function checkRemediation(modules, files, baselineTests, proposals) {
  const original = structuredClone(modules);
  const remaining = new Set(files);
  for (const { issue, finding, group, tests, operations } of assignments) {
    assert.ok(proposals.has(finding), finding);
    const { work } = original.find(({ id }) => id === group);
    assert.equal(work.issues.filter((n) => n === issue).length, 1, "assignment #" + issue);
    work.issues = work.issues.filter((n) => n !== issue);
    for (const [path, operation] of operations) {
      const index = work.operations.findIndex(
        (op) => op.path === path && op.operation === operation,
      );
      assert.ok(index >= 0, operation);
      const [op] = work.operations.splice(index, 1);
      assert.deepEqual(op.issues, [issue], operation);
      assert.ok(op.gaps.includes(finding.slice(0, 3)), operation);
    }
    for (const file of tests) {
      assert.ok(!baselineTests.has(file) && remaining.delete(file), file);
    }
  }
  assert.deepEqual([...remaining].sort(), [...baselineTests].sort(), "published comparison files");
  return original;
}
