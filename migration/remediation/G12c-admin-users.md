# An owner browsing Admin users

[Phase 8.5 · #257](https://github.com/lukonik/ghostflare/issues/257) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 9, 23 and 26 · Requires #18, #20, #22, #39, #41, #57, #65 and #250.

A staff directory client requesting only names and slugs received entire profiles from the original Worker. Descending name order did not change which user appeared on page one. The [comparison](../../packages/parity/test/admin-user-listing.test.ts) exercises the same Admin browse operation as the pinned [user tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/users.test.js#L50-L174).

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md), build the Worker and leave 28256 and the adjacent fixture ports free. The owner invites an Author through the local mailbox. Remove the starter content before creating one owner draft. Ghost's starter About page initially raised the count to two. Keep all credentials, mail and full profiles private.

~~~powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/admin-user-listing.test.ts --mode changed
    pnpm parity test/admin-user-listing.test.ts test/authors-api.test.ts test/editorial-permissions.test.ts
    pnpm parity test/admin-tag-listing.test.ts test/tags-api.test.ts test/listing-options.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

To reproduce the regression, add only the new comparison to a disposable export of [4df9c3a](https://github.com/lukonik/ghostflare/commit/4df9c3a9bc28abc782175be195a46ee52876e8c4) and build it. The first Worker run had 18 failed assertions. Eight projections returned extra fields, including three responses with the wrong descending order. A text limit fell back to 15 and nine invalid queries succeeded.

## Expected and observed

| Request | Ghost 6.85.0 and corrected Worker |
| --- | --- |
| Anonymous browse | 403 |
| Ascending and descending names, limit one | The Author then Owner, or the reverse. Two rows on two pages. Only the other page has a navigation link. |
| Name and slug with mixed case, spacing or repeated fields | Only the two requested keys, with matching saved values |
| Limits 101, all or nonnumeric text | Limit 100, two rows on one page |
| Role and post counts | Owner has one draft and Author zero. The Owner role filter selects only the Owner. Selecting ID and name keeps requested roles and drops computed counts. |
| Limit 1x, page −1 or order name! | 422 ValidationError with a matching field context |
| Object, mixed scalar and object, repeated explicit field index | 400 IncorrectUsageError. The single object needs a string or array. Both combinations require only strings. |
| Restricted order name, qualified name or a suffix in the second clause | 400 BadRequestError with the restricted-order context |

The [pinned endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/users.js#L134-L149) applies its [order guard](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/api-filter-utils.ts#L199-L262) before the model reads the page. The [Worker](../../apps/worker/src/auth/directory.ts) orders before applying the offset, then narrows the authorized profile. It keeps role inclusion separate from scalar projection. The initial and final full records, roles and counts agreed on each publication. Successful browses did not invalidate the cache.

## Review and limits

Independent review checked the shared [field validation](../../apps/worker/src/posts/listing.ts) and [restricted order predicate](../../packages/database/src/content-query.ts) against the previous tag and post paths. The cap is observable in metadata for two staff. A directory with 101 staff remains untested.

Changing the observed limit from 100 to 101 and reversing the descending pair produced two failures per site. The corrected comparisons retain the earlier [tag field checks](G12c-admin-tags.md). Individual reads, writes, other actors, filter validation, other order clauses, name ties, collations and further field combinations remain separate.
