# Local newsletter acceptance without a receipt

30 December 2026 · [#341](https://github.com/lukonik/ghostflare/issues/341) · [G08c](../gaps.md#g08) · Stories 11, 13, 14, 23 and 26 · Requires #35

**Two editions reached the local receiver exactly once each.** Only the edition accepted without a receipt showed a different staff result. Neither publication submitted it again.

## What the Owner saw

The [local receiver](../../packages/parity/staff-mail.ts) recorded each acceptance before replying with HTTP 200. One reply carried a normal provider ID and the second carried a null ID. The editions had distinct subjects and IDs and the same single synthetic recipient. This response is distinct from an explicit refusal or a connection closed without a response.

| Observation at all four checkpoints | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Ordinary receipt | Submitted, one of one completed, zero seconds remaining | Same |
| Null ID | Submitted, one of one completed, zero seconds remaining | Failed during submission, zero of one completed, no time estimate |
| Retry eligibility on the null ID | No retry field | Explicitly false |
| Published post with the null ID | One saved submitted edition counting one member | One saved failed edition counting one member |
| Requests, attempts and acceptances | Two each, one per subject, none waiting | Same |

The [provider](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/mailgun-email-provider.js#L168) accepts a null ID. The [batch service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L1534-L1556) saves the submitted batch and [buildSendingStatus](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-status.ts#L55-L64) reports terminal progress from the recipient count. The [Worker](../../apps/worker/src/posts/delivery.ts#L129-L150) requires a nonempty string receipt. It treats the reply as uncertain.

The [comparison](../../packages/parity/test/newsletter-null-receipt.test.ts) reads both editions before restart, after restart and after two further ticks. It keeps the origin, receiver and storage. A separate post scheduled twenty minutes ahead keeps a future job registered at boot. The one-minute and six-minute slots have nothing due. The post stayed scheduled without an edition. Ghost used a local MySQL relay, and the Worker used local D1 and the scheduled handler. No accepted recipient was manually retried.

## Reproduce and review

Use the [workspace](../../docs/workspace.md) and [disposable reference](../../docs/reference.md) with free ports 28640–28641 and 37490–37491. Leave PARITY_TARGET, PARITY_SCHEDULE_SQLITE and PARITY_WORKER unset for Ghost. Use only the loopback receiver. Build with `pnpm build`, set PARITY_WORKER to 1 and repeat. Keep all captures, identities and messages private.

~~~sh
pnpm parity test/newsletter-null-receipt.test.ts --mode strict
pnpm parity test/newsletter-null-receipt.test.ts --mode changed-status
pnpm parity test/newsletter-null-receipt.test.ts --mode changed-attempts
pnpm parity test/newsletter-null-receipt.test.ts
pnpm parity test/newsletter-delivery.test.ts -t "Newsletter restart"
pnpm parity test/newsletter-temporary-failure.test.ts
~~~

Strict mode requires the Ghost result. The Worker differed only on the null-ID status and saved edition at each checkpoint, eight differences in total. After restart, changing the copied status to pending or increasing the copied attempt count to three failed only its corresponding check on each site. Restored diagnostic runs, the two restart controls and the [temporary failure comparison](G08d-temporary-failure.md) passed. The Worker also passed `pnpm parity test/newsletter-delivery.test.ts -t "Retry a throttled submission"` on 2524–2525, including the disconnected outcome.

Independent review checked acceptance order, the other fixture consumers, restart continuity and absence of extra attempts. This establishes local submission behavior only. Leave receipt policy, enqueue interruption, deletion, retention, real delivery and provider behavior open. No runtime change or exception.
