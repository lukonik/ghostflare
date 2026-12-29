# Nested primary tag and author filters

[Phase 8.5 · #267](https://github.com/lukonik/ghostflare/issues/267) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #39, #41, #251 and #258.

The [client comparison](../../packages/parity/test/content-client.test.ts) loads the pinned [allOf](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts#L33-L37) in the explicit NQL modes. The inner call joins an alternative to an author. The outer call adds the tag. The [pinned model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L50-L69) checks position and visibility for a primary tag. The [Worker repository](../../packages/database/src/content-query.ts) translates the relationship checks into SQL.

~~~text
(tag:query-fleet)+((primary_tag:weather,featured:true)+(author:test))
~~~

## Reproduce

Verify the [pin](../../docs/reference.md), install the frozen workspace and build the Worker. From the root with PARITY_TARGET unset, run the following on disposable sites. Each changed mode is expected to fail.

~~~powershell
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    foreach ($mode in 'changed-nql-relations','changed-nql-list','changed-nql','nql') {
      pnpm parity test/content-client.test.ts --mode $mode
    }
    pnpm parity test/content-client.test.ts
  }
  pnpm --filter @ghostflare/database test --maxWorkers=1 -t "nested primary tag" --reporter=verbose --disableConsoleIntercept
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

Four posts carry both tags and the author. On both targets, query-markers qualified through its first tag and query-opening through featured. The two other posts have Weather second and neither is featured. The client received only the stored ID, slug and featured flag, with two one-row pages. Ascending order returned markers first. Descending order returned opening first. Both missing-author and missing-tag returned zero rows and a single empty page.

Removing parentheses on a copy admitted markers without its author and opening without its tag. Both directions detected both errors. Restoring the filter passed, as did the ordinary client. The [earlier title](G01c-builder.md) and [slug list](G01c-slug-lists.md) controls still detected their alterations.

## Local D1 measurements

The [database fixture](../../packages/database/test/content-query.test.ts) verifies the saved slugs, visibility, tags, author and featured state before tracing. Each read used six statements in order, for the owner slug, page, count, tags, authors and tiers. The SQL sizes exclude bound values and fixture setup. The reads omit HTML.

| Slug order | Page | Bytes by statement | Total bytes | Peak bindings |
| --- | ---: | --- | ---: | ---: |
| Ascending | 1 | 65, 995, 577, 1,159, 1,311, 1,135 | 5,242 | 7 |
| Ascending | 2 | 65, 1,004, 577, 1,168, 1,320, 1,144 | 5,278 | 8 |
| Descending | 1 | 65, 996, 577, 1,160, 1,312, 1,136 | 5,246 | 7 |
| Descending | 2 | 65, 1,005, 577, 1,169, 1,321, 1,145 | 5,282 | 8 |

The two missing relations had the first-page costs for each direction. The eight traces repeated on fresh local D1. Other joins, deeper nesting, longer orders, full response sizes and hosted execution remain open.

Independent review checked the two distinct bypasses, both decoys, the ordinary client without the builder and the separation of fixture reads from the trace. The comparison required no production change.
