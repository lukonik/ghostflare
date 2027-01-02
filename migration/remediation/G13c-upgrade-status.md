# G13c · Upgrade status without a configured host

30 December 2026 · [#351](https://github.com/lukonik/ghostflare/issues/351) · Requires #43 · [G13](../gaps.md#g13)

**Ghost reports that upgrades are unavailable. The Worker has no matching status or job route.** Guests received 403 on both publications.

The [default adapter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/upgrade/NoopUpgradeAdapter.ts) returns an unsupported status and an unknown job. The [Admin controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/upgrades.ts) checks permission and validates the job identifier. The [comparison](../../packages/parity/test/upgrade-status.test.ts) adapts the [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/upgrades.test.ts) to the default configuration. It verifies the Owner profile before and after the sequence, uses a fresh valid UUID for both lookups and disables redirects.

| GET in order | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Status | 200, supported false, reason `not-configured` | Empty 404 |
| Unknown job, twice | 200, only the requested ID and state `unknown` | Empty 404 twice |
| Status again | Same 200 and reason | Empty 404 |
| Anonymous status and job | 403, one NoPermissionError without job or staff data | Same |

Each successful response had only an upgrades array with one object. Ghost used private, no-store JSON for all six reads. Both Worker guest refusals matched. Its four signed-in requests fell through the [Admin dispatcher](../../apps/worker/src/auth/index.ts) without content type or cache headers. No request started an upgrade.

## Reproduce the earlier result

These commands describe the comparison at [the earlier revision](https://github.com/lukonik/ghostflare/commit/f60052e6b817752b8bd61341247c8e6dcd7e8ff9). The four signed-in GETs now agree. For the current checks see [#366](G13c-default-upgrade-reads.md#reproduce).

Use the [workspace](../../docs/workspace.md), Chrome and [reference](../../docs/reference.md) with disposable installations, isolated mail and free ports 28183–28184 and 2372–2373. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Never set an upgrade host or connect a socket.

~~~sh
pnpm parity test/upgrade-status.test.ts --mode strict
pnpm parity test/upgrade-status.test.ts --mode changed-status
pnpm parity test/upgrade-status.test.ts --mode changed-job
pnpm parity test/upgrade-status.test.ts test/staff-session.test.ts
~~~

Build with `pnpm build`, set PARITY_WORKER to 1 and run

~~~sh
pnpm parity test/upgrade-status.test.ts --mode strict
pnpm parity test/upgrade-status.test.ts --mode diagnostic
pnpm parity test/upgrade-status.test.ts --mode diagnostic-changed-status
pnpm parity test/upgrade-status.test.ts --mode diagnostic-changed-job
pnpm parity test/upgrade-status.test.ts --mode diagnostic
pnpm parity test/upgrade-status.test.ts test/staff-session.test.ts
~~~

Ordinary and strict runs retain the four Worker differences. Diagnostic mode checks the empty responses. Changing the first copied status or the first copied lookup independently failed only the named check on each target. The staff session control passed on both. Independent review checked the default adapter, exact envelopes, repeated identity, private denials and GET-only upgrade traffic. Other roles, configuration, host failures, requests, retries and Admin recovery remain separate. No runtime change or exception.
