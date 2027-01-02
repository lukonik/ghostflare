# G02b · Attribute an integration key refresh

2 January 2027 · [#368](https://github.com/lukonik/ghostflare/issues/368) · Phase 8.5 · Requires #18 and #40 · [Open scope](../gaps.md#g02)

## What the comparison showed

The Owner’s current user ID and role were checked independently. The integration case filtered actions by each returned resource ID with the actor included. One authorized refresh replaced the Admin secret while preserving its key ID and both the ID and secret of the sibling Content key.

| Filtered read | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Admin key before | 200, zero refreshes | 404 |
| Content key before | 200, zero refreshes | 404 |
| Admin key after | 200, one refresh by the Owner | 404 |
| Content key after | 200, zero refreshes | 404 |

All four Ghost responses were private JSON. Listed resources matched the selected API key. The refresh had user actor type, matching actor ID and matching included user. The model records a refreshed action when the secret changes. The [Worker refresh](../../apps/worker/src/auth/credentials.ts) and [database operation](../../packages/database/src/api-keys.ts) replace the selected credential. None of the four action responses supplied the private directive, JSON header or a usable list. There is no measured Worker event count or actor. An absent read cannot settle what is stored.

Comparison happens after the original scope, old and new credential, sibling, deletion and draft controls. Both sites passed those controls and the separate staff role and blocklist case. Other actions, built-in integrations, staff audit rights and persistence remain open.

## Reproduce

The [comparison](../../packages/parity/test/admin-tokens.test.ts) follows [api-key.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/api-key.js), [actions.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/actions.js), [integrations.test.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/integrations.test.js). Use the [workspace prerequisites](../../docs/workspace.md) with Chrome, disposable Ghost 6.85.0 and local D1. Leave ports 2530–2531 free for the scenario. Keep mail, provider traffic and browser access local. Use a sealed reference network, synthetic accounts and a private directory for results. Never publish raw output, captures or credentials.

Run from the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. After the reference sequence, run `pnpm build`, set `PARITY_WORKER=1` and repeat the sequence. Each command starts a fresh fixture. Inspect the expected failures individually.

```sh
pnpm parity test/admin-tokens.test.ts --mode strict
pnpm parity test/admin-tokens.test.ts --mode changed-actor
pnpm parity test/admin-tokens.test.ts --mode changed-sibling
pnpm parity test/admin-tokens.test.ts --mode changed
pnpm parity test/admin-tokens.test.ts
```

On Ghost, losing the copied attribution and adding a sibling refresh failed separately. On the Worker, changing each unavailable post-refresh status from 404 to 503 failed its own status check. Event-level mutations were unreachable there. The original changed mode independently detected the copied demoted staff result. Both credential tests ran in every mode. Strict mode requires the Ghost observations. The restored run separately checks the measured behavior of each site.

## Independent review

Review preserved the original credential checks and the separate staff mutation. Normal Worker runs assert the unavailable shape. Strict runs compare all four reads to Ghost without inferring storage. This comparison changes no production behavior and approves no exception.
