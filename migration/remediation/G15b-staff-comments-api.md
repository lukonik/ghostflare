# Persisting staff Comments notices

2 January 2027 · [#375](https://github.com/lukonik/ghostflare/issues/375) · [G15b](../gaps.md#g15) · Requires #358 and #346

**The selected Administrator’s Comments setting now survives a fresh sign-in.** Before the fix the Worker accepted a change to false, then returned true to both staff sessions. It also saved an unrelated location when the preference was invalid. The [profile tab comparison](G15b-staff-comments.md) still finds no Email Notifications tab on the Worker.

## What changed

Ghost [defaults the field to true](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts), [validates Boolean spelling](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/validator.ts#L83) and [invalidates public caches only for public fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/users.js#L90). The [user tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/users.test.js#L437) cover private edits. The [Worker edit](../../apps/worker/src/auth/directory.ts) checks target and role permissions before processing this value. It puts accepted changes in the same conditional update as the other profile fields, checking the actor’s active status and current role and the target’s role. The [staff projection](../../apps/worker/src/auth/owner.ts) uses the default only when no saved value is available.

The [API comparison](../../packages/parity/test/staff-comment-notifications-api.test.ts) used an Owner, an Administrator and an Author with separate sessions. The Owner edited the Administrator through `PUT users/:id/?include=roles`. Both sites returned one user on success. The Owner’s target read, the Administrator’s own read and the Owner’s own profile agreed after each request, including refusals.

| Input or action | Ghost and corrected Worker |
| --- | --- |
| First read, then false twice | Started enabled. Both writes returned 200 and false without public invalidation. |
| Edit only the bio | Stayed false. The public edit invalidated `/*`. |
| Sign in again from a fresh browser | 403 new-device challenge, local verification, then false. Restoring true was visible there too. |
| Bio and false together | Both saved with public invalidation. An overlong bio instead returned 422 and changed neither. |
| Numbers 0 and 1, empty string | False, true and false respectively. |
| Strings “true”, “false”, “1” and “0” | All true. Ghost uses the original value’s truthiness after validating its spelling. |
| Invalid text, 2 or an object with no properties, each with a location | 422 ValidationError. Neither field changed. |
| Null with a location | 500 InternalServerError for the Owner. Neither field changed. The Worker avoids exposing database diagnostics. |
| Author or guest tries to disable | 403 NoPermissionError. The Author also received 403 for null. |

## Reproduce

Use only disposable local fixtures. Run [the upgrade tests](../../packages/database/test/staff-comment-notifications.test.ts) with `pnpm --filter @ghostflare/database test test/staff-comment-notifications.test.ts`. They apply the existing migrations through 0036 before [0037](../../packages/database/migrations/0037_staff_comment_notifications.sql). All 203 pre-existing staff rows kept each earlier column and gained an enabled preference. A new account defaulted to enabled. Separate checks covered the constraint, failed combined writes, an unchanged public revision and byline, and an independent member with the same email.

From the repository root unset `PARITY_TARGET` and `PARITY_WORKER`. Use isolated Ghost 6.85.0 and the local mailbox on 28395–28396. Then run `pnpm build`, set `PARITY_WORKER=1` and repeat on fresh local bindings. Run these commands individually, especially the session and invitation checks that share a port.

~~~
pnpm parity test/staff-comment-notifications-api.test.ts --mode strict
pnpm parity test/staff-comment-notifications-api.test.ts --mode changed
pnpm parity test/staff-comment-notifications-api.test.ts --mode changed-refused
pnpm parity test/staff-comment-notifications-api.test.ts
pnpm parity test/staff-comment-preference.test.ts
pnpm parity test/staff-session.test.ts
pnpm parity test/staff-invites.test.ts
pnpm parity test/authors-profile.test.ts
pnpm parity test/staff-suspension.test.ts
~~~

Both sites passed strict and ordinary checks. Flipping the saved Owner read and changing the Author denial to 200 each failed only its own assertion. Both restored runs passed.

## Review and limits

Independent review checked validation order, account isolation, the guarded write, migration and public invalidation. The same profile also supplies authorized [Admin post authors](../../apps/worker/src/posts/authors.ts) and [webhook author data](../../apps/worker/src/webhooks/payload.ts). This comparison did not exercise those consumers with a changed preference. Concurrent role changes, other non-scalar inputs, status changes, delivery, other preferences and hosted upgrades remain separate. No comments or notification emails were sent.

Independent visual review matched the initial 1280 × 800 Profile views. Ghost exposed Email Notifications. The Worker showed Profile and Social Links only. The visible header, password area, Save control and surrounding navigation differed. The two views started at different positions and cannot establish a spacing match.
