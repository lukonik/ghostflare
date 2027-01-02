# Default upgrade reads

2 January 2027 · [#366](https://github.com/lukonik/ghostflare/issues/366) · [G13c](../gaps.md#g13) · Requires #351, #18, #40 and #43

**The default Worker now returns the same unsupported status and unknown job as Ghost.** These are read-only responses. Neither route starts an upgrade.

## What changed

The [earlier comparison](G13c-upgrade-status.md) identified four empty Worker responses. Repeating the sequence on the unchanged Worker reproduced all four. The [Ghost controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/upgrades.ts) validates a decoded [job label](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/adapters/upgrade-base/src/schemas.ts#L6) before checking resource permission. The [default adapter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/upgrade/NoopUpgradeAdapter.ts) supplies the two results. The [Admin tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/upgrades.test.ts) also cover restricted credentials.

The [dispatcher](../../apps/worker/src/auth/index.ts) recognizes only GET on the collection and one child after credential checks. The [handler](../../apps/worker/src/auth/upgrades.ts) validates the decoded segment, checks the current staff role and builds a private, no-store JSON response. It writes no state and sets no cache invalidation header.

| Viewer on both publications | Status and job | Invalid label |
| --- | --- | --- |
| Owner session, Owner staff token and Administrator | 200 with one result | 422 ValidationError |
| Editor, Super Editor, Author and Contributor | 403 for browse and read | 422 ValidationError |
| Guest and restricted integration | 403 with distinct authorization errors | 403 before validation |

The [comparison](../../packages/parity/test/upgrade-status.test.ts) checked the Owner before and after, verified the token identity and confirmed integration access on the users list. One invited account changed roles in the same session. Promotion to Administrator permitted the reads and demotion to Editor denied them again.

Each status contained only `supported: false` and `reason: "not-configured"`. Two requests for the same fresh UUID returned that identifier and `state: "unknown"`. The final status was unchanged. A short label, a percent-encoded lowercase letter and a 64-character label worked. A leading hyphen, 65 characters and a mixed-case label with underscores failed.

## Reproduce

Use disposable installations and sealed loopback mail. Keep ports 28466–28467, 2372–2373 and 2530–2531 free. Do not configure an upgrade host, open an upgrade socket or submit an upgrade request.

Use the [workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md). Leave PARITY_TARGET unset. Run the following commands separately on Ghost with PARITY_WORKER unset, then run `pnpm build` and repeat with PARITY_WORKER set to 1. Keep mail, identifiers, credentials, logs and captures private.

~~~sh
pnpm parity test/upgrade-status.test.ts --mode strict
pnpm parity test/upgrade-status.test.ts --mode changed-status
pnpm parity test/upgrade-status.test.ts --mode changed-job
pnpm parity test/upgrade-status.test.ts
pnpm parity test/staff-session.test.ts
pnpm parity test/staff-guards.test.ts
pnpm parity test/admin-tokens.test.ts
~~~

Run the focused local controls once.

~~~sh
pnpm --filter @ghostflare/worker exec vitest run test/upgrade-status.test.ts test/admin-token.test.ts
~~~

Changing the first copied status and changing the first job state failed only **Default upgrade status** and **Unknown job**, respectively. Strict and restored runs agreed. The [focused tests](../../apps/worker/test/upgrade-status.test.ts) exercise the response fields and role and label boundaries. The adjacent credential tests include the [key refresh comparison](../../packages/parity/test/admin-tokens.test.ts). Its separate action history difference remains open.

## Review and limits

Independent review checked the dispatch boundary, role changes, validation order and response fields. The earlier probe of a malformed percent escape stopped before a request. Invalid URI transport, shared request limits, configured hosts, upgrade actions, outages, retries and Admin presentation remain unverified.
