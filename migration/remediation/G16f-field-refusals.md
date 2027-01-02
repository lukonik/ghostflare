# G16f · Refuse private and unknown member fields

2 January 2027 · [#365](https://github.com/lukonik/ghostflare/issues/365) · Phase 8.5 · Requires #31 · [Open scope](../gaps.md#g16)

## What the comparison showed

The synthetic Owner and reader used independent sessions. A separate guest received 204 on the ordinary profile read on both sites. The Owner requested two short text definitions with member access set to write and none.

| Setup response | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Writable definition | 201 | Empty 404 |
| Staff-only definition | 201 | Empty 404 |
| Anonymous field list | 401 UnauthorizedError | Empty 404 |
| Signed-in field list | 200 | Empty 404 |

Ghost supplied distinct keys. A staff update set separate values. The Owner saw both on reread. The member saw only the writable definition and value. Using the publication’s origin, the member tried to set the private key and then a nonexistent key. Each returned 422 with a single ValidationError. The message was `Unknown custom field: custom.<key>` and the property was `metafields.custom.<key>`. Neither refusal disclosed the other key, stored text, submitted value or account details checked by the test. Fresh staff and reader projections stayed unchanged after each attempt.

The Worker’s [staff directory](../../apps/worker/src/auth/audience.ts) and [reader preferences](../../apps/worker/src/members/preferences.ts) support the ordinary account controls. All four field setup results differed in strict mode. With no returned definitions, field writes, disclosure on refusal, access filtering and persistence could not be measured. The 404s establish no authorization or storage behavior. Other field types, namespaces, UI, import, export and checkout remain open.

## Reproduce

The [comparison](../../packages/parity/test/member-field-refusal.test.ts) follows [custom-fields.test.ts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/custom-fields.test.ts), [values-service.ts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members-metafields/metafields/values-service.ts). Use the [workspace prerequisites](../../docs/workspace.md) with Chrome, disposable Ghost 6.85.0 and local D1. Leave ports 28157–28158 free for the scenario. Keep mail, provider traffic and browser access local. Use a sealed reference network, synthetic accounts and a private directory for results. Never publish raw output, captures or credentials.

Run from the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. After the reference sequence, run `pnpm build`, set `PARITY_WORKER=1` and repeat the sequence. Each command starts a fresh fixture. Inspect the expected failures individually.

```sh
pnpm parity test/member-field-refusal.test.ts --mode strict
pnpm parity test/member-field-refusal.test.ts --mode changed-setup
pnpm parity test/member-field-refusal.test.ts --mode changed-guest
pnpm parity test/member-field-refusal.test.ts
pnpm parity test/member-preferences.test.ts
```

Changing the copied staff-only creation status failed setup on each site. An independent guest profile change from 204 to 200 failed on both before any field operation. Strict mode requires the Ghost observations. The restored run separately checks the measured behavior of each site.

## Independent review

Independent review checked projection isolation, disclosure assertions and the distinction between setup and refusal. The anonymous profile check exercises an available endpoint on both sites. This comparison changes no production behavior and approves no exception.
