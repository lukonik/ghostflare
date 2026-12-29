# Admin timezone storage and validation

[Phase 8.5 · #270](https://github.com/lukonik/ghostflare/issues/270) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 2, 11, 23 and 26 · Requires #19, #23, #30, #179 and #208.

The [original comparison](G07b-timezone.md) found that the Worker accepted an edit but lost the timezone. [Migration 0035](../../packages/database/migrations/0035_publication_timezone.sql) adds the missing column with the pinned Etc/UTC default. Apply it after 0034 on existing local databases as well as new ones. [Admin reads and writes](../../packages/database/src/staff.ts) include the setting. The public projection stays unchanged.

## Reproduce

Use the [local setup](../../docs/workspace.md) with a fresh build, the pinned reference, separate disposable publications and the local mailbox. Leave 28564 and 28565 free for the [Auckland visit](../../packages/parity/test/publication-timezone.test.ts). Keep credentials, codes and raw settings private. Run settings separately from other fixtures using the same ports.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts --mode changed
    pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts test/settings.test.ts test/support-address.test.ts
  }
  pnpm --filter @ghostflare/database test --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

The [default](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json#L169-L175), [model validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/settings.js#L435-L454), [individual writes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/settings.js#L319-L378) and [edit response](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/settings.js#L185-L205) inform the [Worker settings handler](../../apps/worker/src/auth/settings.ts). The [group and permission comparison](../../packages/parity/test/settings-api.test.ts) extends the device verification visit.

| Observation | Ghost 6.85.0 and corrected Worker |
| --- | --- |
| Fresh Owner | Exactly one Etc/UTC in unfiltered settings and in the site and private,site groups. No timezone in general. |
| Edit and reopen | Pacific/Auckland once on save, once after a new login and local device verification. Each read and edit returned 200. Same title. Invalidation covered /* on save. |
| Administrator and aliases | US/Eastern saved. The submitted strings america/new_york, America_New_York and UTC survived exactly. A missing value retained UTC with invalidation. |
| Denial | A demoted administrator lost write access in the same session. Editor, Super Editor, Author and Contributor could read but received 403 for valid and invalid changes without invalidation. Guests and members could not write. |
| Invalid timezone | Pacific/NoSuch, Factory, spaced UTC, +05:00, 42, false, an object and an array each returned one 422 validation error with isTimezone context, null property and code. Empty string and null added isEmpty on a second line. No invalidation or timezone change. |
| Mixed edit | A valid sibling title persisted despite the invalid zone and 422. |

The [lookup](../../apps/worker/src/auth/timezone.ts) folds case and treats slash and underscore alike only when matching. The comparison of the pinned 2026f data with the existing local catalog accepted all 597 pinned names and excluded the one extra name, Factory. The API examples above exercise a subset.

## Verification and limits

Both targets rejected the changed saved-zone observation and the altered permission result. The restored comparisons passed without a Worker skip or special mode. [Local D1 checks](../../packages/database/test/publication.test.ts) cover defaults, unchanged public fields, independent updates and revision rotation. A [populated upgrade](../../packages/database/test/comment-reports.test.ts) retains the existing settings and discussion data. Independent review checked the active staff guard, rollback, original assertions and setup instructions. No hosted migration.

The unfiltered request and the site group agree. With an explicitly empty group parameter both sites returned 200 with empty metadata. Ghost included title and timezone while the Worker omitted both. Keep this pre-existing filter difference open separately, along with duplicate keys, other catalog versions and the Content projection. Verify editor selection, daylight saving, delayed confirmation and reopening a non-UTC draft separately. Keep the [mobile decision](G07b-mobile.md) open. No exception approved.
