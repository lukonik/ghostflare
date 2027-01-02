# Count provider requests through a newsletter restart

2 January 2027 · [#388](https://github.com/lukonik/ghostflare/issues/388) · [G08c](../gaps.md#g08) · Requires [#341](G08c-null-receipt.md) and [#352](G08h-proof-recipients.md#review-and-limits)

**Both publications made exactly two message requests for two accepted editions.** The extra raw request previously seen in #352 did not recur. Its cause remains unknown.

## What the receiver measures

The [local receiver](../../packages/parity/staff-mail.ts) preserves both increments of the raw counter. It also counts the method and fixed route category at each increment, then counts successful parsing independently. These new counters retain no paths, addresses or payloads. A GET on a separate test receiver’s events route returned 405 and counted as one raw request. Submissions, parses, attempts, waits and acceptances all stayed at zero. That receiver was closed before the edition sequence.

The [restart comparison](../../packages/parity/test/newsletter-null-receipt.test.ts) verifies each count, recipient and subject sequence, outcome and receipt presence before the original exact raw assertion. A real discrepancy stops the run before another edition, restart or tick. Each run uses new publications.

| Checkpoint on each target | Raw requests | Message POSTs | Parsed | Attempts | Accepted | Other requests |
| --- | --- | --- | --- | --- | --- | --- |
| First edition with receipt | 1 | 1 | 1 | 1 | 1 | 0 |
| Second edition with null receipt, before restart | 2 | 2 | 2 | 2 | 2 | 0 |
| After restart | 2 | 2 | 2 | 2 | 2 | 0 |
| After one minute | 2 | 2 | 2 | 2 | 2 | 0 |
| After six minutes | 2 | 2 | 2 | 2 | 2 | 0 |

Ghost used the Mailgun category and the Worker used the local bulk endpoint. Nothing waited. The unrelated future job stayed scheduled. Neither accepted edition was retried.

The [pinned provider](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/mailgun-email-provider.js#L168) preserves null. The [batch service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L1534-L1556) records submission. The [Worker](../../apps/worker/src/posts/delivery.ts) requires a nonempty ID for confirmation. Across all four two-edition checks the ordinary edition matched. Ghost reported the second as submitted, with one completed recipient. The Worker showed a submission failure with zero completed and retry disabled. The persisted edition differed at all four checks too.

## Reproduce and review

Use the [local reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) with no external target. Run Ghost first with an isolated MySQL and mailbox network, a loopback relay and no outbound route before or after recreation. Leave PARITY_WORKER unset. Run `pnpm parity test/newsletter-null-receipt.test.ts` with `--mode strict`, `changed-messages`, `changed-other`, `changed-status`, `changed-attempts` and then no mode. Build with `pnpm build` and repeat with PARITY_WORKER=1. Never resume a used edition.

The new mutations independently incremented the copied POST and events GET after restart. Each failed only the matching bucket. The earlier status and attempt changes remained detectable. Restored comparisons passed. Adjacent checks used `newsletter-mailbox.test.ts` and `newsletter-delivery.test.ts -t "Newsletter restart"` on both targets, plus `newsletter-delivery.test.ts -t "Retry a throttled submission"` on the Worker. Only the refused throttle is retried in that control.

Independent review checked raw count preservation, fixed categories, actual acceptance guards and separate copied failures. Production behavior is unchanged. Keep the eight strict differences, earlier unexplained count, interrupted enqueue and retention open.

The [manifest](../manifest.json) and [audit](../audit/remediation.mjs) trace request classification, receipt history and saved edition state. The null receipt test remains assigned to #341.
