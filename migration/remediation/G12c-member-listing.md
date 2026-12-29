# Member status and email order in the Admin directory

[Phase 8.5 · #283](https://github.com/lukonik/ghostflare/issues/283) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 13, 23 and 26 · Requires #20, #21, #31, #32, #38, #39, #41, #57, #224, #266 and #275.

A staff member filtering the directory by status could previously get HTTP 400. Ordering by email could return the wrong reader on a given page. The [Admin handler](../../apps/worker/src/auth/audience.ts) now distinguishes standalone status from newsletter audience selection. The [repository](../../packages/database/src/members.ts) uses the same predicate for the page and count and orders both the selected page and the rows it returns.

See the pinned [members endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/members.js#L75-L95), [browse service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js#L839-L920), [repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js#L1193-L1195), [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/member.js#L618-L626), [output](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/members.js#L94-L168) and [Admin examples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/members.test.js#L1037-L1068).

## Expected and observed

Use four synthetic members in creation order C, B, A, D. Only A and B subscribe to the newsletter. Give B and D a local complimentary grant. A plain Ghost fixture accepted the edit but left the member free. The [test](../../packages/parity/test/admin-member-listing.test.ts) uses [#224](https://github.com/lukonik/ghostflare/issues/224)'s local complimentary fixture and checks each profile before starting.

| Query | Ascending email order | After revoking D |
| --- | --- | --- |
| All | A, B, C, D | Separate profile reads |
| status:free | A, C | A, C, D |
| status:comped | B, D | B |
| status:-free | B, D | B |
| status:paid | Empty | Outside this check |
| status:comped with uppercase search matching C and D | D | Empty |

Each query also ran in descending order with the exact reverse result, one reader per page and full totals and page links. Empty queries had one empty page. Unfiltered reads additionally checked two readers per page in each direction. Individual reads confirmed status, identity, subscription and newsletter choices. Comparing complete responses before and after each series showed no unintended write. No listing invalidated the cache. The anonymous request returned 403 with NoPermissionError.

The [original Worker](https://github.com/lukonik/ghostflare/commit/2e42c6f3db5eee05bc94765d238c5c7b286ccada) rejected all 28 filtered reads and returned six wrong rows on the eight unfiltered reads. The two-row check was added after this run. Both sites passed all forty reads after the correction. Changing one copied descending row and incrementing one copied filtered total failed separately. Restoring both passed.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [verified reference](../../docs/reference.md) with local ports 28283 and 28284 free. To reproduce the original 36 requests, copy only the test onto the original revision in a disposable checkout and omit the call with limit two. Build the Worker before the Worker run. The changed mode should fail twice on each site.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/admin-member-listing.test.ts --mode changed
    pnpm parity test/admin-member-listing.test.ts
    pnpm parity test/admin-newsletter-listing.test.ts test/admin-newsletter-counts.test.ts
    pnpm parity test/newsletter-directory.test.ts test/newsletter-roles.test.ts
    pnpm parity test/member.test.ts test/member-preferences.test.ts test/tier-admin.test.ts
  }
  pnpm --filter @ghostflare/database test --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Review added the two-row pages to expose a wrong order within a page. Independent review checked the permission guard, count predicate, newsletter scope and default order. It caught a response type mismatch in the denial assertion. The test now parses the declared text response. Grant writes and authorization remain unchanged. Actual paid accounts, other roles, additional filters, larger directories and delivery remain separate.
