# Author suspension and an independent member

[Phase 8.5 · #324](https://github.com/lukonik/ghostflare/issues/324) · 30 December 2026 · [G02a](../gaps.md#g02) · Stories 3, 6, 20 and 26 · Requires #9, #10 and #18.

**Ghost let the Owner suspend and restore an Author.** The Worker offered no Actions menu and rejected an independent status change. A member signed in at the same email address retained the original free account throughout both visits.

## Comparison

The [pinned acceptance tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/staff-actions.acceptance.test.tsx#L12-L51) exercise both actions. The [staff modal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/user-detail-modal.tsx#L227-L276) asks the same question on both confirmations. The button changes from Suspend to Un-suspend. The [staff endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/users.js#L178-L205) handles the edit. The Worker has a [staff profile](../../apps/worker/src/admin/staff.tsx) and [rejects changes to status](../../apps/worker/src/auth/directory.ts#L129-L131).

The [paired visit](../../packages/parity/test/staff-suspension.test.ts) uses three separate browser contexts. A free member signs in before an Owner invites an Author at that address. The invitee accepts the single local invitation and signs in. The Owner then opens the Author from the staff directory at 1280 × 720.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Open the active Author | Actions available | No Actions or suspension command after the profile settled |
| Cancel suspension | Zero staff writes, still active | Unreachable |
| Confirm suspension | One PUT with inactive status, 200, Suspended marker in profile and list after reload | Unreachable |
| Restore | One further PUT with active status, 200, marker cleared through reload | Unreachable. Reopening the active profile made no browser write. |
| Independently request inactive status on an active Author | 200, fresh read inactive, restoration 200 and read active | 422 ValidationError, fresh read active, no restoration needed |

The confirmed browser writes carried the same Author ID and email and requested roles. Each read retained the Author's ID, name, email and role. At every staff read the [member checks](../../packages/parity/member-helpers.ts) verified the same member UUID, email, free status, unpaid access and signed session. The direct update tests the API independently of the missing Worker control.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [local reference](../../docs/reference.md), synthetic accounts, a disposable publication without seat constraints and captured mail. Leave loopback ports 28469–28470 and 2372–2373 available. Keep screenshots, identifiers, messages, credentials and logs private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    if ($site -eq 'worker') { pnpm build }
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    $test = 'test/staff-suspension.test.ts'
    foreach ($mode in 'strict','changed','changed-status') {
      pnpm parity $test --mode $mode
    }
    pnpm parity $test
    pnpm parity test/staff-invites.test.ts test/editorial-permissions.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review verified cancellation without writes, both confirmation labels, separate sessions and the distinction between menu availability and API acceptance. Strict Worker comparison exposed three differences, covering Actions, the inactive PUT and the saved status. Inverting copied action availability and changing the copied status each failed only the intended assertion on each target. Restored diagnostics and the invitation and editorial permission controls passed, including the Worker's refusal of a mixed role and status change.

Independent visual review covered eleven private captures. The initial lists and profiles matched by Author and role. Ghost showed the action button, the confirmation before cancellation, the suspended markers and the restored profile. The Worker showed its own staff screen without that button. Its repeated active profile provides no suspended or restored view. The cancellation result comes from the browser write count and fresh status read. The settings navigation, profile fields and layout also differ.

This comparison changes no runtime behavior. Staff session revocation, notifications, seat limits, locked accounts, recovery, deletion, ownership transfer and other roles remain open. No exception.
