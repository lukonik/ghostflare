# Dated Admin file uploads through suffix 101

[Phase 8.5 · #247](https://github.com/lukonik/ghostflare/issues/247) · 29 December 2026 · [G04c](../gaps.md#g04) · Stories 8, 23 and 26 · Requires #12 and #26.

The [Admin route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js#L554-L560) saves through [LocalStorageBase](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/storage/LocalStorageBase.ts#L155-L168). The pin’s [getUniqueFileName and generateUnique](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/adapters/storage-base/src/base.ts#L40-L95) try the normalized name and then the first free numerical suffix. See the [storage tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/adapters/storage-base/test/index.test.ts#L245-L340).

## Reproduce

Verify the [pin](../../docs/reference.md) and [workspace](../../docs/workspace.md) first. Leave ports 28400–28401 and 2440–2441 free. Run the [comparison](../../packages/parity/test/file-collisions.test.ts) entirely within one UTC month on disposable sites. Use only synthetic text. To see the original refusal, copy just the comparison to a disposable [cc1aa19](https://github.com/lukonik/ghostflare/commit/cc1aa19960a8768893ba8156a0a64803129cc4df) checkout and run the ordinary test with its own Worker build.

```powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
pnpm build
try {
  foreach ($site in 'ghost', 'worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/file-collisions.test.ts --mode changed
    pnpm parity test/file-collisions.test.ts --mode changed-body
    pnpm parity test/file-collisions.test.ts test/media-api.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/worker exec vitest run test/file-collisions.test.ts
```

## Expected and observed

Ghost returned 201 for all 102 uploads of `Tide chart.v2.txt`. The first path ended in `Tide-chart.v2.txt` and the last two in `Tide-chart.v2-100.txt` and `Tide-chart.v2-101.txt`. The original Worker returned 409 on upload 101. The [Worker](../../apps/worker/src/media/uploads.ts) now keeps searching for an unused name in that dated files directory, with the same conditional create on each attempt.

Both sites refused the anonymous upload with 403 and the unsupported extension with 415. Every successful response retained the caller’s ref, origin and dated directory. Repeating `Deck-1.txt` produced `Deck-1-1.txt`. Both leading-dot uploads succeeded and both public reads returned 404. After all 106 serial uploads, fresh anonymous reads matched the original bytes for all 104 readable files. Two overlapping Worker uploads also got distinct paths and retained their own bytes regardless of which request finished first.

The altered modes change one observation each. At suffix 100 the first substitutes 999. The second flips the first byte from 67 to 66. Both sites detected each change separately. Restoring the observations passed the collision and media API comparisons. The [four Worker checks](../../apps/worker/test/file-collisions.test.ts) cover the first hole, conditional writes, the 255-byte filename limit, propagation of storage errors and exhaustion.

## Review and limits

Independent review tightened the date check. The first directory must agree with the UTC month measured around that upload. All later writes must stay there. The Worker makes 101 and 102 conditional puts to reach the last two tested names, or 5,253 for the full 102-write series. Ghost keeps searching beyond three digits. The Worker returns 409 after 1,000 occupied file names, while media and thumbnails retain the original 100 attempts. The higher bound is covered with a double. Hosted request budgets, large payload costs, multipart limits, image pairs, ranges and thumbnail cleanup remain open. No exception has been approved.
