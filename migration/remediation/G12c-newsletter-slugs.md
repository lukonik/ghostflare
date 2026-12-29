# Filtering the member directory by newsletter slug

[Phase 8.5 · #303](https://github.com/lukonik/ghostflare/issues/303) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 13, 23 and 26 · Requires #20, #21, #31, #32, #38, #39, #41, #57, #224, #266, #275, #283, #290 and #298.

Ghost [serializes the newsletter slug with the delivery state](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/newsletter-filter-fields.ts#L21-L48). Its [member model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/member.js#L221-L227) uses the newsletter association. The [upstream comparison](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/members-filter-matrix.test.ts#L271-L283) checks both forms for one newsletter. This extends the [six global choices](G12c-member-subscriptions.md) to two named lists.

## Expected and observed

A selects both active lists, B only Anchor and C neither. D selects the default newsletter and E neither, with email disabled for both D and E. Only A, C and D match the uppercase search COVE. A reader whose address is disabled appears as unsubscribed even when the association is present.

| Filter | Ascending email | With search |
| --- | --- | --- |
| `(newsletters.slug:'default-newsletter'+email_disabled:0)` | A | A |
| `(newsletters.slug:-'default-newsletter',email_disabled:1)` | B, C, D, E | C, D |
| `(newsletters.slug:'anchor'+email_disabled:0)` | A, B | A |
| `(newsletters.slug:-'anchor',email_disabled:1)` | C, D, E | C, D |

The original Worker returned 400 on all 32 new Owner requests. The [directory parser](../../apps/worker/src/auth/audience.ts) now recognizes the two grouped forms with quoted slugs consisting of letters, numbers, underscores or hyphens. The [D1 query](../../packages/database/src/members.ts) binds the slug in an existence check. The positive choice also requires enabled delivery. The negative choice negates the whole condition. Counts and pages use the same predicate. The global subscriber check still uses active newsletters. Delivery selection is unchanged.

The [directory comparison](../../packages/parity/test/admin-member-subscriptions.test.ts) checks all 32 named Owner pages with both email orders at one row per page. IDs, addresses, subscribed flags, list IDs, delivery suppression, totals and both links agreed. Guests received 403 for all four filters. Full profiles stayed unchanged and the reads returned no cache invalidation header.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), the [pinned reference](../../docs/reference.md) and free port 28298. For the initial result run the extended comparison over a separate build of [6db67e9](https://github.com/lukonik/ghostflare/commit/6db67e9b0a5973f8512e7cd1494db0f3a1ddf7fb). Build again after correction.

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

The changed run replaces the first searched default exclusion with A and increases the searched Anchor inclusion total. Both sites detected these changes and the two previous global mutations. Restore all four and retain [the earlier controls](G12c-member-subscriptions.md#reproduce) with local transport.

## Review and limits

Independent review covered both forms, disabled addresses and the separation between directory and delivery filters. The [database controls](../../packages/database/test/newsletters.test.ts) check both newsletter choices and the existing global checks after archival. The Worker rejected a repeated filter and both mismatched combinations with 400.

The [local delivery control](../../packages/parity/test/newsletter-delivery.test.ts#L331-L361) twice read “Email submitted” before the recipient count after reload. The unchanged group then passed. The [label can come from the post](../../apps/worker/src/admin/editor/newsletter-delivery.tsx#L54-L84) while the count requires a separate status response. The check now waits for the progress line before checking both the exact label and the original recipient count. Replacing the observed two processed recipients with one in memory still failed the count assertion. The restored test passed alone and in the selected group. The change affects only the test.

Archived newsletters, additional expressions, role combinations, the Admin interface and actual delivery remain separate.
