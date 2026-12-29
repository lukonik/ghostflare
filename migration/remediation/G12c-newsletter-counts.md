# Newsletter counts for an owner

[Phase 8.5 · #275](https://github.com/lukonik/ghostflare/issues/275) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 13, 23 and 26 · Requires #20, #21, #38, #39, #41, #57, #112, #257 and #266.

The [Ghost model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/newsletter.js#L155-L183) counts every subscription in members. Only active_members excludes disabled addresses. The [response contract](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/admin/newsletters.ts#L46-L62) selects the named keys. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/newsletters.test.js#L107-L119) requests all three.

## Expected and observed

On each disposable site an owner adds four readers. One selects both active newsletters, one selects only the default and has email disabled, one selects only Anchor and one selects neither. Beacon is an empty archive. The [comparison](../../packages/parity/test/admin-newsletter-counts.test.ts) checks these results on both sites.

| Slug | members | active_members | posts |
| --- | ---: | ---: | ---: |
| default-newsletter | 2 | 1 | 0 |
| anchor | 2 | 2 | 0 |
| beacon | 0 | 0 | 0 |

- The Owner gets precisely the selected keys for each of three individual counts, three pairs and the full set. No include or an unknown include leaves count absent. With fields=slug each row contains only its slug, even when all counts are requested.
- With limit 1 the active filter returns default then Anchor. Archived returns Beacon then an empty page. The page numbers, totals, limits, next and previous links match, including a null previous link beyond the end.
- Anonymous access returns 403 and NoPermissionError. The successful reads omit cache invalidation, and the directory and all four subscription sets are unchanged.
- The [original Worker](https://github.com/lukonik/ghostflare/commit/ebacab2a571996a4f831f8b4828cf695e159c328) required both active_members and posts and omitted members. It failed six combinations and three nonempty filtered pages. The [directory handler](../../apps/worker/src/auth/audience.ts) now selects each key independently. The [database read](../../packages/database/src/members.ts) preserves the original default pair for existing callers.
- The changed run adds one to the default active total and inserts the extra members key on Anchor when only posts was requested. Both alterations failed independently on each target. The restored comparison matched.

## Reproduce

Verify the [reference checkout](../../docs/reference.md) and use the [listing setup](G12c-admin-newsletters.md#reproduce). Leave 28275 free. To reproduce the initial differences copy only the new comparison into a disposable export of the original revision and build it. Run packaged Ghost first, then a fresh Worker build. Use local fixtures without delivery.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    pnpm parity test/admin-newsletter-counts.test.ts --mode changed
    pnpm parity test/admin-newsletter-counts.test.ts test/admin-newsletter-listing.test.ts
    pnpm parity test/newsletter-directory.test.ts test/content-newsletters.test.ts test/newsletter-limit.test.ts test/newsletter-roles.test.ts
  }
  pnpm --filter @ghostflare/database test test/newsletters.test.ts --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review requested a direct check on the management boundary. The [role checks](../../packages/parity/test/newsletter-roles.test.ts) now request all counts with fields=slug,count for a Worker Author and Editor. Each sees only the slug. This preserves existing restrictions without inferring Ghost behavior for those roles. The [database controls](../../packages/database/test/newsletters.test.ts) retain nonzero scheduled and published examples, a posts-only projection and disabled versus total counts. Other fields, filters, role comparisons, writes, sending and large directories remain open.
