# Create an unconnected tier with a null trial

2 January 2027 · [#404](https://github.com/lukonik/ghostflare/issues/404) · [G16d](../gaps.md#g16) · Requires [#393](G16d-trial-create.md) and [#361](G16d-clear-trial.md)

**An Owner can now create a tier with `trial_days: null`. Both the creation response and a fresh read return numeric zero.** The [original comparison](G16d-trial-create.md) and its strict rerun recorded a Worker 422 at this step. The refusal left the directory unchanged without invalidation.

## Input and readback

The pinned [input serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/tiers.js) passes a present trial value to the [tier service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/tiers/tiers-api.js). The [tier model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/tiers/tier.js) defaults the creation value to zero. An edit checks presence before calling the setter. The [upstream edit tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/tiers.test.js) include clearing a trial.

The [Worker input schema](../../apps/worker/src/auth/tiers.ts) now shares the null conversion across both writes. The field remains optional. The [parser checks](../../apps/worker/test/tier-trial-edit.test.ts) preserve numbers and absence and reject the strings `"0"` and `"7"`, an empty string, false, an array and an object. No other coercion or change to D1 validation was needed.

| Owner input | Creation and independent read on both sites |
| --- | --- |
| Omitted | 0 |
| Numeric zero | 0 |
| Numeric seven | 7 |
| Explicit null | 0 |

All four writes returned 201, invalidated `/*` and created distinct IDs. Each 200 detail read retained the ID, public active paid tier, USD prices 800 and 8000, two ordered benefits and numeric trial without invalidation. The [comparison](../../packages/parity/test/tier-trial-create.test.ts) checked the entire directory after each attempt. Each Author and guest attempt returned 403 with its own permission or authentication error, no invalidation and no change to the directory.

On [edit](../../packages/parity/test/tier-trial-edit.test.ts), omission preserved seven. So did the two denied null edits. An authorized null cleared the trial, and subsequent seven and zero edits survived rereads.

## Reproduce

Use disposable publications with local capture and no connected provider. Reserve 28379–28380, 28461–28462 and 2396–2397. Run with `PARITY_TARGET` and `PARITY_WORKER` unset on sealed Ghost 6.85.0. Build with `pnpm build` and repeat with `PARITY_WORKER=1`. Keep the Owner filter on the last command.

~~~sh
pnpm parity test/tier-trial-create.test.ts --mode strict
pnpm parity test/tier-trial-create.test.ts --mode changed-create
pnpm parity test/tier-trial-create.test.ts --mode changed-saved
pnpm parity test/tier-trial-create.test.ts
pnpm parity test/tier-trial-edit.test.ts --mode strict
pnpm parity test/tier-admin.test.ts -t "An Owner creates a tier"
~~~

## Review and limits

The copied 422 for numeric zero and the string substituted for the saved seven each failed only their respective check. Both strict and restored runs passed. Independent review checked the shared partial schema, the omitted edit and both lower privilege refusals.

Independent visual review of two 1280 × 800 pairs found the tier name and prices visible on both forms. Ghost showed a two-column form with a plan preview, trial and welcome controls. The narrower Worker form showed none of those controls in the captured view. The same selected tier appeared as a chip on Ghost and a checked option on the Worker. The API reads establish the saved values.

The adjacent [Owner control](../../packages/parity/test/tier-admin.test.ts) created a tier, restricted a draft, reloaded it and previewed by tier slug. The grant scenario was excluded. Connected billing, subscriptions, grants, activation and other falsy inputs remain separate.
