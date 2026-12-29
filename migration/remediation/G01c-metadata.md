# Filtering Content posts by metadata title

[Phase 8.5 · #282](https://github.com/lukonik/ghostflare/issues/282) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #39, #41, #251, #258, #267 and #276.

The [string builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts#L18-L37) escapes the quoted title and combines it with a tag. See its [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/test/index.test.ts#L8-L42). The [pinned post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L355-L377) recognizes the [optional relation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L743-L754). The [D1 query](../../packages/database/src/content-query.ts) stores the supported fields on the post and retains missing values on negation.

## Expected and observed

The [unchanged client comparison](../../packages/parity/test/content-client.test.ts) uses a title with an apostrophe, double quotes, a comma, a colon and a plus sign. The selected tag has two matching posts, a decoy whose ordinary title matches and a post with no metadata. A temporary constraint on the disposable Ghost database confirms that the last post has no related row. A null API field alone would not establish this. The user-facing assertion uses the returned IDs, slugs and complete pagination.

| Filter on either meta_title or posts_meta.meta_title | Slug ascending, pages 1 then 2 | Slug descending, pages 1 then 2 |
| --- | --- | --- |
| Equals the escaped title | meta-anchorage, meta-bay | meta-bay, meta-anchorage |
| Excludes that title | meta-cove, meta-empty | meta-empty, meta-cove |

Both sites matched all sixteen pages. Each returned one result with two total, next 2 on page one and previous 1 on page two. The draft, page and other tag never appeared. Substituting the ordinary title in a copy selected only the decoy on equality and three posts on negation. Restoration passed.

## Local D1 measurements

The [independent fixture](../../packages/database/test/content-query.test.ts) used the builder's wire form with the same seven rows. Both spellings and repeated runs agreed. Each read made five statements for the page, count and related reads. Peak bindings were five on page one and six on page two. The title and tag were bound separately. No body was selected. The table sums UTF-8 SQL bytes across the five statements, excluding setup and bound data.

| Predicate | Ascending page 1 | Ascending page 2 | Descending page 1 | Descending page 2 |
| --- | ---: | ---: | ---: | ---: |
| Equality | 3492 | 3528 | 3496 | 3532 |
| Negation | 3632 | 3668 | 3636 | 3672 |

## Reproduce

Follow the [nested filter setup](G01c-relations.md#reproduce) with the verified checkout, frozen dependencies and built Worker. The dedicated modes load the original builder outside the application. Each changed mode should fail at the intended difference. Only disposable Ghost uses the temporary relation check.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    foreach ($mode in 'changed-nql-meta','changed-nql-order','changed-nql-relations','changed-nql-list','changed-nql','nql') {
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

Independent review checked the absent relation, distinct ordinary title, exclusions, filter change and D1 measurements. No production changes. Other aliases, joins, nesting, larger expressions, full bodies and hosted costs remain separate.
