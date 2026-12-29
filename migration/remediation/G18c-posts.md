# Synthetic posts in the Admin API response shape

[Phase 8.5 · #271](https://github.com/lukonik/ghostflare/issues/271) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249 and #260.

The [pinned example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L40-L57) builds a published post. The [host test](../../packages/parity/host/test/post-builder.test.ts) translates that example and checks the complete default draft, single overrides and ordered batches. The [fixture](../../packages/parity/host/post-fixture.ts) reuses the [paragraph builder](../../packages/parity/host/lexical.ts). It has no dependency on a running publication.

## Expected and observed

| Input | Pinned and local builders |
| --- | --- |
| Default draft | 38 own keys. Only the undefined url disappears in JSON. Absent optional relationships stay absent. A free public draft has email_segment all, email_only false, reading time zero, null published_at and no write-side email_recipient_filter. |
| Fixed clock and generated inputs | ID prefix 695735a5, sequential tails 1 and 2 for the post and comment. The title Home & Garden. gives home-garden-abc123. The text Line 3 appears in the complete Lexical paragraph, HTML and plaintext. Both excerpts equal Excerpt. The creation and update times agree. |
| Published example | The explicit timestamp and status win. The ID format, slug prefix, date, paragraph, markup, text, null Mobiledoc and all segment match. |
| Seven separate changes | Overriding title, excerpt, custom excerpt, Lexical, plaintext, HTML or status changes only the selected field. For example, a new title retains the generated slug. |
| Ordered batches | Empty lists and zero counts return no rows. Two explicit titles retain their order. The first overridden ID still consumes its generated value. The indexed callback receives 0 and 1. Seven generated titles, alternating featured flags and fresh records confirm the sequence and isolation after mutation. |

## Reproduce

Follow the [host setup and discovery steps](G18c-admin-fixtures.md#reproduce). In a separate in-memory reference run, strip TypeScript and supply the imports for the pinned [factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts), [utilities](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/utils.ts), [Lexical](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/lexical.ts) and [post](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/post.ts) builders. Fix Date and Date.now at 2026-01-02T03:04:05.000Z. Use the literals in controlledPost for the generated values, numbering the 16-digit tails from one and slicing AbC123Extra to the requested length. Run the pinned published example first. Compare complete rows with independent generators on each side. Two runs matched for a draft, nine explicit rows and three indexed rows. Changing only the copied segment to none was detected both times.

~~~powershell
try {
  $env:TEST_WORKERS_COUNT = '1'
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  pnpm --filter @ghostflare/parity typecheck
  foreach ($mode in 'changed-post','changed-comment','changed-analytics-rate','changed-analytics-override','changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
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

Each control failed exactly one test. Both restored runs passed 57 checks in nine files. Constrained worker maxima were 4, 2, 1 and 2. Before adding the RSS comparison the serial project discovered all 227 publication files, including both nested fixtures. The two projects had no files in common.

Independent review checked the published assertions, literal values, nullable defaults, generation order, suffix length and alternating featured flags. The reference run used controlled inputs outside the upstream runner. Real Faker distributions, optional embeds, revisions, writes, storage and rendering remain separate.
