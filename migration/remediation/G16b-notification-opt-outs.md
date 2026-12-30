# One-click notification choices with two newsletters

[Phase 8.5 · #320](https://github.com/lukonik/ghostflare/issues/320) · 29 December 2026 · [G16b](../gaps.md#g16) · Stories 13, 17, 20, 21 and 26 · Requires #31 and #34.

**Opting out of either notification category left both newsletters active.** The signed view, member account, Owner directory and Owner detail agreed after each request on Ghost 6.85.0 and the Worker.

## Comparison

The [pinned browser-facing tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L449-L507) exercise the two category selectors. The [unsubscribe controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/routing/controllers/unsubscribe.js) redirects a GET and handles one-click POSTs. The [Worker route](../../apps/worker/src/members/preferences.ts) uses the [member repository](../../packages/database/src/members.ts).

The [paired visit](../../packages/parity/test/member-preferences.test.ts) signs up one free member. Before each category, use the anonymous signed preferences endpoint to select two active newsletters and enable both flags. Use a separate guest to send the requests without following redirects.

| Request | Both publications | Comments and announcements |
| --- | --- | --- |
| GET with one category | 302 to the publication home with the unsubscribe action, matching member, key and category | Both on |
| POST with no key, then with a different key | Empty 400 each time | Both on |
| POST with `comments=1` twice | Empty 201 each time | Off, on |
| Restore both flags and repeat with `updatesandannouncements=1` | Empty 201 each time | On, off |

Only query order was normalized. Each observation checked the same member, both selected lists, subscription status and the Owner session. Neither the guest nor the Owner acquired a member session. The guest and reader were refused staff access.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [local reference](../../docs/reference.md). Use disposable publications, synthetic data and captured mail. Leave ports 2372–2373, 2416–2419 and 28372–28373 free. Keep keys, URLs, identifiers and logs private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    if ($site -eq 'worker') { pnpm build }
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/member-preferences.test.ts
    foreach ($mode in 'changed-notification','changed-newsletter') {
      pnpm parity test/member-preferences.test.ts --mode $mode -t 'Signed one-click'
    }
    pnpm parity test/member-preferences.test.ts test/member-portal.test.ts test/member.test.ts test/editorial-permissions.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review checked the separate sessions, all four projections and mutation scope. On both publications, re-enabling the copied flag failed only the two first-POST signed flag assertions. Dropping a copied newsletter failed only the corresponding list checks. Both categories passed after restoration. Existing partial and full newsletter removal, Portal, member and editorial permission checks passed where applicable.

This comparison changes no runtime behavior. Mixed selectors, ambiguous consent, account switches and actual notification delivery remain open. No exception.
