# Change the staff Comments switch

2 January 2027 · [#385](https://github.com/lukonik/ghostflare/issues/385) · [G15b](../gaps.md#g15) · Requires [#375](G15b-staff-comments-api.md) and [#358](G15b-staff-comments.md)

**An Owner can turn Comments off and back on for a separate Administrator.** The earlier Worker profile lacked Email Notifications. The new tab exposes only the verified Comments preference.

## Profile behavior

The pinned [profile test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/staff-profile.acceptance.test.tsx) saves false. The [profile dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/user-detail-modal.tsx) restores the selected section, and the [Email Notifications tab](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/users/email-notifications-tab.tsx) places Comments under Engagement. The [Worker profile](../../apps/worker/src/admin/staff.tsx) uses the same tab route, a UI SDK switch and the existing user edit with its role checks. The switch is unavailable while busy, when permission is absent or when the preference was omitted.

The [paired scenario](../../packages/parity/test/staff-comment-preference.test.ts) identified both staff accounts independently. It checked the following on Ghost 6.85.0 and the updated Worker.

| Step | Observed |
| --- | --- |
| Open the Administrator from Staff | Profile and Social Links available. Comments initially on |
| Press Space, visit Social Links and return | Focus stayed on the switch when toggled. The unsaved off state survived the tab change |
| Discard and reopen | No user write. Both accounts still on |
| Save off and reload | One PUT for the Administrator, false in the response and fresh reads. The same tab reopened with the switch off |
| Restore and reload | One further PUT for the Administrator. Both accounts on again |

The Worker requests contained only the target ID and `comment_notifications`. Roles, profile fields and other returned preferences were retained. Dismissing the Worker’s native confirmation kept the edit and route. Accepting it discarded the edit. Ghost offered Leave in its own dialog. A direct Worker visit by the Administrator to the Owner profile found a disabled switch and no Save button. The [separate API checks](../../packages/parity/test/staff-comment-notifications-api.test.ts) retain guest and Author refusals.

## Reproduce

Use [local publications](../../packages/parity/README.md) with Chrome, sealed Ghost, a synthetic mailbox and private capture storage. Reserve 28286–28287, 28395–28396, 2394–2395 and 28469–28470. Unset `PARITY_TARGET` and `PARITY_WORKER`, run each check, then build with `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/staff-comment-preference.test.ts --mode strict
pnpm parity test/staff-comment-preference.test.ts --mode changed
pnpm parity test/staff-comment-preference.test.ts --mode changed-save
pnpm parity test/staff-comment-preference.test.ts
pnpm parity test/staff-comment-notifications-api.test.ts
pnpm parity test/authors-profile.test.ts
pnpm parity test/staff-suspension.test.ts
~~~

Altering the copied tab count and the Owner’s copied read of the saved value failed only their intended assertions. Strict and restored checks passed. Independent review checked partial edits, restricted controls and navigation. The six visual pairs showed the same switch values before and after discard, save and restoration. The Worker dialog was shorter and omitted Recommendations, New signups and Milestones. Save looked disabled when clean. The profile views differed in scroll and header position. A camera focus outline appeared on the Worker after reload. The browser check independently confirmed focus on the switch after Space.

No changes to roles, credentials, member preferences or notification delivery. Other switches, simultaneous edits and broader profile layout remain open.
