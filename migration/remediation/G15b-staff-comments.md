# Staff Comments notices

2 January 2027 · [#358](https://github.com/lukonik/ghostflare/issues/358) · [G15b](../gaps.md#g15) · Requires #18, #21, #22 and #30

The [later profile change](G15b-comments-switch.md) adds the Comments switch on the Worker. The missing tab below describes the earlier comparison.

**The Worker returned the enabled staff preference to both sessions but had no Email Notifications tab.** This prevents the Owner from reaching the Comments switch through the profile. The later [direct API comparison](G15b-staff-comments-api.md) covers the saved preference independently of the missing tab.

The [pinned profile scenario](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/staff-profile.acceptance.test.tsx) checks the submitted notification settings. [EmailNotificationsTab](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/users/email-notifications-tab.tsx) binds Comments to `comment_notifications`. The [Worker profile](../../apps/worker/src/admin/staff.tsx) offers Profile and Social Links. Its [user projection](../../apps/worker/src/auth/owner.ts) supplied the enabled default at the time of this comparison.

## Results

The [comparison](../../packages/parity/test/staff-comment-preference.test.ts) used an Owner and a separately signed-in Administrator. Both started active with Comments enabled. On both sites the Owner reopened the Administrator, checked the name and slug, visited Social Links and returned to Profile.

| Owner action | Ghost | Worker |
| --- | --- | --- |
| Open Email Notifications | Comments on | Tab and switch absent, including after reload |
| Turn off, close and choose Leave | No write. Reopening showed on | Unreachable |
| Turn off and save | One PUT, 200, false after reload | Unreachable |
| Turn back on and save | One PUT, 200, true after reload | Unreachable |

Each Ghost PUT targeted the Administrator with `include=roles` and a single user carrying the correct ID and Boolean. The Owner’s read of that user and the Administrator’s self-read matched before and after each reload. The Owner’s own profile, both roles, other notification fields and compared profile values held steady. The Worker made no user writes, and both sessions still read true.

## Reproduce

Use the [local harness](../../packages/parity/README.md) and fresh disposable publications. Leave `PARITY_TARGET` unset. Run on Ghost 6.85.0 with `PARITY_WORKER` unset first, then on the local Worker after `pnpm build` with `PARITY_WORKER=1`. Reserve ports 28286–28287. Use the local invitation mailbox. No comment or notification delivery is required.

~~~sh
pnpm parity test/staff-comment-preference.test.ts --mode strict
pnpm parity test/staff-comment-preference.test.ts --mode changed
pnpm parity test/staff-comment-preference.test.ts --mode changed-save
pnpm parity test/staff-comment-preference.test.ts
pnpm parity test/staff-suspension.test.ts
~~~

Strict mode requires the Ghost tab. The first mutation flips its observed availability. The second substitutes true after saving false on Ghost or removes the returned true value on the Worker.

Ghost passed strict mode. The Worker stopped at the missing tab. Each target caught both mutations separately and passed the restored comparison and the adjacent staff suspension check.

## Review and limits

Independent review checked both staff identities, the discard path, user-specific writes, reloads and restoration. The missing tab prevents testing those writes on the Worker.

Independent visual review of the private 1280 × 800 profile pair confirmed the missing tab. The Ghost profile was scrolled farther down, so the different header and password visibility cannot establish a layout match. Five additional Ghost views showed the initial, discarded, saved and restored states. They have no matching Worker notification view. Focus, delivery, other preferences and member settings remain separate.
