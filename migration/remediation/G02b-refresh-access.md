# Read a key refresh after a staff role change

2 January 2027 · [#387](https://github.com/lukonik/ghostflare/issues/387) · [G02b](../gaps.md#g02) · Requires [#368](G02b-refresh-actor.md), #40 and #18

**Ghost followed the current staff role on both an existing browser session and the same personal key.** The Worker returned 404 for all eight staff reads.

The [integration key model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/api-key.js) records refreshes. The [actions endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/actions.js) applies browse permission, filter and include. The [role definitions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/permissions/permissions-data.ts) and [legacy middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/middleware.js) distinguish staff and integration access. The [Worker fallback](../../apps/worker/src/worker.ts) follows [token authorization](../../apps/worker/src/auth/admin-token.ts).

## One refresh, ten reads

The [comparison](../../packages/parity/test/key-action-access.test.ts) verifies the Owner before a single refresh and again at the end. A separate integration GET showed the same Admin key ID with a changed secret and an unchanged Content key. All ten requests used the same resource filter and actor include. Independent profile reads confirmed the staff role through each credential before each pair. A legacy integration request listed staff using the rotated key before requesting actions.

| Caller | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Owner before and after the other callers | 200 twice | 404 twice |
| Author, session and key | 403 twice | 404 twice |
| Same user as Administrator | 200 twice | 404 twice |
| Same user demoted to Author | 403 twice | 404 twice |
| Legacy v4 integration | 200 | 403 |
| Guest | 403 | 403 |

Every Ghost success selected one refresh of the intended resource. The event and included Owner matched throughout. Successes and denials were private JSON. The denials contained one NoPermissionError with a null code. Only the guest received the anonymous authorization message. No checked credential fields or known secrets appeared. The Worker staff responses lacked JSON and private cache directives. They establish neither a permission outcome nor the presence or absence of stored history.

## Reproduce and review

On [isolated publications](../../docs/workspace.md) with loopback invitation capture and no outbound route, leave PARITY_TARGET and PARITY_WORKER unset. Run `pnpm parity test/key-action-access.test.ts --mode strict`, then `changed-staff`, `changed-guest` and no mode. Run `pnpm parity test/admin-tokens.test.ts --mode strict` and its ordinary control. Build with `pnpm build` and repeat with PARITY_WORKER=1.

Strict checks expose nine Worker differences here and the four earlier #368 omissions. The promoted key mutation changed actor agreement on Ghost and the missing response status on the Worker. A separate change replaced guest refusal with success. Each failed only the intended comparison. The restored observations and token controls covered the replaced key, sibling, current role and deletion.

Independent review checked authorization, identity, disclosure and the difference between omission and denial. The staff response assertions do not measure byte length. No logging or permission changes. Other roles, filters, storage and UI remain open.

The [manifest](../manifest.json) and [audit](../audit/remediation.mjs) trace staff role changes, legacy access and the selected actor. The audit assigns the refresh access comparison to #387.
