# Saving the publication timezone

[Phase 8.5 · #264](https://github.com/lukonik/ghostflare/issues/264) · 29 December 2026 · [G07b](../gaps.md#g07) · Stories 11, 23 and 26 · Requires #19, #23 and #30.

The [pinned setting](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json#L169-L175) defaults to Etc/UTC. The [edit endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/settings.js#L185-L205) returns refreshed settings. The [Auckland example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/settings.test.js#L219-L237) exercises the value used here. The [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/use-editor-settings.ts#L18-L22) needs the saved publication zone before a daylight saving comparison can be meaningful.

[The correction in #270](G07b-timezone-save.md) makes the comparison mandatory on both sites. The results and commands below describe [the original diagnostic revision](https://github.com/lukonik/ghostflare/commit/6f9181f1d5826ff88e5f637b09512d40edde080e).

## Original comparison

Start a fresh open publication on each target. As Owner, read unfiltered Admin settings, save only timezone with Pacific/Auckland and open a clean browser context. Complete its 403 device challenge using the local mailbox and read settings again after verification returns 200. Project only timezone and the synthetic title.

| Observation | Expected and observed on Ghost 6.85.0 | Original Worker at dfa5b2a |
| --- | --- | --- |
| Initial GET | One Etc/UTC | No timezone row |
| PUT response | One Pacific/Auckland | No timezone row |
| Fresh Owner GET | One Pacific/Auckland | No timezone row |
| Save X-Cache-Invalidate | /* | Absent |

All six responses returned 200 with one unchanged title, Ferry journal. The original [settings handler](../../apps/worker/src/auth/settings.ts) omitted timezone on browse and ignored that key on edit. An empty patch returned success without a write. The [repository](../../packages/database/src/staff.ts) had no corresponding field.

## Reproduce

On the diagnostic revision use the [workspace](../../docs/workspace.md) with PARITY_TARGET unset. Run the [comparison](../../packages/parity/test/publication-timezone.test.ts) separately from image fixtures which also need port 2373.

~~~powershell
Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
try {
  pnpm parity test/publication-timezone.test.ts --mode changed
  pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts
  $env:PARITY_WORKER = '1'
  pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts --mode timezone
  pnpm parity test/publication-timezone.test.ts test/settings-api.test.ts
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The pin caught the copied saved zone changed to Etc/UTC. Both restored checks passed after a port conflict was isolated. The strict Worker run failed the projected settings and invalidation assertions. The adjacent settings check passed. The default Worker run explicitly skipped the diagnostic. Independent review confirmed the missing write and both failed assertions. No exception. Require storage, validation, invalidation and fresh readback before checking editor selection, daylight saving time, confirmation and reopening a scheduled draft. The [mobile decision](G07b-mobile.md) remains separate.
