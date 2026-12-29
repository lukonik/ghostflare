# View site and browser history from Posts

[Phase 8.5 · #313](https://github.com/lukonik/ghostflare/issues/313) · 29 December 2026 · [G15a](../gaps.md#g15) · Stories 6, 15 and 26 · Requires #9, #30 and #43.

**Ghost opens the homepage inside Admin. The Worker opens another tab.** The first Back action in the original tab therefore goes to a different screen.

## Comparison

The [pinned sidebar test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/layout/sidebar.acceptance.test.tsx#L136-L146) follows the main [View site link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/layout/app-sidebar/nav-main.tsx). Ghost has a separate external action. Its [Site preview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/view-site/view-site.tsx#L16-L56) embeds the homepage with a numeric version, `admin=1` and `admin_toolbar=0`. The [Worker link](../../apps/worker/src/admin/navigation.tsx#L97-L105) targets the public origin in another tab.

The [browser comparison](../../packages/parity/test/admin-site-history.test.ts) uses a fresh Owner, a published synthetic headline and a controlled visit to Tags, then Posts. The link is visible on desktop. At phone width the Owner first opens Toggle Sidebar. Click the link once. Run both history actions in the original Admin tab.

| Action | Ghost original tab | Worker original tab | Additional Worker tab |
| --- | --- | --- | --- |
| View site | Site preview at `#/site`, drawer closed | Posts at `#/posts`, phone drawer still open | Homepage |
| Back | Posts at `#/posts` | Tags at `#/tags`, drawer closed | Homepage |
| Forward | Site preview at `#/site` | Posts at `#/posts`, drawer closed | Homepage |

Both public surfaces show the expected headline. The test observes the page created by the click and resizes it to match Admin before comparison. It supplies no extra tab or fallback navigation. Ghost has only one tab throughout. At desktop width the active element in Admin stays on each site’s own link. On the phone Ghost has body focus. Worker Admin starts on the link after the click and moves to Toggle Sidebar on both history visits. The original page stays at the top with no observed inner scroll offset. This short fixture cannot test restoration of a previously scrolled list.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and a local OpenSSL executable on PATH. Use disposable loopback TLS with free ports 28613 and 28614. Keep ports 2405, 2496 and 2497 free for adjacent checks. Keep browser logs, addresses, credentials, certificates and images private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    $test = 'test/admin-site-history.test.ts'
    if ($site -eq 'worker') {
      pnpm build
      pnpm parity $test --mode site-history
    }
    pnpm parity $test --mode changed-tabs
    pnpm parity $test --mode changed-history
    pnpm parity $test
    pnpm parity test/admin-interactions.test.ts test/private-preview.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The site-history mode compares the observed navigation with the Ghost destinations, tab list, drawer, preview, focus and Posts state. The two altered runs independently add one to the copied tab count and replace the copied Back route. Each should fail only its own observation at both widths. The normal run restores the measured result.

## Review and limits

Independent code review checked the exact link, page listener, observed URLs, preview content, focus, history and cleanup. Current-link labels are logged only. This comparison does not verify all active styling. Independent visual review checked 26 private views at 1280 × 800 and 390 × 844, including six Worker tab captures without a Ghost tab counterpart. Ghost has no second tab and the Worker has no preview frame. The Worker link sits about 90 pixels higher and uses a globe icon. Its phone layout shows three bottom controls where Ghost shows four. The Ghost phone frame clips the byline at its lower edge. The public cover was unavailable in the fixture and Ghost had a broken Admin site icon. Stills cannot prove focus, tab creation or navigation order.

Keep the navigation difference open. This diagnostic excludes other roles, the external icon, onboarding, dashboard, cover rendering, long lists, initial popup size and wider theme layout. No runtime change or exception.
