# Require several tags on the same post

[Phase 8.5 · #291](https://github.com/lukonik/ghostflare/issues/291) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #39, #41, #251, #258, #267, #276 and #282.

The [pinned builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts#L18-L37) quotes each slug and brackets each term. The [posts endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/posts-public.js#L49-L79) uses the [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L63-L89) and [filter plugin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/filtered-collection.ts#L107-L118). Each required tag can match a different row on the same post. A post with every required tag can still fail because of a single excluded tag.

## Expected and observed

The [unchanged Content client](../../packages/parity/test/content-client.test.ts) uses distinct sets of three and eight required tags. Each set has two complete matches with opposite tag orders, one post missing only each individual tag, a complete post with the excluded tag last, a matching draft and a matching page. The setup checks the saved slugs, membership order and status.

Both sites returned only bay then cove for ascending slug order and cove then bay for descending order, with the corresponding size prefix. The tag and tags.slug filters returned the same IDs and slugs. All sixteen pages per site had a limit of one, two pages and two total results. Page one linked only to page two and page two only to page one.

Omitting the last required equality on a copy admitted exactly the post missing that tag, in addition to the original two. All four combinations first checked the three returned IDs and slugs. The original two-result expectations then failed on all sixteen pages per site. Restoring the term recovered both matches.

## Local D1 measurements

The [independent database fixture](../../packages/database/test/content-query.test.ts) exercises the [relation predicates](../../packages/database/src/content-query.ts). Each read issued five statements, with all required and excluded tags bound separately. They included neither body columns nor literal fixture tags. The two runs and the two spellings agreed. The table sums UTF-8 SQL bytes across all five statements per read and excludes setup and bound values.

| Required tags | Peak bindings on pages 1 and 2 | Ascending page 1 | Ascending page 2 | Descending page 1 | Descending page 2 |
| --- | --- | ---: | ---: | ---: | ---: |
| 3 | 7 and 8 | 5342 | 5378 | 5346 | 5382 |
| 8 | 12 and 13 | 8617 | 8653 | 8621 | 8657 |

## Reproduce

Use the [metadata comparison setup](G01c-metadata.md#reproduce). The changed modes deliberately fail. The final two runs per site exercise the restored builder queries and ordinary client.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    foreach ($mode in 'changed-nql-joins','changed-nql-meta','changed-nql-order','changed-nql-relations','changed-nql-list','changed-nql','nql') {
      pnpm parity test/content-client.test.ts --mode $mode
    }
    pnpm parity test/content-client.test.ts
  }
  foreach ($run in 1,2) {
    pnpm --filter @ghostflare/database test test/content-query.test.ts --maxWorkers=1 --reporter=verbose --disableConsoleIntercept
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review checked tag membership, draft and page exclusion, the extra post on mutation, per-page assertions and repeated local costs. No implementation change. Larger thresholds, arbitrary nesting, other relationships, full bodies and hosted costs remain open.
