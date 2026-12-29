# Content API order with repeated slugs in a large list

[Phase 8.5 · #258](https://github.com/lukonik/ghostflare/issues/258) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #39, #41 and #251.

The [earlier builder check](G01c-builder.md) grouped two titles with a tag. This comparison asks the unchanged Content client for a list of posts in a specific order. A duplicate should keep its first position. Explicit slug ordering should take precedence.

Ghost [selects a default order](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/posts.js#L102-L106) from the first positive slug list. The [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/utils/slug-filter-order.ts) gives each slug a CASE branch with a bound value and position. The [D1 query](../../packages/database/src/content-query.ts) tests membership using a JSON array and orders by the first matching index. The [upstream client cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/api/content/posts.test.js#L261-L290) use a short list.

## Reproduce

Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Build the Worker and leave port 2398 free. The [client test](../../packages/parity/test/content-client.test.ts) uses the pinned string builder only in the explicit NQL modes. Run on disposable publications in order.

~~~powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_GHOST_ROOT -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/content-client.test.ts --mode changed-nql-list
    pnpm parity test/content-client.test.ts --mode changed-nql
    pnpm parity test/content-client.test.ts --mode nql
    pnpm parity test/content-client.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test test/content-query.test.ts --maxWorkers=1
~~~

## Expected and observed

For each of 99, 100, 101 and 243 entries the first page contained builder-cove and builder-near, followed by builder-bay on page two. A second occurrence of builder-cove came after builder-near. With explicit slug ascending the pages contained builder-bay and builder-cove, then builder-near. No draft, page, missing slug or post with the wrong tag appeared. Both responses projected only the saved ID, title and slug. The total stayed at three, with two pages, a limit of two and only the other page reachable.

An empty final value produced 400 BadRequestError, FILTER_SYNTAX and “Error parsing filter” in the client exception at all four sizes. Reversing the copied list of 101 changed the first page. The earlier altered grouping still changed the total.

## Local D1 measurements

The [database case](../../packages/database/test/content-query.test.ts) uses the exact wire filters on the first two-row page without HTML. Run it with the additional arguments `-t "quoted slug lists" --reporter=verbose --disableConsoleIntercept` to see each trace. It adds four tagged posts to the standard fixture. Only three appear in the list. The client comparison also checks a listed post with the wrong tag, a page and a draft.

| Entries | Filter characters | Bytes per bound JSON array |
| ---: | ---: | ---: |
| 99 | 1,319 | 1,292 |
| 100 | 1,332 | 1,305 |
| 101 | 1,345 | 1,318 |
| 243 | 3,327 | 3,300 |

The five prepared statements had the following sizes for every list. SQL length excludes the bound data.

| Order | SQL bytes by statement | Total SQL bytes | Peak bindings | Array copies by statement |
| --- | --- | ---: | ---: | --- |
| First occurrence | 728, 266, 892, 1,044, 868 | 3,798 | 6 | 2, 1, 2, 2, 2 |
| Slug ascending | 684, 266, 848, 1,000, 824 | 3,622 | 5 | 1, 1, 1, 1, 1 |

Independent review reproduced all four filters and byte counts. Review also identified a missing control. Both fixtures now include a published, correctly tagged post that appears in none of the lists. Ignoring list membership would raise the total to four.

The count needs no ordering copy. The post page and its three relation reads each use one additional JSON binding for automatic order. The measurement repeated without a change. Larger inputs, deeper filter groups and joins, long order expressions, full response sizes and hosted limits remain open.
