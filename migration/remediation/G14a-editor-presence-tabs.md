# Two editor tab identities and one draft

[Phase 8.5 · #325](https://github.com/lukonik/ghostflare/issues/325) · 29 December 2026 · [G14a](../gaps.md#g14) · Stories 6, 7 and 26 · Requires #9 and #41.

**The Worker rejects a stale save but does not expose the measured presence API.** The [comparison](../../packages/parity/test/editor-presence-tabs.test.ts) uses one authenticated Owner, two distinct tab IDs and the same saved post draft through the Admin API.

## Expected and observed

Ghost 6.85.0 advertised all three ordinary flags for polling, indicators and leases. The [staff endpoints](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/presence.js) dispatch to the [presence service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/editor-presence/editor-presence-service.ts). The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/presence.test.js) distinguish the caller's tab from another tab belonging to the same staff member.

| Request in order | Ghost holder | Ghost response |
| --- | --- | --- |
| A holds | A | 200, mine true |
| B holds | A | 200, mine false |
| B takes | B | 200, mine true |
| A holds again | B | 200, mine false |
| A leaves | B, confirmed by the next poll | Empty 204 |
| A watches | B | 200, mine false |
| B renews | B | 200, mine true |
| B watches | None | 200, null lease |
| A holds again | A | 200, mine true |
| A and B leave during cleanup | No subsequent poll | Empty 204 each |

Every nonempty lease identified the same Owner. The tab's `mine` value distinguished the holder. Each successful poll showed no other active staff and a positive, nondecreasing integer server time. The [Worker configuration](../../apps/worker/src/analytics/index.ts) omitted the three flags. The [router](../../apps/worker/src/worker.ts) returned empty 404 responses to all eight polls and three leaves. There was no holder, time or renewal result to compare. Missing flags do not establish a disabled mode.

Two initial draft reads shared a revision. After B displaced A, the test crossed the reference timestamp's one-second boundary and saved a new title without a lease token. Ghost accepted it with 200. After A reacquired, a different title sent with the stale revision received 409 and `UPDATE_COLLISION`. A fresh read kept the winning title and advanced revision. The [Worker draft route](../../apps/worker/src/posts/admin.ts) gave the same write and read results independently of its missing presence API. Only the tested Ghost sequence demonstrates advisory behavior.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), ordinary flags and disposable publications on free loopback ports 28625–28626, 2532–2533 and 2375. Keep credentials, identifiers and logs private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    if ($site -eq 'worker') { pnpm build }
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    $test = 'test/editor-presence-tabs.test.ts'
    pnpm parity $test --mode strict
    foreach ($mode in 'changed-mine','changed-holder','changed-title') {
      pnpm parity $test --mode $mode
    }
    pnpm parity $test
    pnpm parity test/admin-client-errors.test.ts test/draft.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Strict comparison exposed twelve Worker differences, one grouped flag check and eleven response statuses. The restored diagnostic checks the measured absences. Independent review checked both cleanup attempts and the separate collision control. Changing A's displaced ownership or the holder after A left failed one check each on Ghost. On the Worker those modes changed just the corresponding 404 observation. Substituting the stale title in a copied final read failed independently on both sites. Restored and adjacent controls passed.

No runtime change, storage decision or exception. Real browser coordination, other users, disabled mode, expiry, simultaneous acquisition, distributed stores and D1 costs remain open.
