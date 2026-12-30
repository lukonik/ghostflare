# G08d · Temporary newsletter failures after delivery

30 December 2026 · [#342](https://github.com/lukonik/ghostflare/issues/342) · Requires #38 through #35 · [G08](../gaps.md#g08)

**The counts agree, but only Ghost lets the Owner inspect the delay.** Both publications showed one submission, zero failed recipients and one eventual delivery. Ghost still showed the temporary failure after delivery. The Worker returned 404 on each of the three detail requests.

## One recipient and one edition

The [comparison](../../packages/parity/test/newsletter-temporary-failure.test.ts) adapts the pinned [staff failure and included recipient checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/emails.test.js#L356-L389). The Owner subscribed one synthetic member and published to that newsletter. The loopback receiver captured one accepted submission. Each site used its own edition and captured message identity. The first event carried a temporary 450 and a unique marker. The second reused the event unchanged. Delivery followed five seconds after the failure in event time.

| After | Ghost 6.85.0 | Local Worker | Failed / delivered on both |
| --- | --- | --- | --- |
| Temporary failure | One event processed. Staff read 200 with one 450. | Enriched event 400, supported fields 204. Staff read 404. | 0 / 0 |
| Replay | Zero new events. Staff read 200 with the same 450. | Same 400 and 204. Staff read 404. | 0 / 0 |
| Delivery | One event processed. Staff read 200 with the original 450 and the delivery time. | Delivery 204. Staff read 404. | 0 / 1 |

Ghost's [poller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-analytics/email-analytics-service.ts#L646-L669) advances the cursor by one second after consuming a complete window. The [local receiver](../../packages/parity/staff-mail.ts#L142-L152) accepted all three fixture updates and filtered by that window. This replay checks the next poll. It does not exercise a second database write for the duplicate. The [batch processor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-analytics/newsletter-email-analytics-batch-processor.js#L205-L225) and [failure storage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/newsletter-email-event-storage.js#L148-L217) keep the diagnostic separate from the recipient failure timestamp. Staff saw one matching event, code, severity, marker, failure time and recipient throughout. The recipient had no failure timestamp. Only the last read showed the exact delivery time.

The [Worker adapter](../../apps/worker/src/analytics/newsletters.ts#L19-L41) rejects the event with the added provider ID and delivery detail. The authenticated projection carries message identity, type, time and severity. Temporary failures return 204 before the event write. The [Admin email route](../../apps/worker/src/auth/index.ts#L237-L238) omits the failure suffix. To check storage independently of the 404, a read-only D1 query found one submitted recipient for this edition with no failure time. Its delivery time became present only on the last read. The scoped schema search found no matching failure or bounce table or recipient diagnostic column. This conclusion covers the tested adapter and store only.

## Reproduction and review

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) with disposable local publications, loopback capture and free ports 28547–28548 and 2558–2559. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Build with `pnpm build`, set PARITY_WORKER to 1 and repeat for the Worker. Keep all logs private.

~~~sh
pnpm parity test/newsletter-temporary-failure.test.ts --mode strict
pnpm parity test/newsletter-temporary-failure.test.ts --mode changed
pnpm parity test/newsletter-temporary-failure.test.ts --mode changed-delivery
pnpm parity test/newsletter-temporary-failure.test.ts
pnpm parity test/newsletter-analytics.test.ts
~~~

Strict mode expects all three staff reads to return 200. Ghost passed. The Worker failed only these three checks. Ordinary mode records the three missing responses. Changing the replay copy to 451 on Ghost or to a successful detail response on the Worker failed the replay check. Changing the copied delivered count to zero separately failed the final count. The restored comparisons and adjacent analytics controls passed.

Independent review verified the poll cursor, recipient identity, enriched rejection, supported projection, early return before storage and the limits of the read-only D1 inspection. Keep diagnostic retention, other provider fields, permanent failures, suppression and replay within a single poll open. No runtime, schema or policy change and no exception.
