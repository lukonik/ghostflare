# Sign a member out through the Admin API

2 January 2027 · [#378](https://github.com/lukonik/ghostflare/issues/378) · [G16c](../gaps.md#g16) · Requires [#364](G16c-admin-session-removal.md) through #31 and #36, plus #40

**An authorized DELETE now ends the selected member’s reader sessions on both devices.** The same-address Owner, a different reader and the selected member’s account and subscriptions stay intact. An independent pending sign-in link still works.

## What the caller receives

The [direct comparison](../../packages/parity/test/admin-member-session-api.test.ts) calls `DELETE /ghost/api/admin/members/{id}/sessions/`. Before this change the Worker returned an empty 404 for authenticated staff requests that reached the route. Both readers stayed signed in. The following results agree on Ghost 6.85.0 and the updated Worker.

| Caller or input | Result |
| --- | --- |
| Guest, guest with malformed ID, reader sharing the Owner’s email | 403 Authorization failed |
| Wrong cookie origin or invalid token alongside the Owner cookie | 400 BadRequestError. Invalid credentials carry INVALID_JWT |
| Authenticated malformed ID, including an Editor | 422 ValidationError before edit permission |
| Editor, Author, Contributor and the Editor’s personal key, even over an Owner cookie | 403 NoPermissionError before lookup of a well-formed ID |
| Empty ID, unknown 24-digit hex ID or unmatched me | 404 NotFoundError for the Owner |
| Owner, immediate repeat, Super Editor, Administrator, promoted staff key, scoped Admin integration | 204 with no body or media type |
| Same staff session and key after demotion to Editor | 403 and the fresh reader session remained usable |

The integration could read a member but could not list integrations. Requests with keys used a separate cookie-free client except for the explicit precedence tests. All responses had private no-store caching, version v6.85 and no cache invalidation. Success varied by Origin and had a weak validator. Errors varied by Origin and Accept-Encoding. The test compares all error fields with a dynamic ID. Ghost also emits per-error weak validators which the Worker error helper omits.

## Why the other sessions survive

The pinned [members endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/members.js) checks edit permission. Its [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js) cycles a single [transient member ID](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js). The [Admin test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/members.test.js) checks logout.

The [Worker handler](../../apps/worker/src/auth/audience.ts) keeps the existing authentication, token and origin checks. The [D1 operation](../../packages/database/src/members.ts) resolves the Admin profile ID to the reader UUID. The batch checks presence and current authority and guards the delete itself with that same permission. A known member with zero sessions still succeeds. [Storage controls](../../packages/database/test/member-session-removal.test.ts) cover equal staff and reader identifiers, a synthetic active subscription, account and verification records, inactive staff, demotion and invalid, mismatched or deleted integration credentials. No schema or grant changed.

## Reproduce

Follow the [local harness](../../packages/parity/README.md) with Chrome, synthetic accounts, a local mailbox and sealed Ghost without an outbound route. Reserve 28480–28481, 28284–28285, 2997–2998, 2372–2373 and 2530–2531. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Run separately on Ghost, then build with `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/admin-member-session-api.test.ts --mode strict
pnpm parity test/admin-member-session-api.test.ts --mode changed-target
pnpm parity test/admin-member-session-api.test.ts --mode changed-other
pnpm parity test/admin-member-session-api.test.ts
pnpm parity test/admin-member-session-removal.test.ts --mode strict
pnpm parity test/admin-member-session-removal.test.ts
pnpm parity test/member-signout.test.ts
pnpm parity test/staff-session.test.ts
pnpm parity test/admin-tokens.test.ts
~~~

Run `pnpm --filter @ghostflare/database test test/member-session-removal.test.ts` for local D1. Each altered copy failed only the selected session or other browser check. Strict and restored direct checks passed. The [browser comparison](../../packages/parity/test/admin-member-session-removal.test.ts) still stops at the missing Worker Member actions control in strict mode. Ordinary Worker mode exercises the direct DELETE. Only Ghost exercised cancellation and confirmation in the dialog.

Independent code review checked authority at deletion, token precedence and separation of account records. In paired views the Worker lacked the Member actions menu. Its detail view also omitted several engagement and profile fields visible on Ghost. The Ghost confirmation and cancellation had no corresponding Worker views. Both selected readers saw the subscriber gate after removal. The earlier discussion areas had different loading and composer states. Keep bulk actions, stale clients, pending link policy and other session flows open.
