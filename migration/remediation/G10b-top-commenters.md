# Reported comments in staff rankings

[Phase 8.5 · #315](https://github.com/lukonik/ghostflare/issues/315) · 29 December 2026 · [G10b](../gaps.md#g10) · Stories 3, 14, 21, 23 and 26 · Requires #33, #36 and #37.

## Expected and observed

The [Ghost stats controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/stats.js) checks comment browsing permission. The [query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/stats/comments-analytics.ts#L289-L304) ranks members. The [pinned endpoint checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments-stats.test.ts) cover the report filter. The [Worker analytics handler](../../apps/worker/src/analytics/index.ts) lacks this route.

The [comparison](../../packages/parity/test/top-commenters.test.ts) uses two synthetic members, two visible parent comments and one report by the second member against the first. It verifies all six staff identities with independent sessions. Each actor makes two identical reads per period of `GET /ghost/api/admin/stats/comments/top-commenters/` with `filter=count.reports:>0` and UTC. The inclusive range comes from both creation dates. The empty period is 1–2 January 2020.

| Caller | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Owner, Administrator, Super Editor | 200 with one member in range, empty array outside | 404 in both periods |
| Editor, Author, Contributor | 403 NoPermissionError | 404 in both periods |
| Guest | 403 NoPermissionError | 403 NoPermissionError |

The successful Ghost response contained the first commenter’s ID, null name and avatar, exactly one comment and `meta.filters` true. Denials had one JSON error and no stats. Worker 404s had no content type or body. They establish neither staff permissions nor a zero count. All 28 reads per site repeated consistently after omitting per-request error IDs. The full before and after Admin comment rows and reports matched, including reporter identity and counts one and zero. The reporting backend was local.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned Ghost 6.85.0 reference](../../docs/reference.md) with the image already local and free loopback ports 28489–28491. Keep all synthetic data, logs, captures and credentials private. Run the altered modes individually and check the failure labels before restoring.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/top-commenters.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    pnpm parity $test --mode strict
    pnpm parity $test --mode changed
    pnpm parity $test --mode changed-access
    pnpm parity $test
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review checked the separate sessions, twelve strict staff differences and preserved report state. The missing endpoint leaves staff access unresolved. Strict mode exposes twelve Worker staff access differences across both periods. Changed mode raises the copied count to two on Ghost or changes the Worker 404 to 410. Changed access substitutes 200 for the guest’s empty-range refusal. Retain `comments-api` and the `limits publication and post web reports` case in `publication-analytics`. Larger rankings, ties, non-UTC ranges, hidden comments, other analytics and billing remain separate.

This comparison changes no runtime behavior and approves no exception.
