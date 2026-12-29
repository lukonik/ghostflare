# An owner browsing active and archived newsletters

[Phase 8.5 · #266](https://github.com/lukonik/ghostflare/issues/266) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 13, 23 and 26 · Requires #20, #21, #38, #39, #41, #57, #112 and #257.

Owners can see archived newsletters in the directory. The member form needs only active choices. The [original Worker](https://github.com/lukonik/ghostflare/commit/dfa5b2a603791457daa229bed096b419bd5d3384) returned active rows by default and ignored requested fields, status and name ordering. The new comparison found 53 failed assertions on that build.

## Reproduce

Follow the [reference setup](../../docs/reference.md), install the frozen workspace and build the Worker. Leave port 28266 free. Use a local publication with delivery unconfigured. For the original result, copy the [comparison](../../packages/parity/test/admin-newsletter-listing.test.ts) onto a disposable export of the original revision and rebuild. The changed run deliberately fails twice within one test on each corrected target.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    pnpm parity test/admin-newsletter-listing.test.ts --mode changed
    pnpm parity test/admin-newsletter-listing.test.ts test/admin-user-listing.test.ts test/admin-tag-listing.test.ts
    pnpm parity test/newsletter-directory.test.ts test/content-newsletters.test.ts test/newsletter-limit.test.ts test/newsletter-roles.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

The [pinned endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/newsletters.js#L8-L23) accepts browse options. Compare the [model order](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/newsletter.js#L186-L195), [limit cap](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/max-limit-cap.ts) and [Admin API tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/newsletters.test.js). The fixture distinguishes sort order from binary name order with two active newsletters and one archive. The owner subscribes one reader to Anchor alone.

| Owner request | Ghost 6.85.0 and rebuilt Worker |
| --- | --- |
| Default browse | Ferry journal, Anchor and archived beacon. Page 1 of 1, total 3, limit 15. |
| Name ascending | Anchor, Ferry journal, beacon. Active returns the first two. Archived returns only beacon. Descending reverses each result. |
| Limit 1, pages 1 and 2 | One row per available page. The second archived page is empty with both links null. |
| Limit all or 101 | Effective limit 100, one page and no links. No delivery flag with sending unconfigured. |
| Fields | Exactly name, slug and status for the 24 ordered requests. Each also works alone in default order. |
| Unknown include | Same response as the initial read. Successful reads return 200 without cache invalidation. The directory and saved subscription are unchanged. |
| Guest requesting archives | 403 with NoPermissionError. |

The [Worker directory](../../apps/worker/src/auth/audience.ts) restricts visibility before applying options. Owners and administrators use the full directory. Other roles keep their existing active-only scope. The paired count include retains its separate permission check. The [repository](../../packages/database/src/members.ts) orders names with binary collation. The configured editor still receives its delivery capability.

## Independent review and limits

Independent review caught an archived switch in member detail after the directory changed. The [pinned member field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/detail/member-newsletters-field.tsx#L37-L46) requests up to 50 active rows. The [Worker form](../../apps/worker/src/admin/members.tsx) requests active rows in pages of 50. Both browsers showed exactly two switches, Anchor on and Ferry journal off. The archive was absent. The [editor](../../apps/worker/src/admin/editor/newsletter.ts) and [analytics](../../apps/worker/src/admin/analytics/newsletter-api.ts) also request active rows before paging.

The existing [member comparison](../../packages/parity/test/member-portal.test.ts) caught a regression when the cap hid newsletter 101. The pinned member field reads the first page only. The Worker previously showed later subscriptions and retains that behavior. The [shared reader](../../apps/worker/src/admin/newsletter-pages.ts) follows each next page for the member form, editor, analytics and [counted directory](../../apps/worker/src/admin/newsletter-directory.tsx), with the appropriate filters and cancellation. The Worker-only check now verifies 100 rows plus one, exact metadata on each page, 101 distinct IDs and the last saved switch. Independent review checked the four consumers and retained final assertion.

~~~powershell
try {
  $env:PARITY_WORKER = '1'
  pnpm parity test/member-portal.test.ts -t "Admin shows subscriptions past the first 100 newsletters"
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Both sites caught a reversed all response and an extra ID at 101 on copies. Restoring the comparison passed. Keep default sort ties, other large-directory cases, concurrent changes between pages, other roles and count combinations, arbitrary filters, unprojected schemas, writes and delivery behavior separate. No exception approved.
