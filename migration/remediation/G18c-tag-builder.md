# Synthetic Admin tags and ordered batches

[Phase 8.5 · #255](https://github.com/lukonik/ghostflare/issues/255) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The [tag tests](../../packages/parity/host/test/tag-builder.test.ts) translate the tag cases from the pinned [builder suite](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts). They exercise the [tag defaults](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/tag.ts#L32-L61) and both forms of [many](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts#L18-L32). The earlier [browse comparison](G18c-envelopes.md) starts with rows that already exist.

## Reproduce

Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). To inspect the pin first, use Node 26.15.0 and a fresh `vm` context. Under `packages/testing/test-data/src`, load `utils.ts`, `factory.ts` and `builders/tag.ts` in order. Strip imports and export keywords in memory and use `stripTypeScriptTypes`. Set both Date construction and Date.now to 2026-01-02T03:04:05Z. Supply the [local fixture's](../../packages/parity/host/tag-fixture.ts) inputs at the Faker boundary using the values in the test. Use Home & Garden, Sample., an index padded to 16 digits, and the same index padded with A to six and eight characters. Compare own fields and object identities before serialization. Never fetch the generated image URL.

```powershell
try {
  $env:TEST_WORKERS_COUNT = '1'
  foreach ($mode in 'changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
  }
  $env:TEST_WORKERS_COUNT = '2.9'
  pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT -ErrorAction SilentlyContinue
}
```

## Expected and observed

- Both builders produced 23 own fields, including an undefined URL, matching timestamps, public visibility, ID `695735a50000000000000001` and slug `home-garden-aaaaa1`. Changing the name to News and visibility to internal left the generated slug intact.
- Ordered inputs A and B kept duplicate IDs and slugs and the caller's count object. Clearing five nullable fields in A left B unchanged. Generated counts stayed independent even when all generated values repeated. Distinct inputs yielded three distinct IDs and slugs.
- An empty list and count zero yielded empty arrays. The callback ran once each for 0, 1 and 2 and returned Tag 1 through Tag 3 in order. A second comparison varied punctuation and whitespace in the department and distinguished the four sentence calls per tag. All ten objects agreed with the pin for both repeated and distinct generator outputs.
- Each altered run failed once. The copied second name became Changed while the original stayed Tag 2. The other failures covered theme name, diagnostic identity, next page and site title. All 36 restored cases passed. The [discovery probe](G18c-admin-fixtures.md#reproduce) found only active-theme, boot, envelopes, tag-builder and workers with maxima 4, 2, 1 and 2. Publication discovery stayed serial with one worker.

Independent review caught overly narrow types on description, feature image and the three metadata descriptions. The revised helper accepts null for all five and the list test checks isolation. Random distributions, time changes during generation, other builders, persistence and live API behavior remain open.
