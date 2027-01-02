# Staff Recommendations beside Comments

2 January 2027 · [#398](https://github.com/lukonik/ghostflare/issues/398) · [G15b](../gaps.md#g15) · Requires [#385](G15b-comments-switch.md) through #375 and #358

**Disabling Recommendations worked on Ghost. The Worker accepted the edit and kept reporting true.** The failure is distinct from the [Comments switch](G15b-comments-switch.md), which stayed off on both sites.

The pinned [schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts) and [user model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/user.js) default the field to true. The [Email Notifications tab](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/general/users/email-notifications-tab.tsx) exposes it separately from Comments. The [Worker user projection](../../apps/worker/src/auth/owner.ts) returns a constant true.

## API observations

The [test](../../packages/parity/test/staff-recommendation-notifications.test.ts) verified the Owner, Administrator and Author independently. Their default values were Boolean true. The Owner turned off Comments for the Administrator alone.

| Recommendation check | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Owner sent false for the Administrator | 200 with false | 200 with true |
| Owner read the selected user, Administrator read own profile | Both false | Both true |
| Administrator signed in on another device | False | True |
| Owner sent true and both sessions reread | True | True |

An Author and a guest each tried the opposite of the visible choice. Both requests returned 403 NoPermissionError and all visible profiles stayed unchanged. The edits and refusals had no cache invalidation header. Each read checked the field explicitly, so omission cannot pass as a default.

## Reproduce

Use the [local workspace](../../docs/workspace.md) and [pinned reference](../../reference/compose.yaml). Start fresh for each case. Use Chrome, synthetic data and loopback only. Run Ghost 6.85.0 on an internal network without a default route, using the local image and loopback forwarder. Keep mail local and all observations private. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Then run `pnpm build`, set `PARITY_WORKER=1` and repeat.

~~~sh
pnpm parity test/staff-recommendation-notifications.test.ts --mode strict
pnpm parity test/staff-recommendation-notifications.test.ts --mode changed
pnpm parity test/staff-recommendation-notifications.test.ts --mode changed-refused
pnpm parity test/staff-recommendation-notifications.test.ts
pnpm parity test/staff-comment-notifications-api.test.ts --mode strict
pnpm parity test/staff-comment-preference.test.ts --mode strict
~~~

## Review and limits

Ghost passed strict mode. Worker strict mode stopped at the saved false response. Ordinary mode measures the Worker’s true projection through the later reads. Flipping the copied Owner read and replacing the Author refusal with success failed separately. Restored checks passed.

Independent review strengthened the refused edit to attempt a change on each target. The API comparison establishes only what callers saw. Storage, the Recommendations switch and delivery remain open. No notification was sent.
