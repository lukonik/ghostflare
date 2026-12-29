# Repeated order terms on Content posts

[Phase 8.5 · #276](https://github.com/lukonik/ghostflare/issues/276) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #39, #41, #251, #258 and #267.

The [pinned builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts#L33-L37) joins a quoted slug list and tag. The [input serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/posts.js#L102-L122) handles default ordering and the [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/crud.js#L141-L156) applies explicit order. See also the [Content examples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/api/content/posts.test.js#L257-L290).

## Expected and observed

The [client comparison](../../packages/parity/test/content-client.test.ts) passes the built filter through the installed, unchanged Content client. Request 14, 15 or 16 copies of featured asc followed by slug asc or slug desc. Keep two results per page, projecting the saved ID, slug and featured flag.

| Final key | Page 1 | Page 2 |
| --- | --- | --- |
| slug asc | builder-bay, builder-cove | builder-near, builder-aboard |
| slug desc | builder-near, builder-cove | builder-bay, builder-aboard |

Only builder-aboard is featured. The wrong tag, draft, page and unlisted post stay out. Each query finds four posts over two pages. The first page points to page two with no previous page, and the second points back with no next page.

Ghost accepted all twelve page reads. The [original Worker](https://github.com/lukonik/ghostflare/commit/ebacab2a571996a4f831f8b4828cf695e159c328) returned HTTP 400 with seventeen terms. The [query change](../../packages/database/src/content-query.ts) retains the first position and last valid direction of each key for Content posts. Redundant keys cannot break ties. The rebuilt Worker matches Ghost. Reversing just the last key on a copy failed all twelve comparisons on each target.

## Local D1 measurements

An [independent fixture](../../packages/database/test/content-query.test.ts) binds the slug array as JSON and the tag separately. It checks the projected page, count and three relation reads. The table gives UTF-8 bytes of the five SQL statements in trace order. Two runs on fresh data gave the same values for all three term counts. Setup, bound values and post bodies are excluded.

| Slug direction | Page | Peak bindings | SQL bytes | Sum |
| --- | ---: | ---: | --- | ---: |
| Ascending | 1 | 5 | 706, 266, 870, 1022, 846 | 3710 |
| Ascending | 2 | 6 | 715, 266, 879, 1031, 855 | 3746 |
| Descending | 1 | 5 | 707, 266, 871, 1023, 847 | 3714 |
| Descending | 2 | 6 | 716, 266, 880, 1032, 856 | 3750 |

## Reproduce

Use the [nested filter setup](G01c-relations.md#reproduce). For the initial failure copy only the updated client comparison onto a disposable export of the original revision and build the Worker. Run with the pinned checkout, disposable Ghost and a fresh local Worker build. Each changed mode should fail at its own observation.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    foreach ($mode in 'changed-nql-order','changed-nql-relations','changed-nql-list','changed-nql','nql') {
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

The first correction retained the earliest direction too. A separate probe disproved that assumption. Ghost sorted the featured post first for featured asc followed by featured desc and slug asc. Both targets now agree on four checks for opposite directions, with the slug either between the two terms or after them. Independent review checked restricted columns, the 1024-character guard, the sixteen distinct key limit and unchanged handling of other listing callers. Longer expressions, other joins, deeper nesting, full bodies and hosted costs remain open.
