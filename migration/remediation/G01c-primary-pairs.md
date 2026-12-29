# Primary tags paired with primary authors

[Phase 8.5 · #304](https://github.com/lukonik/ghostflare/issues/304) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #22, #39, #41, #251, #258, #267, #276, #282, #291 and #299.

The earlier [nested comparison](G01c-relations.md) used ordinary author membership. The [coauthor comparison](G01c-coauthors.md) varied byline order under one tag. Here the [Content client](../../packages/parity/test/content-primary-pairs.test.ts) varies both orders. It uses the pinned [allOf and escapeNqlString](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts#L18-L37) to build both branches, joins them with a comma and applies the shared condition to the result.

~~~text
(tag:'voyage')+((primary_tag:'inlet')+(primary_author:'test'),(primary_tag:'reef')+(primary_author:'maya-torres'))
~~~

## Expected and observed

Each public post has both authors and both tags with voyage last. Check the saved order before browsing. Ghost’s [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L50-L80) and the [D1 query](../../packages/database/src/content-query.ts) apply the position constraints separately.

| Slug | First tag | First author | Original | Broaden second author |
| --- | --- | --- | --- | --- |
| pair-bay | inlet | Owner | Yes | Yes |
| pair-cape | inlet | Invited author | No | No |
| pair-cove | reef | Invited author | Yes | Yes |
| pair-dock | reef | Owner | No | Yes |

The outer tag alone selects all four. The paired filter selects bay then cove in ascending slug order and the reverse in descending order. Both publications returned the exact IDs, slugs, total, page count and adjacent links at one post per page. A matching post from each branch without voyage, a matching draft and a page stay out.

Changing the second branch to ordinary author membership admits dock because the invited author is second on its byline. Both clients verified three matches before the original two-row expectation failed on all four pages. The restored builder and the ordinary literal filter agreed.

## Local D1

The [independent database fixture](../../packages/database/test/content-query.test.ts) reproduced the projected rows twice. Each page used six statements including the Owner lookup. The first page used up to eight bindings, the second nine. SQL text totaled 7,017 and 7,053 bytes in ascending order and 7,021 and 7,057 bytes in descending order. The statements bound the filter values and omitted the HTML and Lexical columns.

## Reproduce

Use a frozen [workspace](../../docs/workspace.md), the [pinned reference](../../docs/reference.md), a fresh Worker build and free ports 28369 and 28370. The changed mode must fail before restoration.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/content-primary-pairs.test.ts --mode changed-nql-primary-pairs
    pnpm parity test/content-primary-pairs.test.ts --mode nql
    pnpm parity test/content-primary-pairs.test.ts
  }
  foreach ($run in 1,2) {
    pnpm --filter @ghostflare/database test test/content-query.test.ts --maxWorkers=1 --reporter=verbose --disableConsoleIntercept
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Retain the [coauthor and earlier query checks](G01c-coauthors.md#reproduce).

## Review and limits

Independent review checked the grouping, saved tag and author positions, changed query and local measurements.

No runtime change. Larger bylines, deeper nesting, nonpublic authors, other relationship fields and hosted costs remain separate.
