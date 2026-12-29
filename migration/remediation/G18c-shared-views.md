# Saved views in Admin startup responses

[Phase 8.5 · #305](https://github.com/lukonik/ghostflare/issues/305) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249, #293 and #297.

The pinned [startup helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot.ts#L129-L166) declares saved views before resolving the settings response. Its [saved views store](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/shared-views.ts) splits the declaration between settings and segments. The [host store](../../packages/parity/host/shared-views.ts) keeps this state separate for each test.

## Expected and observed

The [six host comparisons](../../packages/parity/host/test/shared-views.test.ts) use a fixed clock and the existing [labs composition](G18c-boot-composition.md) with a 202 response. The pin and host agreed on the following results.

- A static declaration moves only member views with a string name and a nonempty string in the nested filter. Post and page views, empty filters, malformed entries and null stay in order in compact JSON. The three moved views keep their names and filters. Their slugs are `editors-pick`, `editors-pick-2` and `segment`. Their 24-character hexadecimal IDs end in 1, 2 and 3. Both timestamps match the fixed clock.
- Reading again returns a fresh list with the same segments. Removing a list element leaves the store intact. Projecting settings replaces the envelope, array and affected rows. Unrelated rows, labs and metadata keep their identity. The original response stays unchanged.
- Declaring a function makes no call. Each of two later resolutions in an empty store keeps the full mixed string and yields no segments. A function or missing value after a static declaration leaves that declaration intact.
- Only the first matching row declares a value. A non-string value leaves the current declaration alone. Reads replace all matching rows and insert none. Invalid JSON and non-array strings stay verbatim and clear segments without restarting the counter. The tenth allocated ID ends in `a`.
- A repeated name and filter retain the original segment, including two matches for the same previous entry. A changed filter receives ID 4 and `editors-pick-3` because dropped slugs are still reserved during that declaration. Reset clears the projection and restarts IDs. A separate store stays empty.

## Reproduce

Use the [fixture loading procedure](G18c-boot-responses.md#reproduce) for Ghost 6.85.0. Include the labs composition and the saved view module through segmentsResponse, before holdSegmentsList. In a fresh in-memory context set Date to 2026-04-03T06:00:00.000Z. Use the mixed settings array from the comparison. Declare each response before resolving it, project settings, read the segments twice and check references separately from JSON values. Repeat the same observations with the host store. No network transport is needed.

~~~powershell
try {
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    $env:GHOST_TEST_MACHINE_SHARE = '0'
    foreach ($mode in 'changed-static-projection','changed-deferred-segments') {
      pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
    }
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT,Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review compared both stores, including a replacement, invalid declarations and reset. Restoring the unsplit input in a copied setting and substituting an eager segment list for a deferred result each triggered the intended failure. Both limits detected all 24 earlier mutations separately. The restored runs passed 116 tests in nineteen files. Host discovery matched all expected paths and serial discovery found all 242 publication tests.

These comparisons use explicit settings. The pinned [default settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/fixtures/data/settings.ts#L88) include an empty saved views array that the existing host fixture omits. That default remains separate. These observations do not add to the upstream example count. Settings and segment writes, routing, held requests, actual filter semantics, persistence and browser rendering remain separate.
