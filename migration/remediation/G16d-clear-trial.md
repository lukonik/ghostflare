# Clear a tier trial

2 January 2027 · [#361](https://github.com/lukonik/ghostflare/issues/361) · [G16d](../gaps.md#g16) · Requires #41 and #32 through #33

**An Owner can clear a tier’s trial by sending `{"tiers":[{"trial_days":null}]}` to `PUT /ghost/api/admin/tiers/{id}/`.** The edit and a fresh GET now both return the number zero. Omit the field to retain the saved trial.

The [pinned Admin test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/tiers.test.js#L155) sends an explicit null. [TiersAPI.edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/tiers/tiers-api.js) tests property presence before assigning the value. The [trialDays setter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/tiers/tier.js) calls `validateTrialDays`, which returns zero for null. The [Worker handler](../../apps/worker/src/auth/tiers.ts) now selects a separate edit schema after checking write permission. A missing field stays absent. Creation still requires a number when the field is supplied. Numeric validation and D1 writes use the existing path.

## Results

The [paired test](../../packages/parity/test/tier-trial-edit.test.ts) created a synthetic paid tier with seven days and two benefits. An Owner changed its name. An Author and a guest then independently attempted the null edit. The Owner reread the tier after every request.

| Operation | Ghost | Worker before this fix | Worker after this fix |
| --- | --- | --- | --- |
| Create, then rename without the trial field | 201 then 200, seven days | Same | Same |
| Author, then guest | Both 403 NoPermissionError, still seven | Same | Same |
| Owner sends null | 200, zero | 422 ValidationError, still seven | 200, zero |
| Restore seven, then send numeric zero | 200 for each, seven then zero | Same | Same |

Each successful write returned one tier as JSON and invalidated `/*`. Each GET returned 200 without invalidation. Refusals did not invalidate. The ID, slug, type, access, description, welcome page, ordered benefits, currency and prices remained unchanged within each fixture. Generated times were outside the comparison.

## Reproduce

Use the [local harness](../../packages/parity/README.md) and fresh disposable publications. Leave `PARITY_TARGET` unset. Run on Ghost 6.85.0 with `PARITY_WORKER` unset first, then on the local Worker after `pnpm build` with `PARITY_WORKER=1`. Use loopback ports 28461–28462 and the local invitation mailbox. To reproduce the original refusal, run the new comparison against a Worker built from d75fb66 in a separate checkout.

~~~sh
pnpm parity test/tier-trial-edit.test.ts --mode strict
pnpm parity test/tier-trial-edit.test.ts --mode changed-trial
pnpm parity test/tier-trial-edit.test.ts --mode changed-denied
pnpm parity test/tier-trial-edit.test.ts
pnpm parity test/tier-admin.test.ts -t "An Owner creates a tier"
~~~

The mutations respectively replace a copied saved zero with seven and the copied Author refusal with success. Check the [schema tests](../../apps/worker/test/tier-trial-edit.test.ts) with `pnpm --filter @ghostflare/worker exec vitest run tier-trial-edit`.

Strict and ordinary runs passed on both publications. Both changed copies failed only at the intended assertions on each site. The adjacent tier creation, draft restriction and preview scenario passed. The grant scenario was filtered out.

## Review and limits

Independent review checked the pre-fix response and saved value, permission checks before parsing, edit-only conversion and unchanged numeric and storage rules. The final test stops at the status mismatch on the old Worker. A separate pre-fix probe established the seven-day reread.

This covers configuration on an unconnected tier. No payment setup, checkout, grant or customer trial was needed. Trial controls in Admin, other coercions, other roles and existing subscriptions remain separate.
