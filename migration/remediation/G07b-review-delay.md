# A web schedule that expires during review

[Phase 8.5 · #289](https://github.com/lukonik/ghostflare/issues/289) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #264, #270, #273 and #285.

The [pinned editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/use-publish-flow.ts#L442-L601) rechecks the [minimum lead](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-options.ts#L595-L621) at confirmation. The [Worker review](../../apps/worker/src/admin/editor/publish.tsx) and [draft handler](../../apps/worker/src/admin/editor/use-draft.ts#L545-L556) also check before committing. This visit holds a draft in review before its first schedule request. [#248](https://github.com/lukonik/ghostflare/issues/248) instead observes an already scheduled post awaiting delivery.

## Expected and observed

The [desktop comparison](../../packages/parity/test/scheduling-delayed.test.ts) saves Pacific/Auckland on an isolated publication and opens the editor in a UTC browser. It verifies the saved setting after local device verification and independently enumerates UTC minutes for one unambiguous 11:35 in the publication. Each fresh review begins with 120 seconds left on the browser clock.

| Simulated time in review | Time left | Confirmation |
| --- | --- | --- |
| 105 seconds | 15 seconds | One web schedule request for the selected instant and current revision. |
| 121 seconds | One second past the selected time | No attempted write. The review stays open and explains how to choose another time. |

The browser clock moves while the server remains on real time, more than five days before the selected instant. The comparison intercepts writes after saving the draft. The guard allows same-origin presence messages and the intended schedule only. After permitting the schedule it aborts unrelated Owner and post count updates without counting them as post transitions. Both branches check guest refusal and no new mail.

In the future branch the PUT returns 200. The response and fresh read agree on the UTC instant. The scheduled item retains the title, body and slug with no attached email or newsletter. The Owner returns it to draft before teardown.

In the expired branch the message reads “The scheduled time has passed. Go back and choose a future date and time.” The draft stays unchanged, including its revision. Going back preserves the previous date and time. Choosing 12:05 returns to review with the new time and no warning. The comparison stops before confirming that correction.

## Reproduce

Use the [publication clock setup](G07b-publication-clock.md#reproduce), a fresh built Worker, isolated local mail and free ports 28582 and 28583. The two changed visits should fail on the copied UTC minute and the copied warning. Run the restored visits and the desktop and API controls on both targets.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/scheduling-delayed.test.ts --mode changed -t 'valid|expired'
    pnpm parity test/scheduling-delayed.test.ts -t 'valid|expired'
    pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts
    pnpm parity test/scheduling-api.test.ts test/publication-timezone.test.ts test/settings-api.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review tightened the guard, checked the draft after returning to settings and verified that the stored revision advances. The final attempt count now runs after the Owner restores the draft so a late duplicate during cleanup would fail the comparison. Both sites detected the extra minute and the changed warning. The restored visits, Auckland and UTC scheduling, rescheduling, cancellation, settings and controlled API checks passed on both sites.

Independent visual review checked ten private desktop captures at 1280 × 720. Both sites showed the same publication minute, corrected time, warning text and success copy. The Worker warning lacks the triangle icon, uses brighter red on a paler background and places the buttons about six pixels higher. The success dialog sits slightly lower and omits five sharing icons. Typography, spacing and background navigation also differ. A transient save notice on Ghost may depend on timing. The captures alone do not establish focus or the stored instant.

The delay is simulated in the browser. Keep elapsed wall-clock behavior, timers, an intervening save, the subsecond lead boundary, repeated and skipped hours, live timezone changes, mobile recovery, sharing and delivery separate.
