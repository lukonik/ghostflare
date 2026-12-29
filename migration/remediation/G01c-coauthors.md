# Compound author filters through the Content client

[Phase 8.5 · #299](https://github.com/lukonik/ghostflare/issues/299) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #22, #39, #41, #251, #258, #267, #276, #282 and #291.

**Two required slugs can identify different authors. An ID and a slug must identify the same author.** The [comparison](../../packages/parity/test/content-coauthors.test.ts) passes the [pinned builder’s](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts#L18-L37) quoted clauses to the unchanged Content client. The [post aliases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L50-L80) and [author relation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L355-L377) distinguish the first public byline from membership anywhere in the list. The [primary author unit case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/models/post.test.js#L187-L213) supplies the reference for that restriction.

## Results

The Owner publishes Bay with the Owner first and the writer second. Cove reverses that order. Two other articles each have a single author. All four share a tag. A matching draft and page and an article with a different tag must stay out.

| Required terms after the tag | Ascending result on both targets | Pages checked across both orders |
| --- | --- | --- |
| Owner slug and writer slug | Bay, Cove | 4 |
| Writer ID and writer slug | Bay, Cove, writer alone | 6 |
| Writer ID and Owner slug | Empty | 2 |
| Primary Owner and writer slug | Bay | 2 |
| Owner slug and writer excluded | Owner alone | 2 |

Ghost 6.85.0 and the Worker returned the exact projected IDs, slugs and pagination on each one-row page, including the empty intersection. Changing the second required author to either author admitted the Owner-only article. A control read verified those three articles and the original comparison then failed on all four pages. Both restored runs passed. Ordinary mode checks the first row of the table without a reference checkout.

## Repeated local queries

The [D1 fixture](../../packages/database/test/content-query.test.ts) saves the same relationships independently and checks them before tracing [the query](../../packages/database/src/content-query.ts). Each of two runs reproduced all sixteen traces. Every page used six statements including the Owner lookup. The peak was six bindings on the first page and seven on later pages. No HTML or Lexical body column was selected.

| Predicate | Total SQL bytes, ascending pages | Total SQL bytes, descending pages |
| --- | --- | --- |
| Both slugs | 4,952 / 4,988 | 4,956 / 4,992 |
| Writer ID and writer slug | 4,317 / 4,353 / 4,353 | 4,321 / 4,357 / 4,357 |
| Writer ID and Owner slug | 4,317 | 4,321 |
| Primary Owner with writer | 5,057 | 5,061 |
| Owner excluding writer | 4,972 | 4,976 |

## Reproduce

Use the [builder setup and preceding controls](G01c-tag-joins.md#reproduce), a built Worker and isolated mail. Leave ports 28367 and 28368 free. Use the read-only checkout for PARITY_GHOST_ROOT if it is outside the default location.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/content-coauthors.test.ts --mode changed-nql-coauthors
    pnpm parity test/content-coauthors.test.ts --mode nql
    pnpm parity test/content-coauthors.test.ts test/authors-api.test.ts
  }
  foreach ($run in 1,2) {
    pnpm --filter @ghostflare/database test test/content-query.test.ts --maxWorkers=1 --reporter=verbose --disableConsoleIntercept
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review covered the expression grouping, ordered author fixtures, changed query and local counts. The measurements cover generated SQL on local D1. Larger bylines, nonpublic authors, profile changes, deeper nesting and hosted limits remain separate. No runtime change.
