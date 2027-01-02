# Staff Recommendations storage

2 January 2027 · [#410](https://github.com/lukonik/ghostflare/issues/410) · [G15b](../gaps.md#g15) · Requires #398, #375 and #391

**An Owner can disable Recommendations for an Administrator without changing Comments.** On the [earlier Worker](G15b-staff-recommendations.md) the response and both sessions always reported true. The same build accepted a profile change sent with a null or invalid preference. The updated Worker refuses the entire edit in those cases.

## Staff records and access

The [pinned schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts#L357-L362) gives the two notification choices separate non-null Boolean columns. [User.permissible](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/user.js) checks who may edit the target. The [validator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/validator.ts) checks the spelling before converting a value. The [users endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/users.js) invalidates public profiles for changes such as a new bio. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/users.test.js) cover private preferences.

Apply [0039](../../packages/database/migrations/0039_staff_recommendation_notifications.sql) after 0038. The [staff model](../../packages/database/src/staff.ts) stores a separate checked integer with default one. The [edit handler](../../apps/worker/src/auth/directory.ts) validates the inputs before issuing one update conditional on the current actor ID, active status and role and the target ID and role. The [profile mapper](../../apps/worker/src/auth/owner.ts) uses the saved value. Neither choice alone marks the public byline stale.

## What both sites returned

The [Admin comparison](../../packages/parity/test/staff-recommendation-notifications.test.ts) checks separate Owner and Administrator reads, the Author profile and the acting account after the edit attempts.

| Input or action | Result |
| --- | --- |
| Initial values and then disabling only Comments | Both on initially, Recommendations still on after the edit |
| Disable Recommendations, change only the bio and sign in again | Both off through all reads, including a newly verified Administrator session |
| Author or guest attempts to enable it | 403 NoPermissionError, no change |
| Author sends null | 403 before validating the value |
| Owner sends null with a location and Comments change | 500 InternalServerError, no change |
| Invalid text, 2 or an object with a role, location and Comments change | 422 ValidationError naming the Recommendations field. All changes refused |
| Disable with a 251-character bio | 422 naming the bio. Both fields retained their earlier values |
| Empty string or numeric zero | Off |
| Numeric one or strings `"0"`, `"1"`, `"false"`, `"true"` | On, including both nonempty strings that look false |
| Restore true with a new bio | Recommendations on and Comments off. Only public changes invalidated the cache |

The [D1 checks](../../packages/database/test/staff-recommendation-notifications.test.ts) compared every existing column across the populated upgrade, inserted a new staff account, and verified the public revision, byline, other staff and same-email reader. Invalid storage refused the combined update. A local test changed the actor role, actor status or target role immediately before the guarded update. Each case returned 403 without overwriting the intervening change.

## Reproduce

Use [disposable publications](../../packages/parity/README.md) with captured loopback mail. Start with sealed Ghost 6.85.0 and both target variables unset. Run the commands separately, then build with `pnpm build` and repeat with `PARITY_WORKER=1`. Use ports 28490, 28395, 28286, 2394 and 2372 with each following mailbox port. Invitations and sessions share 2372.

~~~sh
pnpm parity test/staff-recommendation-notifications.test.ts --mode strict
pnpm parity test/staff-recommendation-notifications.test.ts --mode changed
pnpm parity test/staff-recommendation-notifications.test.ts --mode changed-refused
pnpm parity test/staff-recommendation-notifications.test.ts
pnpm parity test/staff-comment-notifications-api.test.ts --mode strict
pnpm parity test/staff-comment-preference.test.ts --mode strict
pnpm parity test/authors-profile.test.ts
pnpm parity test/staff-invites.test.ts
pnpm parity test/staff-session.test.ts
pnpm --filter @ghostflare/database test test/staff-recommendation-notifications.test.ts test/staff-comment-notifications.test.ts
~~~

The two changed modes flip the copied Owner readback and substitute success for the Author refusal separately. Each failed only its intended assertion on each site. Independent review checked the role conditions on the atomic update, refusal without partial writes, migration defaults, scalar conversion and public filtering.

The [Comments switch](G15b-comments-switch.md) remains a control. Recommendations UI, actual notifications, combined validation precedence, changed preferences in nested editorial or webhook authors, hosted upgrades and live concurrency remain separate.
