# Use the publication clock for scheduled web posts

[Phase 8.5 · #285](https://github.com/lukonik/ghostflare/issues/285) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #264 and #270 and the [published #273 comparison](https://github.com/lukonik/ghostflare/blob/7987f9c2e6cc0583b34b9fc2de16aafd7c9ee5c7/migration/remediation/G07b-auckland.md).

## Reproduce

Run the [original diagnostic](G07b-auckland.md#reproduce) on the linked revision, Ghost first. Before correction the Worker showed UTC and saved the two instants thirteen and twelve hours late. The ten failures included the picker and reopened zone on each side plus the sent, saved and retrieved UTC minute. On this revision the [Auckland comparison](../../packages/parity/test/scheduling-auckland.test.ts) runs by default on both sites. Keep a UTC browser, the real clock and an isolated verification inbox. Do not advance to the scheduled time.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  $env:TEST_WORKERS_COUNT = '1'
  pnpm build
  pnpm --filter @ghostflare/worker exec vitest run test/schedule.test.ts
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    pnpm parity test/scheduling-auckland.test.ts --mode changed
    pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts
    pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts
    pnpm parity test/scheduling-api.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER,Env:TEST_WORKERS_COUNT -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

The [editor settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/use-editor-settings.ts), [date picker](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/date-time-picker.tsx), [publish inputs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/use-publish-inputs.ts), [confirmation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/components/confirm-step.tsx) and [post list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/posts/list/post-time.ts) use the publication zone. The [Worker clock](../../apps/worker/src/admin/editor/schedule.ts) reads the existing staff settings and keeps the clock with the chosen fields. A successful response with no zone defaults to Etc/UTC. A pending or failed read or an unknown zone cannot start a schedule. The conversion checks the offset at the chosen instant by formatting it back in the site zone. The independent test enumerates possible minutes on each side of the next suitable transition.

| Local input in Pacific/Auckland | Both pickers and reopened fields | Both list offsets | PUT, response and fresh read on both sites |
| --- | --- | --- | --- |
| 3 April 2027 at 00:35 | 00:35 NZDT | UTC+13 | 2 April 2027 at 11:35 UTC |
| 5 April 2027 at 00:35 | 00:35 NZST | UTC+12 | 4 April 2027 at 12:35 UTC |

Both web posts retained title, slug, body and scheduled status. Review dates and confirmation actions agreed. Neither success screen showed a date. Disabled local settings and the instruction to use the publish menu survived reopening. Guests received 404 without either title or body. No newsletter or additional mail appeared. Changing only the copied read by one minute failed both dates on each site. Both restored comparisons passed with desktop edit, unschedule, reschedule, cancel and reopen.

The [unit checks](../../apps/worker/test/schedule.test.ts) cover explicit and missing UTC, both Auckland offsets and the transition date, fractional offsets, US and underscore aliases, invalid zones and dates, leap years, date rollover, a five-second lead, the ten-minute suggestion and minimum minute rounding. The [saved setting](G07b-timezone-save.md) and API controls retain permissions, moved and canceled posts and delayed and duplicate ticks.

## Review and limits

Independent review caught a paused settings read with cached success data. Checking the fetch status for idle keeps scheduling unavailable until the read settles. A local observer check used separate synthetic staff keys and a paused, pending, failed and retried read. Only the successful retry selected Auckland. No staff permissions, storage schema or delivery code changed.

Visual review covered ten private Owner pairs at 1280 × 720, with picker, review, success, list and reopened fields at both offsets. Ghost displayed ISO input and a 24-hour reopened time with the zone inline. The Worker used a localized date, a 12-hour reopened time and the zone above it. Review width, typography, relative copy, subscriber controls and site choice differed. Worker success lacked five sharing controls and used different spacing and navigation. List offsets agreed on hover. The Worker showed details before hover and used different status wording and color. Sidebars, background data, toasts, URL, excerpt and image affordances differed. The browser assertions establish the UTC values.

On the integrated tree eighteen captures matched the reviewed files byte for byte. Independent reinspection of the two Ghost success screens found small pixel changes near the dialogs with the same visible content. Their cause is unknown. Neither success dialog exposes the stored date. The UTC comparisons use the requests, responses and fresh reads.

The Worker still uses absolute list dates where Ghost can show relative times within twelve hours, today or tomorrow. Keep near-term labels, skipped or repeated hours, other locales and zones, changing a setting during editing, the picker for settings, elapsed confirmation, sharing and actual publication separate. The [mobile decision](https://github.com/lukonik/ghostflare/issues/248) stays open. Its safeguards are unchanged.
