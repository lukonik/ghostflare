# Admin membership filters for newsletter choice and disabled email

[Phase 8.5 · #298](https://github.com/lukonik/ghostflare/issues/298) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 13, 23 and 26 · Requires #20, #21, #31, #32, #38, #39, #41, #57, #224, #266, #275, #283 and #290.

A reader can keep a newsletter selection while delivery is disabled. The pinned [Admin serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/member-value-semantics.ts#L12-L44) treats disabled readers as a separate group. They match both exclusions. Ghost [tests for an active newsletter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/member.js#L18-L35) when interpreting the subscribed term. The [upstream member cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/members-filter-matrix.test.ts#L253-L268) include a disabled recipient and the negative form of subscribed.

The [original Worker](https://github.com/lukonik/ghostflare/commit/7550694160d0ea8748a81a6daaf5d4dd7a8868ba) returned 400 on every one of the 48 Owner listings. The [directory parser](../../apps/worker/src/auth/audience.ts) now recognizes the six exact grouped forms after checking permission. The [D1 query](../../packages/database/src/members.ts) applies the same test to counts and page rows. It checks for the existence of an active association, so a reader on two lists appears only once. Negation applies to the entire positive condition. The separate newsletter recipient parser is unchanged.

## Expected and observed

The [Admin comparison](../../packages/parity/test/admin-member-subscriptions.test.ts) creates two active newsletters and five readers. A chooses both, B only the second and C neither. D has the first newsletter with delivery disabled. E has delivery disabled without any selection. Only A, C and D have addresses matching the uppercase search COVE.

| Filter sent | Ascending email | With search |
| --- | --- | --- |
| `(subscribed:true+email_disabled:0)` | A, B | A |
| `(subscribed:false,email_disabled:1)` | C, D, E | C, D |
| `(subscribed:false+email_disabled:0)` | C | C |
| `(subscribed:true,email_disabled:1)` | A, B, D, E | A, D |
| `(email_disabled:1)` | D, E | D |
| `(email_disabled:0)` | A, B, C | A, C |

Both targets matched the table and reverse order on one-row pages. The tests compare IDs, addresses, subscribed values, newsletter IDs, suppression state, total, page count and both links. All six guest requests received 403. The Owner reads returned no cache invalidation header and the full profiles were unchanged. An [independent database check](../../packages/database/test/newsletters.test.ts) archives one list. A reader associated only with that list then matches unsubscribed. A reader still on an active list counts once.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [local Ghost setup](../../docs/reference.md) with port 28298 free. Build the Worker first. For the initial 400 responses, run just the new comparison against a build of the original revision in an isolated checkout.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/admin-member-subscriptions.test.ts --mode changed
    pnpm parity test/admin-member-subscriptions.test.ts
    pnpm parity test/admin-member-listing.test.ts test/admin-newsletter-counts.test.ts test/admin-newsletter-listing.test.ts
  }
  pnpm --filter @ghostflare/database test test/newsletters.test.ts --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The altered run replaces the first searched is-not-subscribed result and increases the searched disabled total separately. Both sites rejected both observations and passed after restoration. Retain the [status, roles and newsletter comparisons](G12c-member-exclusions.md#reproduce) with isolated transport.

## Review and limits

Independent review covered the directory guard, exact syntax, active association test, negative conditions and search. No change to newsletter selection for delivery. The comparison exercises the API as Owner and guest. Keep individual newsletter slugs, other compound filters, additional roles, Admin screens and actual delivery separate.
