# Changing the date while holding a publication time

[Phase 8.5 · #327](https://github.com/lukonik/ghostflare/issues/327) · 30 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #300 and [#307](G07b-scheduling-auckland-picker.md) through #19, #23, #30, #264, #270, #273, #285 and #289.

An Owner saved Pacific/Auckland as the publication zone and opened the web post picker from a UTC desktop at 1280 × 720. Starting on the preceding day at 02:35, the Owner changed only the date and left the field. The [previous strict test](https://github.com/lukonik/ghostflare/blob/8f25bb51f34f2ac8d480db4b687bff63a2bf47cd/packages/parity/test/scheduling-auckland-picker.test.ts) passed both Ghost visits. On the original Worker the skipped minute produced five differences across time, abbreviation, both invalid fields and the warning. The repeated minute produced a sixth difference in the abbreviation.

## Expected and observed

Ghost’s [commitDay](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/date-time-picker.tsx#L123-L162) parses the accepted time again in the [publication zone](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/components/publish-at-options.tsx). The [browser comparison](../../packages/parity/test/scheduling-auckland-picker.test.ts) searches for each transition and independently counts the matching UTC minutes. Ghost and the corrected Worker agreed at every step. Both fields stayed valid and neither site showed a warning.

| Auckland date | Preceding day | Matches at 02:35 | After date blur | After entering 04:35 |
| --- | --- | --- | --- | --- |
| 26 September 2027 | 02:35 NZST | 0 | 03:35 NZDT | 04:35 NZDT |
| 4 April 2027 | 02:35 NZDT | 2 | 02:35 NZDT | 04:35 NZST |

The [fields](../../apps/worker/src/admin/editor/schedule-fields.tsx) identify which input lost focus. For a web post, [the dialog](../../apps/worker/src/admin/editor/publish.tsx) preserves the chosen occurrence on an unchanged blur. The [publication clock](../../apps/worker/src/admin/editor/schedule.ts) validates the calendar day and time, then tries the preceding offset. It keeps the earlier occurrence if it fits. When the offset changes it checks the second candidate. Where the two candidates straddle a gap it advances by the jump. Entering a new time still uses the previous validation and resolution path.

The [Worker units](../../apps/worker/test/schedule.test.ts) verify the resulting instants, 25 September at 14:35 UTC and 3 April at 13:35 UTC. They also cover Lord Howe’s half-hour transitions, an ordinary day, UTC leap day, malformed fields and impossible dates. A separate local Node 26 comparison against Temporal’s compatible disambiguation checked 4,634 field and instant round trips across 418 zones and 248 transitions in 2027. Temporal is independent of the runtime code.

The browser dismissed the picker with Escape before Continue. It observed zero guarded write attempts. The draft, title, slug, body, revision, null publication time, email, newsletter and inbox stayed unchanged. A guest received 404 without the content. Only the clock tests establish the exact instants. The browser comparison makes no claim about a saved transition time.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [local reference](../../docs/reference.md). Keep the disposable data, inbox, logs and screenshots private. With the earlier test linked above, run the strict comparison on Ghost first and then the original Worker. On the correction run the following from the repository root.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/scheduling-auckland-picker.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    pnpm parity $test --mode strict
    pnpm parity $test --mode changed -t gap
    pnpm parity $test --mode changed-zone -t fold
    pnpm parity $test
    pnpm parity test/scheduling-auckland.test.ts test/scheduling-admin.test.ts test/scheduling-api.test.ts test/publication-timezone.test.ts test/settings-api.test.ts
    pnpm parity test/scheduling-delayed.test.ts
  }
  pnpm --filter @ghostflare/worker exec vitest run test/schedule.test.ts --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Both sites caught the copied 03:36 only at the skipped minute and NZST only at the repeated minute. Strict and restored visits passed. The five adjacent controls and all seven delayed checks passed on each site. The Worker passed 23 schedule units.

## Review and limits

Independent code review checked the offset calculation, the accepted fields after blur, the distinct time entry path and the read and write guards. All six desktop pairs matched on the date, time, abbreviation and absence of a warning. Ghost showed an ISO date and a relative heading. The Worker showed a localized date and an absolute heading. The Publish and newsletter labels, control positions and save notice also differed.

Keep [#248](https://github.com/lukonik/ghostflare/issues/248), reverse edit order, pending saves, confirmation across a transition, phone layouts, pages, delivery and scheduler behavior separate. No change to server rules, revision checks or permissions. No new exception.
