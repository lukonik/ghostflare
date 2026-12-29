# Scheduling across an Auckland clock change

[Phase 8.5 · #273](https://github.com/lukonik/ghostflare/issues/273) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #264 and #270.

The [follow-up correction](G07b-publication-clock.md) resolved both instants and made this comparison mandatory on the Worker. The results and commands below describe the [original diagnostic revision](https://github.com/lukonik/ghostflare/commit/7987f9c2e6cc0583b34b9fc2de16aafd7c9ee5c7).

An Owner scheduled two web posts for 00:35 in Pacific/Auckland from a UTC browser. The Worker showed the requested wall time but scheduled the posts **thirteen and twelve hours late**. The [site setting](G07b-timezone-save.md) survived a new login. The [editor](../../apps/worker/src/admin/editor/schedule.ts) formats and interprets the fields as UTC.

## Reproduce

Use the [local reference](../../docs/reference.md) and build the Worker after installing the frozen workspace. Leave PARITY_TARGET unset. Run the [comparison](../../packages/parity/test/scheduling-auckland.test.ts) with port 28574 free. Use the real clock, isolated data and the local verification mailbox. The altered Ghost check and strict Worker check should fail for different reasons.

~~~powershell
try {
  $env:PARITY_WORKER = '0'
  pnpm parity test/scheduling-auckland.test.ts --mode changed
  pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts
  pnpm parity test/publication-timezone.test.ts test/scheduling-api.test.ts
  $env:PARITY_WORKER = '1'
  pnpm parity test/scheduling-auckland.test.ts --mode auckland
  pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts
  pnpm parity test/publication-timezone.test.ts test/scheduling-api.test.ts
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The [pinned picker](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/date-time-picker.tsx) uses the publication zone. See the [publishing example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/e2e/tests/admin/posts/publishing.test.ts#L109-L124) and [settings section](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/publish-date-section.tsx). From at least three days ahead the test locates the next change by day and then minute. For 00:35 on either side of the local transition day it enumerates every UTC minute within a day of the nominal wall time. Each input must have one solution and the offsets must differ. The expected dates move with the calendar.

## Results

On this run the offset changed on 4 April 2027. Each row shows the minute in the outgoing PUT, the saved post and a fresh authenticated read. All three agreed within each site.

| Auckland input | Expected and observed on Ghost, UTC | Observed on Worker, UTC |
| --- | --- | --- |
| 3 April 00:35 NZDT | 2 April 11:35 | 3 April 00:35 |
| 5 April 00:35 NZST | 4 April 12:35 | 5 April 00:35 |

Both sites kept the two distinct titles and bodies. The review showed the chosen local day and time. The button named the day and the success dialog showed the title and excerpt. Reopening from the list showed Scheduled, disabled date and time fields and the rescheduling note. The Worker showed UTC in the picker and on reopening both posts. Those four label failures and the six wrong instants account for all ten failures. Both guest reads per site returned 404 without the title or body. No post email or additional mail appeared. The test never advances the publication clock.

Changing just the copied readback by one minute failed at 11:36 and 12:36 on Ghost. Restoration passed both dates and the desktop control. The default Worker run passed the control and skipped the diagnostic. The API and saved-zone tests passed on both sites. Keep the explicit failure open and make the check mandatory after correction.

## Review and limits

Independent review checked the web-only guard before confirmation, the actual saved slug, visible controls and the date-only button. Eight private desktop pairs covered picker, review, success and reopened settings at both offsets. They confirm the zone difference. Date formatting, layout, navigation, a transient save toast and five missing sharing controls differ. Readback establishes the instants independently of appearance. An earlier capture missed the reopened fields. The final test checks their bounds and occlusion. A real navigation separates drafts after a second-title timeout during fixture development.

Keep [mobile delay](G07b-mobile.md), overlapping or skipped wall times, other zones, setting selection, empty group filtering, share controls, elapsed confirmation and delivery separate. No exception approved.
