# Members and full label entities in host fixtures

[Phase 8.5 · #277](https://github.com/lukonik/ghostflare/issues/277) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249 and #268.

The [pinned example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L80-L87) attaches a VIP label and checks the generated email and the order of two members. The [five translated checks](../../packages/parity/host/test/member-builder.test.ts) call the [local builders](../../packages/parity/host/member-fixture.ts) directly. The [comment fixture](G18c-comments.md) retains its separate supplied member.

## Expected and observed

| Case | Pinned and local results |
| --- | --- |
| Defaults | All five label fields and twenty member fields match the independent literals. The label omits count. The free member omits avatar_image and has two distinct UUIDs, false subscribed, four empty collections, zero counts and null rate, note, location and last activity timestamps. |
| Fixed time and synthetic values | Both timestamps equal 2026-01-02T03:04:05.000Z. IDs start with 695735a5 and end in sequential 16-digit tails. The suffix generator receives six and the ID generator requests lowercase hex without a prefix. |
| Supplied names | VIP retains the generated bright-sky-abc123 slug. Alice Alpha retains the lowercase email generated from Ada and Test. The original label entity and its enclosing array keep their identity. |
| Supplied fields and batches | Defaults are generated even for overridden fields. The count object and caller-supplied collections retain identity. Explicit A and B rows keep their order. Empty batches make no calls. Two indexed members get counts 1 and 2 and four different UUIDs. |
| Mutations | Changing default labels, tiers, newsletters and subscriptions on the first row leaves its sibling, subsequent standalone calls and subsequent batches unchanged. |

## Reproduce

Use the [host setup and discovery steps](G18c-admin-fixtures.md#reproduce). Run the pinned example first. In a separate Node process strip TypeScript in memory from the pinned [factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts), [utilities](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/utils.ts), [label](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/label.ts) and [member](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/member.ts) builders. Supply Date and Date.now at the fixed time. Start fresh generators for each side using the values in the test. Compare the VIP label and member, a default row, two explicit and two indexed members and a fresh row after mutating earlier collections. Both direct runs matched and detected a copied labels array shared across rows.

~~~powershell
try {
  $env:TEST_WORKERS_COUNT = '1'
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  pnpm --filter @ghostflare/parity typecheck
  foreach ($mode in 'changed-member','changed-post','changed-comment','changed-analytics-rate','changed-analytics-override','changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
  }
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT, Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

Independent review found that mutating a copy alone could miss reuse across calls. The test now mutates actual explicit, standalone and numeric rows as well. It checks the email arguments on the overridden name before making further calls. Real Faker distributions, label flattening on writes, persistence, authentication, billing and runtime behavior remain outside this host comparison.

Each of the eleven altered modes produced one intended failure with 61 passing tests. Removing the alteration restored 62 passes at each limit. With simulated 16-way parallelism, 32 GiB total memory and a 3 GiB constraint the four worker maxima were 4, 2, 1 and 2. Discovery found ten host files and all 229 publication files present at that point in integration, including both nested fixtures. The published group contained 230 publication files. [The next discovery run](G18c-tiers.md#review-and-limits) verified that exact set. The publication configuration kept a single worker and disabled file parallelism.
