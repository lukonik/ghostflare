# Editing a late web publication on a phone

[Phase 8.5 · #248 open](https://github.com/lukonik/ghostflare/issues/248) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 6, 11 and 26 · Requires #23 and #30.

**Maintainer decision pending.** While delivery is withheld, Ghost’s editor reports Published even though the article is private. After publication it still offers Unschedule and refuses an edit sent from the old revision. The Worker confirms publication before offering Unpublish and accepts a subsequent explicit edit. The [comparison](../../packages/parity/test/scheduling-mobile.test.ts) records both behaviors. Passing these checks leaves their differences open.

## Reproduce

Verify the [pin](../../docs/reference.md) and [workspace](../../docs/workspace.md). Use disposable local publications, UTC, touch input and a 390 × 844 viewport. Keep 28520–28521 free. Leave the owner’s first publication clean. In a separate visit on a fresh site, replace “Harbor crossing” with “Morning sailing” in the editor without saving. Schedule only the website, with the deadline twenty minutes after the next whole minute. Advance the publication and browser clocks separately. Withhold delivery at the deadline and 90 and 105 seconds later. Deliver once at +105 seconds, then advance the browser to +150 seconds.

```powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
pnpm build
try {
  foreach ($site in 'ghost', 'worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/scheduling-mobile.test.ts --mode changed -t "pending title: true"
    pnpm parity test/scheduling-mobile.test.ts
    pnpm parity test/scheduling-admin.test.ts test/scheduling-api.test.ts test/editorial-permissions.test.ts test/withdrawal.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

For the original Worker, copy the comparison alone into a disposable [cc1aa19](https://github.com/lukonik/ghostflare/commit/cc1aa19960a8768893ba8156a0a64803129cc4df) checkout and build it there. At +150 inspect status and actions before continuing to Update. The unmodified comparison stops at the missing transition. A separate diagnostic let the original scheduled form submit and inspected the stale response.

## Expected and observed

| Point in the visit | Ghost 6.85.0 | Worker after the correction |
| --- | --- | --- |
| 15 seconds early | Scheduled, Unschedule | Scheduled, Unschedule |
| Deadline, +90 and +105 before delivery | Published, Unschedule | Scheduled, Unschedule |
| Delivered at +105, tab still paused | Published, Unschedule | Scheduled, Unschedule |
| After the next check at +150 | Published, Unschedule | Published, Unpublish |
| Clean reload | Published, Unpublish | Published, Unpublish |
| Tap Update with pending text | 422, pending text retained, original public title | 200, pending title now public |

Before delivery both Admin reads showed the same scheduled revision. Anonymous permalink and keyed slug reads returned 404 and keyed browse returned zero records. Delivery published the original saved title and body at the chosen timestamp. The unsaved text stayed private until an explicit Update. The URL, record, timestamp and HTML were checked on fresh reads. Neither site showed a newsletter, an attached email or a new captured message. Ghost’s delivery reported one publication. Only the Worker fixture counted database rows directly. It found one published revision and no edition before Update, then one additional published revision for the explicit edit and still no edition.

The [Ghost status helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/post-status.ts#L120-L127) checks elapsed time. The [action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header-actions.tsx#L582) still reflects the scheduled record. The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L629-L637) refuses the stale scheduled PUT after publication. The error context was “Your post is already published, please reload your page.” See the [model test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/models/model-posts.test.js#L498-L518) and [editor tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/e2e/tests/admin/posts/scheduled-post-editing.test.ts).

The original Worker remained Scheduled with Unschedule at +150. The stale edit received 409 and the local text survived. The [editor](../../apps/worker/src/admin/editor/use-draft.ts) now retains the seven checks through +90 and allows up to eight more one minute apart while Admin reports the same scheduled revision. The nominal last check is +570. Network latency and browser throttling can delay it. A changed schedule or failed read cannot extend the check past +90. The existing save, transition, date, slug and content guards remain. No request automatically sends the pending title.

## Review and limits

The earlier two-tab probe intermittently disabled controls and a paused reload stalled. Architecture review identified editing leases and heartbeat timing as possible causes. The final fixture uses separate publications, waits for enabled controls, advances in three-second steps while allowing outstanding presence requests to finish and resumes before reload. An early diagnostic also consumed a response before inspecting it. The final checks read the response immediately.

Independent review added an immediate post-delivery observation and checked the Worker revision and edition counts after Update. The altered pending title failed on each target at the intended assertion. Both clean and edited restored cases passed on both sites. The adjacent scheduling, editorial permissions and withdrawal comparisons passed.

Visual review paired 14 states, excluding three original Worker controls. The screenshots showed the status and action differences above. After Update, Ghost offered Reload, Copy content and Retry. The Worker showed a saved post with Update disabled. Ghost’s feature image control and adjacent icon were absent on the Worker. In the integrated run 24 captures matched the reviewed set exactly. Four pending-edit Ghost captures showed a header avatar absent from the earlier images and the Worker. Independent reinspection confirmed the same actions, labels, title and body. The reason for the avatar variation is unknown. The Worker showed a footer divider, a darker disabled Update and slightly different type and header spacing. Static captures do not establish focus or navigation.

Keep the elapsed label, actions and post-confirmation edit policy open for a maintainer decision. Also keep a save between delivery and confirmation, stale 409 versus 422 precedence, concurrent edits, failed reads, the final cutoff, time zones outside UTC, daylight saving and sharing separate. No exception has been approved.
