# Holding 02:35 across Auckland clock changes

[Phase 8.5 · #307](https://github.com/lukonik/ghostflare/issues/307) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #264, #270, #273 and #285.

## Expected and observed

The Owner changed only the date after setting 02:35 on the preceding day. [Ghost’s date blur](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/date-time-picker.tsx#L123-L162) reparses the held minute in the [saved publication zone](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/components/publish-at-options.tsx). The Worker [resolves the time](../../apps/worker/src/admin/editor/schedule.ts) and renders [validation on the fields](../../apps/worker/src/admin/editor/schedule-fields.tsx). The [comparison](../../packages/parity/test/scheduling-auckland-picker.test.ts) uses a UTC browser at 1280 × 720 and reads back Pacific/Auckland through a fresh Owner session.

A 400-day search starts at the UTC day containing the seven-day threshold. It locates the change to the minute and excludes earlier instants. Formatting candidate UTC minutes over a 48-hour span independently counts the matches. The preceding 02:35 and recovery 04:35 each have one match.

| Date and action | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| 25 September 2027, hold | 02:35 NZST | 02:35 NZST |
| 26 September, no match | 03:35 NZDT, valid | 02:35, blank zone, both fields invalid |
| Recover | 04:35 NZDT | 04:35 NZDT |
| 3 April 2027, hold | 02:35 NZDT | 02:35 NZDT |
| 4 April, two matches | 02:35 NZDT | 02:35 NZST |
| Recover | 04:35 NZST | 04:35 NZST |

The Worker’s only alert was `Use a valid date and a time in 24-hour format, such as "15:00".` Both sites retained the date. The repeated minute matched 13:35 and 14:35 UTC on 3 April. The abbreviation alone cannot establish which instant a future submission would save.

From before opening Publish through Escape and fresh reads the browser allowed only reads and same-origin presence requests. It observed no other attempts. The draft, title, body, slug, revision, null publication time, email and newsletter stayed unchanged. The guest received 404 without the content. The inbox stayed identical.

Independent visual review covered six desktop pairs. The Worker uses a month-first date with the icon on the right. Ghost uses an ISO date with the icon on the left. The two-line warning moves Continue about 37 pixels lower on the Worker. Other differences include the summary, subscriber label, heading width and save notice. Stills alone cannot verify focus or writes.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned Ghost 6.85.0 reference](../../docs/reference.md) with the image already local and free loopback ports 28586–28587. Keep all synthetic data, logs, captures and credentials private. Run the altered modes individually and check the failure labels before restoring.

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
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review checked the seven-day threshold, mutation guard and six private pairs. No persisted instant was inferred. Strict mode exposes the gap minute, abbreviation, two invalid fields and alert, plus the repeated-hour abbreviation. Changing the copied gap minute by one and flipping the copied fold abbreviation each fail once per site. Retain `scheduling-auckland`, `scheduling-admin`, `scheduling-api`, `publication-timezone`, `settings-api` and the ten Worker schedule unit checks. Keep the reverse edit order, pages, pending saves, mobile, #248, confirmation, scheduling and delivery separate.

This comparison changes no runtime behavior and approves no exception.
