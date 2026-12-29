# Synthetic comment trees and nested replies

[Phase 8.5 · #268](https://github.com/lukonik/ghostflare/issues/268) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The [pinned tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L236-L310) distinguish the parent of a thread from the comment a person answers. The [host comparison](../../packages/parity/host/test/comment-builder.test.ts) covers those four cases plus two for overrides and independent generation. The [local builder](../../packages/parity/host/comment-fixture.ts) has no network or publication dependency.

## Expected and observed

| Input | Pinned and local results |
| --- | --- |
| One comment | Published, unpinned, no parent or reply target. The member and post IDs match the embeds. Five counts start at zero. The title yields news-updates-abc123. The comparison checks the full shape, including the 20 member fields. |
| Root, first reply with a child, second reply | Depth-first order places the nested answer third. Total and direct reply counts are 3/2, 1/1, 0/0 and 0/0. The returned root aliases the first row and all aliases the same array. |
| Nested reply | Its parent remains the root, while the target and snippet identify the first reply. All generated descendants share the root post. |
| Numeric count of three | Reply 1, Reply 2 and Reply 3 in order, each with the root snippet. |
| Explicit child fields | A supplied member or post replaces its embed without repairing other IDs. A supplied count replaces all five counters by reference. Its children inherit the root post and target the supplied child ID. Snippets strip markup and collapse whitespace, preserving the literal entity in `AB &amp; C`. |
| Reused specifications and identical generated values | Mutations to a generated count, member labels or the shared post stay within the first tree. Only the post mutation is visible to the other rows in that tree. |

## Reproduce

Use the [host setup and discovery check](G18c-admin-fixtures.md#reproduce). For the reference comparison, run the [factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts), [utilities](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/utils.ts), [member](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/member.ts), [comment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/comment.ts) and [thread](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/comment-thread.ts) in memory outside the Worker. Strip TypeScript and replace the imports with controlled inputs. Fix Date and Date.now at 2026-01-02T03:04:05.000Z. Use the values in the local test for the name, email, UUID, title, suffix and sentence. Number the 16-character ID suffixes from one, starting again for each comparison. Hold the suffix constant for the last isolation case.

The four reference cases passed twice. The six translated checks also ran against the pin. Replacing the copied nested target with the root failed just the target check. Restoring it passed. A separate comparison matched full rows, numeric replies and two deeper trees twice.

~~~powershell
try {
  $env:TEST_WORKERS_COUNT = '1'
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  pnpm --filter @ghostflare/parity typecheck
  foreach ($mode in 'changed-comment','changed-analytics-rate','changed-analytics-override','changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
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

Each of the nine controls failed one case. All 53 restored checks passed at both limits. The eight host files remained separate from serial publication discovery. Worker maxima were 4, 2, 1 and 2 with constrained resources.

Independent review replaced the shared member expectation with a literal. Dropping email_count from the synthetic input then failed as intended. The comparison covers the supplied member input, with general member generation, Faker distribution, bulk comments, cyclic input, authentication, persistence and rendering outside scope.
