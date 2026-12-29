# Exact lead time at web schedule confirmation

[Phase 8.5 · #294](https://github.com/lukonik/ghostflare/issues/294) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #264, #270, #273, #285 and #289.

**The results below describe [36883da](https://github.com/lukonik/ghostflare/commit/36883da534072906864ef1437476485901c6e0a9).** Use that revision to reproduce the three original differences. The [#300 correction](G07b-web-confirmation.md) now checks the same schedule outcomes on both sites. The [editor comparison](../../packages/parity/test/scheduling-delayed.test.ts) changes the picker to 11:35 in Pacific/Auckland on a new web draft for each case. An Owner saves the publication zone and verifies it after signing in on a UTC desktop. The visit independently finds one UTC minute for that local time, more than five days ahead of the server. Only the browser clock moves. Review starts with 120 seconds left. The test checks the millisecond timestamp and ISO time before and during the confirmation click.

## Results

| Time left at confirmation | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| 5,000 ms | Scheduled | Scheduled |
| 4,999 ms | Scheduled | Refused |
| 4,500 ms | Scheduled | Refused |
| 4,001 ms | Scheduled | Refused |
| 4,000 ms | Refused | Refused |

The [Ghost picker](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/date-time-picker.tsx#L205-L212) clears seconds when the time changes. The [minimum](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-options.ts#L405-L411) drops milliseconds after adding five seconds. The [confirmation check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/use-publish-flow.ts#L531-L596) allows equality. The [Worker helper](../../apps/worker/src/admin/editor/schedule.ts#L12-L14) keeps milliseconds. An [existing unit case](../../apps/worker/test/schedule.test.ts#L68-L78) expects refusal one millisecond short. The five browser observations confirm the prediction at the measured points. This comparison changes neither policy nor runtime.

Each success allowed one scheduled PUT with the draft revision and exact UTC instant. The response and fresh read agreed on contents, new revision and scheduled status with no attached newsletter or email. The Owner restored the draft. Each refusal attempted no write. The editor said “The scheduled time has passed. Go back and choose a future date and time.” Back retained the selected minute. Choosing 12:05 cleared the warning on the next review without changing the stored draft. A guest received 404 throughout and the local mailbox count did not change.

The [earlier delayed cases](G07b-review-delay.md) still succeed with fifteen seconds left and fail one second after the target. The comparison guards post writes through cleanup. It allows same-origin presence calls and aborts unrelated Owner and statistics writes after a permitted schedule.

## Reproduce

Use the [publication clock setup](G07b-publication-clock.md#reproduce), isolated mail and free ports 28582 and 28583. Build the Worker before its visits. Keep captures, codes and responses private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/scheduling-delayed.test.ts --mode changed-lead -t 5000
    pnpm parity test/scheduling-delayed.test.ts --mode changed -t 'valid|expired'
    pnpm parity test/scheduling-delayed.test.ts --mode strict
    pnpm parity test/scheduling-delayed.test.ts
    pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts
    pnpm parity test/scheduling-api.test.ts test/publication-timezone.test.ts test/settings-api.test.ts
  }
  pnpm --filter @ghostflare/worker exec vitest run test/schedule.test.ts --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Changed mode detects the copied minute and warning. The separate lead mutation changes the measured 5,000 to 4,999 on a copy and fails on that assertion alone. Strict mode requires Ghost’s result on every visit. Ordinary mode records each site’s current behavior. The original unit check, Auckland, UTC, rescheduling, cancellation and settings controls stay separate from the three failures.

## Review and limits

Independent code review checked the actual picker edit, click sample, copied lead, single-write guard and cleanup. Independent visual review checked 35 private captures at 1280 × 720. All seven review pairs showed the same date and selected time. The three different outcomes account for the extra Worker views. On matching refusals the Worker omits the triangle, uses a paler warning background and positions the buttons about six pixels higher. Its success dialog sits six to eight pixels lower and omits five sharing icons. Navigation and type also differ. Thirty-two integrated captures matched byte for byte. Independent comparison of the remaining three Ghost success pairs found small pixel changes near the dialog and shadow with no visible content or layout change.

Keep pending saves, late picker changes, skipped and repeated hours, mobile behavior, [#248](https://github.com/lukonik/ghostflare/issues/248), live zone changes, real elapsed time and delivery separate. No exception was approved.
