# A webhook edit that creates a duplicate

2 January 2027 · [#371](https://github.com/lukonik/ghostflare/issues/371) · [G09d](../gaps.md#g09) · Requires #40 and #42

**Ghost accepted the edit. The Worker refused it and kept the original event and name.** Both then accepted a different event, and the owning integration could remove both hooks.

## Creation and edit take different paths

Ghost’s [webhook controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/webhooks.js) calls the [add service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/webhooks-service.js) on creation. On edit it verifies integration ownership and calls the model directly. The [upstream edit tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/webhooks.test.js) and [existing permissions control](../../packages/parity/test/webhook-permissions.test.ts) provide the starting cases.

The [Worker handler](../../apps/worker/src/webhooks/admin.ts) uses a [D1 update](../../packages/database/src/webhooks.ts) with a [unique event and target key](../../packages/database/migrations/0024_webhooks.sql). This comparison leaves that constraint intact.

The [test](../../packages/parity/test/webhook-edit-conflict.test.ts) used an Owner session for independent reads and the integration’s own credential for writes. The destination stayed on the same loopback path. No post was published and no delivery was requested.

| Operation | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Create separate published and edited hooks | Two 201 responses and distinct IDs | Same |
| Change the second event to published and rename it in one PUT | 200 with the new name and event | 422 with one ValidationError |
| Reread both as staff | Two published hooks, second renamed | Second hook still edited, original name |
| Change the second event to unpublished with a new name | 200, staff confirmed both hooks | Same |
| Delete both and remove the integration | Empty 204 hook replies, empty staff list, 204 integration removal | Same |

The original hook, IDs, integration ownership and destination stayed stable at every paired read.

## Reproduce

Use disposable installations with outbound traffic blocked, ports 28370–28371 and the existing permissions control on 2538. Keep the two receiver addresses local. All requests in the collision comparison disable redirects.

Use the [workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md). Leave PARITY_TARGET unset. Run the following commands separately on Ghost with PARITY_WORKER unset, then run `pnpm build` and repeat with PARITY_WORKER set to 1. Keep mail, identifiers, credentials, logs and captures private.

~~~sh
pnpm parity test/webhook-edit-conflict.test.ts --mode strict
pnpm parity test/webhook-edit-conflict.test.ts --mode changed-event
pnpm parity test/webhook-edit-conflict.test.ts --mode changed-status
pnpm parity test/webhook-edit-conflict.test.ts
pnpm parity test/webhook-permissions.test.ts
~~~

Strict Worker mode reported exactly **Collision status**, **Persisted second name** and **Persisted second event**. Each deliberate change affected only its copied event or status. Both measured runs and the permission control passed after restoration.

## Review and limits

Independent review checked separate credentials, both rereads, recovery and cleanup. The duplicate edit difference remains open. Any change to D1 uniqueness needs a separate decision that also addresses creation and concurrent edits. Redirects, destination policy, nested edits and delivery were outside this test.
