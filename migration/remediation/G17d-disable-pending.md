# Disable one automation with pending steps

2 January 2027 · [#383](https://github.com/lukonik/ghostflare/issues/383) · [G17d](../gaps.md#g17) · Requires #31 and #35

**Ghost cancelled the two eligible steps. The fresh claim stayed pending.** The Worker advertised the enabled feature but returned 404 for the Owner’s list, detail and edit.

## Isolation and setup

The [comparison](../../packages/parity/test/automation-disable.test.ts) uses the [pinned service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/automations/service.ts), [Admin endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/automations.ts) and [repository cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/automations/database-automations-repository.test.ts#L1812). Its disposable process blocks both polling subscriptions and the initial dispatch during startup. It retains ordinary API and database behavior. The local HTTP forwarder has one fixed destination and no database volume. Before setup and every SQL operation the test verifies the boot marker, lack of a default route, local SQLite and loopback mail configuration.

With the feature initially off, the Owner’s list returned 404 on Ghost. After enabling it, the list returned 200 and a guest edit returned 403. Only then did the fixture add two active definitions with wait actions. Four synthetic steps were due in 2099. No polling, real enrollment or delivery took place.

## Stored results

A second guest edit returned 403 without a change. The Owner’s PUT returned 200. A fresh read agreed with the inactive status and update time. The [repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/automations/database-automations-repository.ts#L1428) cancels eligible pending rows in the transaction that updates the definition.

| Step before the PUT | Ghost after the PUT |
| --- | --- |
| No lock | Automation disabled, lock fields null |
| Claim from 2020 | Automation disabled, lock fields cleared |
| Claim under 30 seconds old | Identical pending row including claim |
| Pending on the other definition | Identical row, definition still active |

The two finish times matched the update times inside the edit window to the second. Start and attempt fields survived. The fresh claim remained far inside the 30-minute cutoff.

On the Worker, [Admin access](../../apps/worker/src/worker.ts) still denied the guest with a 403 NoPermissionError. The local D1 schema contained no automation tables. All three Owner responses were empty. No Worker lock or cancellation behavior could be tested.

## Reproduce and review

Use [local setup](../../docs/workspace.md), the cached [reference image](../../reference/compose.yaml) and free loopback port 28383. Unset PARITY_TARGET and PARITY_WORKER. Run `pnpm parity test/automation-disable.test.ts --mode strict` and repeat with `changed-cancel`, `changed-claim` and then no mode. Run `pnpm build`, set PARITY_WORKER=1 and use `strict`, `changed-omission`, `changed-denial` and no mode.

Strict mode exposed the three missing Worker responses. The altered Ghost copies lost a cancellation and a fresh lock separately. The altered Worker copies replaced the Owner omission and guest denial with success separately. Each failed its own check. Restored runs passed. The adjacent `newsletter-directory.test.ts` checks covered default and beta settings at both widths. Run its Ghost controls with polling disabled and the same isolation checks.

Independent review checked startup before seeding, claim age, the unrelated definition and the limits of the missing route. The earlier failed startups preceded fixture writes. The corrected wrapper returns the loaded module and uses a loopback forwarder. Builder, execution, actual interruptions, delivery and analytics remain open.

The [manifest](../manifest.json) and [audit](../audit/remediation.mjs) trace startup isolation, permission checks and stored step changes. The audit assigns the automation comparison to #383.
