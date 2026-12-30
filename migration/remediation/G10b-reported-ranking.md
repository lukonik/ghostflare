# Ranking members with reported comments

[Phase 8.5 · #328](https://github.com/lukonik/ghostflare/issues/328) · 30 December 2026 · [G10b](../gaps.md#g10) · Stories 3, 14, 21, 23 and 26 · Requires [#315](G10b-top-commenters.md) through #33, #36 and #37.

**The ranking now counts each reported comment once.** A second report on the same comment leaves the member’s total unchanged. The request uses `GET /ghost/api/admin/stats/comments/top-commenters/` with `filter=count.reports:>0` and UTC dates.

## What changed

The [Ghost controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/stats.js) checks permission to browse comments. The [ranking query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/stats/comments-analytics.ts) counts matching comments with a member and breaks ties by ascending member ID. The [endpoint tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments-stats.test.ts) cover the reported filter.

The [Worker](../../apps/worker/src/analytics/commenters.ts) checks the current staff role before parsing options or reading comments. The route runs before reporting provider setup. [D1](../../packages/database/src/analytics.ts) binds both dates and the limit. Its existence check on reports avoids multiplying a comment by its report count. The query excludes deleted comments and missing authors. It returns only member ID, nullable name and count. The private reference disables Gravatar, so the response adds a null avatar without looking up an email address.

## Expected and observed

On fresh publications the [original comparison](G10b-top-commenters.md) passed on Ghost 6.85.0 and reproduced twelve staff 404s on the unchanged Worker. The [updated comparison](../../packages/parity/test/top-commenters.test.ts) requires the same results in strict and normal runs.

| Caller | Range covering both comments | Empty range |
| --- | --- | --- |
| Owner, Administrator, Super Editor | 200 with the one reported commenter and count 1 | 200 with an empty array |
| Editor, Author, Contributor and guest | 403 NoPermissionError, no stats | 403 NoPermissionError, no stats |

Each of the 28 requests per site agreed with its counterpart after removing per-request error IDs. Successful responses included `meta.filters` set to true. The reported member had a null name and avatar. The second member’s unreported comment contributed nothing. Full Admin snapshots of comments and reports were unchanged. Separate local checks with personal staff tokens followed the same role split. The integration token received 403 on both sites.

The [database regression](../../packages/database/test/analytics.test.ts) covers three qualifying members, two reports on one comment, a hidden comment, a deleted comment, a missing author and an unreported comment. The counts were 2, 1 and 1 with the lower ID first in the tie. A limit of two retained the first two rows. A separate Ghost fixture produced the same ranking for 2–3 January 2020 UTC with reports submitted later. Both days included their first and last seconds. D1 also covered the millisecond before the start, the last included millisecond and midnight of the following day.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and local reporting fixture. Keep ports 28489–28491, 2422–2423, 2530–2531 and 2574–2576 free. For the original result run strict mode at [the previous handoff](https://github.com/lukonik/ghostflare/commit/ea869f633616a0f01acfcb86c7e4f7cc3fb29faf) on separate disposable publications. The two changed modes below should fail only the indicated comparison.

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
    pnpm parity test/comments-api.test.ts test/admin-tokens.test.ts
    pnpm parity test/publication-analytics.test.ts -t 'limits publication and post web reports'
  }
  pnpm --filter @ghostflare/database test test/analytics.test.ts
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Changing the Owner’s copied count to two failed only the included range. Giving the guest a copied 200 failed only the empty-range access check. Restored runs, comment moderation, both token controls and the selected reporting permission control passed on both sites.

## Review and limits

Independent review checked the access gates, duplicate parameters, exact filter, bound query, private response, default limit of 25, cap of 100 and inclusive 3,660-day maximum. The paired tests checked limits of 1, `all` and 1001 on the small fixture. Invalid, reversed, excessive and future dates and a zero limit returned 422. Filtering on a member email field gave 400 BadRequestError and no stats on both sites. Ghost explains the field restriction in the error context. The Worker returns null there.

The Worker rejects an omitted or different filter, duplicate parameters and non-UTC zones. Other valid filters, alternate avatar settings, broader error details, cache equivalence, large populations and the other statistics remain open. No external provider, billing operation or exception.
