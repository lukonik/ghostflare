# Checking a selected web schedule at confirmation

[Phase 8.5 · #300](https://github.com/lukonik/ghostflare/issues/300) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #264, #270, #273, #285 and #289. The [#294 diagnostic](G07b-confirmation-lead.md) measured the original refusals.

## Expected and observed

Use an Owner’s private post, a UTC desktop and a Pacific/Auckland publication. The Owner changes the time in the picker to an exact minute, chooses web only and enters review two minutes before the target. The [browser comparison](../../packages/parity/test/scheduling-delayed.test.ts) measures the time left at the click itself. Each row uses a fresh draft. Only the browser clock changes.

| Lead at the click | Ghost 6.85.0 | Worker at [36883da](https://github.com/lukonik/ghostflare/commit/36883da534072906864ef1437476485901c6e0a9) | After correction |
| --- | --- | --- | --- |
| 5,000 ms | Scheduled | Scheduled | Scheduled |
| 4,999 ms | Scheduled | Refused | Scheduled |
| 4,500 ms | Scheduled | Refused | Scheduled |
| 4,001 ms | Scheduled | Refused | Scheduled |
| 4,000 ms | Refused | Refused | Refused |

[Ghost’s minimum](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-options.ts#L405-L411) adds five seconds and discards milliseconds. [Confirmation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/use-publish-flow.ts#L531-L596) accepts equality. With a target on the minute, 4,001 ms left gives a minimum equal to the target. At 4,000 ms the minimum falls one second later. The [Worker calculation](../../apps/worker/src/admin/editor/schedule.ts) leaves the selected instant intact.

[Confirmation](../../apps/worker/src/admin/editor/publish.tsx) and the [draft transition](../../apps/worker/src/admin/editor/use-draft.ts) each check the live minimum. The transition repeats the check after flushing. The date chooser and Continue retain the exact millisecond check, as do pages and newsletter sends. The existing exact-lead and earliest-fields tests remain in place.

The earlier [delayed review](G07b-review-delay.md) still schedules at fifteen seconds and refuses one second after the target. On success the request guard permits one scheduled write with the selected UTC instant and original revision. The response and fresh read agree on status, updated revision and contents without an attached delivery. The Owner restores the draft. On refusal no write is attempted. The full stored draft stays unchanged. Back retains the minute, and choosing a new one clears the warning in review. Guests get 404 and the local mailbox stays unchanged through cleanup.

## Reproduce

Use [the diagnostic revision and setup](G07b-confirmation-lead.md#reproduce) to see the original three strict failures. For the correction use the local reference first and a fresh Worker build second. Run on the current revision with free fixture ports and synthetic accounts only.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/scheduling-delayed.test.ts --mode changed-lead -t 5000
    pnpm parity test/scheduling-delayed.test.ts --mode changed -t 'valid|expired'
    pnpm parity test/scheduling-delayed.test.ts --mode strict
    pnpm parity test/scheduling-delayed.test.ts
    pnpm parity test/scheduling-auckland.test.ts --mode changed
    pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts
    pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts
    pnpm parity test/scheduling-api.test.ts test/editorial-permissions.test.ts
  }
  pnpm --filter @ghostflare/worker exec vitest run test/schedule.test.ts --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The altered click lead, delayed target, warning and Auckland minutes failed as expected. All seven visits on each target passed with the strict option and by default. The [clock tests](../../apps/worker/test/schedule.test.ts) check both Auckland offsets, invalid input and a moving clock. Starting at 4,500 ms, the next check still allows 4,001 ms and refuses 4,000 ms.

## Review and limits

Independent review checked the confirmation, picker and transition branches against the pin. In a separate in-memory probe, changing the time at each of the three reads stopped the transition before a write. Simulated saves checked the latest revision, exact target, duplicate suppression, failed save, pending upload, invalid authors and changed status. The probe used a stubbed flush. It did not wait for a real browser save.

Independent visual review covered all sixteen desktop pairs. The visible dates and content agreed across seven reviews, five successes, two warnings and two returns to review. The Worker has a narrower heading and a wider Back button. Its warning omits the triangle, uses paler pink and places the buttons about six pixels higher. Its success dialog sits lower and omits five sharing icons. Navigation and transient saved messages differed behind the dialog. Two initially loading backgrounds showed the Posts screen on the integrated rerun. The reviewer rechecked all five success pairs and confirmed the foreground differences. The stills do not establish keyboard focus or the time of a write.

Keep default seconds, late choices, real waits during pending saves, delivery, live zone changes, mobile layout, skipped and repeated hours and [#248](https://github.com/lukonik/ghostflare/issues/248) separate. No change to the server clock, API or publication policy.
