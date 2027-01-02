# Test newsletter recipients

2 January 2027 · [#352](https://github.com/lukonik/ghostflare/issues/352) · [G08h](../gaps.md#g08) · Requires #34, #35 and #120

**A filtered address still produced a provider request on Ghost.** The local receiver refused three empty submissions. The Worker accepted one of the three forms and refused the others before contacting the receiver. No provider outside the fixture was used.

The [pinned test path](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/email-previews.test.js) calls [sendTestEmail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-controller.js). The [sending service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-service.js) filters addresses, but its early return for an empty recipient list depends on exclusion accounting. The proof did not take that shortcut. The [Mailgun client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/mailgun/mailgun-client.js) builds the recipient list from the variables map. Compare the Worker’s [preview handler](../../apps/worker/src/posts/email-preview.ts) and [delivery guard](../../apps/worker/src/posts/delivery.ts).

## What reached the receiver

The [comparison](../../packages/parity/test/newsletter-mailbox.test.ts) used a fresh Owner, one existing free subscriber, a draft and a new request budget. Each request contained one synthetic input. The [receiver](../../packages/parity/staff-mail.ts) counted each raw POST before parsing. It separately counted multipart forms with no To, CC or BCC field and exactly one empty recipient variables object. Its original single-recipient guard still refused such requests.

| Input in order | Ghost response | Ghost raw / empty / accepted so far | Worker response | Worker raw / empty / accepted so far |
| --- | --- | --- | --- | --- |
| Ordinary unregistered mailbox | 204 | 1 / 0 / 1 | 204 | 1 / 0 / 1 |
| Consecutive dots | 422 EmailError | 2 / 1 / 1 | 204 | 2 / 0 / 2 |
| Display name | 422 EmailError | 3 / 2 / 1 | 422 ValidationError | 2 / 0 / 2 |
| One-member group | 422 EmailError | 4 / 3 / 1 | 422 ValidationError | 2 / 0 / 2 |

Successful responses were empty. Every parsed proof went to its submitted reserved mailbox, had a local receipt and disabled open and click tracking. Ghost mapped the receiver’s refusal to `BULK_EMAIL_SEND_FAILED` with provider context and details. Worker validation had no provider details. Every reread preserved the private draft, revision, content, subscriber and subscription. No list post, stored edition, waiting request or subscriber delivery appeared.

## Reproduce

Use the [local harness](../../packages/parity/README.md) and fresh disposable publications. Leave `PARITY_TARGET` unset. Run on Ghost 6.85.0 with `PARITY_WORKER` unset first, then on the local Worker after `pnpm build` with `PARITY_WORKER=1`. Use the isolated loopback receiver, synthetic addresses and local images only. Leave `PARITY_SCHEDULE_SQLITE` unset for the MySQL proof and restart fixtures. The Worker uses local D1. Do not point the harness at a live provider or resend a captured proof.

~~~sh
pnpm parity test/newsletter-mailbox.test.ts --mode strict
pnpm parity test/newsletter-mailbox.test.ts --mode changed-requests
pnpm parity test/newsletter-mailbox.test.ts --mode changed-recipient
pnpm parity test/newsletter-mailbox.test.ts
pnpm parity test/newsletter-test-send.test.ts test/newsletter-null-receipt.test.ts test/newsletter-analytics.test.ts
~~~

Strict mode retains the Ghost observations. The mutations increment the copied raw count for consecutive dots or replace only the control’s parsed recipient classification.

Ghost passed strict mode. The Worker reported 14 mismatches across the three later inputs, including repeated cumulative counts. Both mutations failed only at their named checks on each target. Both restored runs, the original draft test and newsletter analytics passed.

## Review and limits

Independent review checked the distinction between an empty envelope and no request, the unchanged receiver guard and isolation. The reviewer also verified the change to stop immediately on a failed ordinary proof. Subsequent comparisons can collect several differences.

The first integrated Ghost run of the separate [restart control](G08c-null-receipt.md) counted three raw provider requests instead of two during a post-restart tick. That assertion stopped the run before the corresponding attempt and acceptance reads. The raw counter also includes other provider paths. The extra request is unexplained. On a fresh isolated publication the unchanged control passed with two requests, two attempts and two acceptances at every checkpoint. No accepted submission was manually retried. Recheck the raw count on future runs.

The local refusal describes this receiver. Real provider handling, direct queue inspection, international domains, UI validation and a change to the Worker’s delivery policy remain open. Preserve the [original proof checks](G08f-test-send.md) and [null receipt comparison](G08c-null-receipt.md).
