# An explicit null trial when creating a tier

2 January 2027 · [#393](https://github.com/lukonik/ghostflare/issues/393) · [G16d](../gaps.md#g16) · Requires [#361](G16d-clear-trial.md) through #41 and #32 via #33

**An Owner who submits `trial_days: null` gets a new tier with zero days on Ghost. The Worker returns 422 and creates nothing.** The [verified edit](G16d-clear-trial.md) still clears an existing trial on both targets.

## Creation and persistence

The [Admin endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/tiers.js) sends the creation input through [TiersAPI.add](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/tiers/tiers-api.js). [Tier.create](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/tiers/tier.js#L276) defaults the trial to zero. The [Worker handler](../../apps/worker/src/auth/tiers.ts) accepts an optional number for creation. Only its edit schema translates explicit null to zero.

The [paired check](../../packages/parity/test/tier-trial-create.test.ts) extends the [pinned tier cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/tiers.test.js) on a publication without a billing provider. Before each Owner request, an invited Author and an independent guest sent the same input. The Author received the permission error and the guest received the authentication error. All eight denials per site were 403 without invalidation. Each fresh Owner listing still matched the preceding state.

| Owner POST input | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Field omitted | 201, number 0 | Same |
| Number 0 | 201, number 0 | Same |
| Number 7 | 201, number 7 | Same |
| Explicit null | 201, number 0 | 422 ValidationError with null context, no invalidation, unchanged directory |

Each 201 had a new ID and `X-Cache-Invalidate: /*`. An independent GET returned the same number, prices, visibility and two benefits. After every attempt the complete listing retained the earlier entries with their own benefits and trials. Reads did not invalidate the cache.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md), Chrome and isolated loopback mail. Leave `PARITY_TARGET` unset. Run the commands separately on fresh disposable Ghost installations with outbound traffic blocked and `PARITY_WORKER` unset. Then run `pnpm build` and repeat with `PARITY_WORKER=1`. Keep logs, identities, messages, credentials and captures private. Use 28379–28380 for creation, 28461–28462 for editing and 2396–2397 for the adjacent Admin flow.

~~~sh
pnpm parity test/tier-trial-create.test.ts --mode strict
pnpm parity test/tier-trial-create.test.ts --mode changed-create
pnpm parity test/tier-trial-create.test.ts --mode changed-saved
pnpm parity test/tier-trial-create.test.ts
pnpm parity test/tier-trial-edit.test.ts
pnpm parity test/tier-admin.test.ts -t "An Owner creates a tier"
~~~

Strict mode failed only on the Worker’s null creation status. Substituting 422 on a copied zero creation and converting the saved seven to a string each failed only its own assertion on both targets. Ordinary reruns and the edit and preview controls passed.

In the adjacent 1280 × 800 captures, both forms displayed the same tier name and prices with focus on the yearly price. Ghost showed a two-column form with a preview and disabled trial and welcome controls. The Worker’s narrower form omitted those controls and the inline preview. The phone layout remains unchecked.

Independent review checked the distinction between creation and editing and the two role denials. The adjacent Admin run selected only Owner creation and preview. No runtime change, grant, activation, payment or exception. The creation difference remains open.
