# G08f and G15h · Moving a newsletter deadline and retrying a refusal

27 December 2026 · [#117](https://github.com/lukonik/ghostflare/issues/117) · [Cancellation](G08f-reschedule.md) · [Immediate retry](G15h-in-flight.md) · [Remaining work](../gaps.md#g08)

**Moving the date preserved the newsletter.** In both signup modes, Ghost 6.85.0 with MySQL and the [Worker at ceac4c7](https://github.com/lukonik/ghostflare/commit/ceac4c71572e39b00dae69ee7b7def18b1499cf5) kept the article private through its former deadline. After a partial failure at the new deadline, the Owner retried the same edition. Only the refused reader received another submission. No product change was needed.

## Expected and observed

The [shared cases](../../packages/parity/test/newsletter-delivery.test.ts) start on separate disposable sites. The Owner keeps Public in one case and saves Nobody in the other before scheduling a public draft. The primary newsletter has one free subscriber. The selected second newsletter has a different free subscriber and a complimentary subscriber. A fourth member subscribes to neither. The signup policy, its members-enabled flag, the four statuses and subscriptions and the active subscriber counts of one and two should stay unchanged. Both sites returned those values on every check.

| Step per policy | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 |
| --- | --- | --- |
| Schedule with the second list and default audience | 200, scheduled, selected list, filter `all`, no email | Same |
| PUT only `published_at` and the last `updated_at`, without query options | 200, date 25 minutes later, newer revision, same selection and no email | Same |
| Exercise the former deadline and check before the new deadline | Same schedule and revision, article and keyed slug both 404, no edition or attempt | Same |
| Publish at the new deadline and refuse the complimentary subscriber with HTTP 400 | Both reads 200, one accepted and one refused, failed during submission, retryable, one of two complete | Same |
| Owner sends `PUT /ghost/api/admin/emails/{id}/retry/` | 200 pending on the same ID, then submitted with two of two complete. One additional request to the complimentary subscriber | Same |
| Replay a minute later | Same published revision, email ID and progress. Three requests in total | Same |

Both directories counted zero posts on the primary list and one on the selected list throughout. Fresh Admin post and email reads checked the post, subject, list, audience and edition. Before publication the raw article and keyed Content API responses omitted the title and paragraph. After publication both returned them. The Content API also matched the post ID, URL, HTML and new publication instant. Comparing milliseconds permits equivalent UTC offsets.

The [loopback receiver](../../packages/parity/staff-mail.ts) counted raw requests separately from parsed submissions. At each observation no request was waiting. The check compares addresses and outcomes together, allowing either order for the initial two submissions. It checks the subject and both HTML and plaintext bodies. The free subscriber received one acceptance. The complimentary subscriber received one refusal followed by one acceptance. Neither control received a submission. Each site made six local requests over the two cases.

## Sources and timing

[Stories 11, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0006](../../docs/adr/0006-start-with-drizzle-and-d1.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. The [manifest](../manifest.json) records six operations in the Ghost group.

- [Post.onSaving](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L893-L935) retains the saved newsletter on a date edit. The [D1 trigger](../../packages/database/migrations/0032_scheduled_newsletters.sql) releases the selection only when the post leaves scheduled status.
- [PostScheduling](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/post-scheduling/post-scheduling.ts#L69-L88) replaces the old job. The [unit test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/post-scheduling/post-scheduling.test.js#L216-L228) checks that the new deadline gives the job a different identity. The [adapter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/scheduling/scheduling-default.ts#L81-L101) marks the old job for deletion. The [test clock](../../packages/parity/ghost-clock.cjs) deliberately invokes that stale callback.
- [Ghost’s callback](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-scheduling.js#L55-L103) checks the current status and date. It returned zero publications at the old deadline and seven minutes before the new one, one at the new deadline and zero on replay. One minute early the test advanced Ghost’s clock without a callback because the endpoint accepts requests within five minutes. The [Worker fixture](../../packages/parity/worker-target.ts) supplied a tick at each checkpoint, including one minute early. [D1](../../packages/database/src/index.ts) rechecks the revision, date and list before publication.
- [SendingStatusService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-status-service.ts#L22-L72) reports progress and retry eligibility. [EmailService.retryEmail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L398-L436) claims a failed edition. [BatchSendingService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L1528-L1596) skips submitted batches, as in the [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/email-service/batch-sending-service.test.js#L1282-L1303). The Worker [reports progress](../../apps/worker/src/posts/newsletter.ts), [resets failed recipients](../../packages/database/src/newsletters.ts) and [claims submissions individually](../../apps/worker/src/posts/delivery.ts).

## Reproduce

Use the [workspace prerequisites](../../docs/workspace.md), Docker and Chrome. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. Keep ports 37480 and 37481 free. The [timed Ghost fixture](G15h-scheduled.md#reference-configuration) uses MySQL and one recipient per batch. The complimentary tier fixture needs no payment client.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Move a newsletter deadline' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t 'Move a newsletter deadline' --reporter=verbose --mode changed
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/scheduling-api.test.ts test/scheduling-admin.test.ts test/editorial-permissions.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/newsletter-limit.test.ts test/subscription-policy.test.ts test/subscription-controls-api.test.ts --reporter=verbose
        pnpm parity test/publication-webhooks.test.ts test/webhook-permissions.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Changed mode attributes the third request to the reader whose first submission succeeded. The request count stays at three. Both policies on both sites failed at **Scheduled newsletter recipients and outcomes** and passed with the original observation restored. Use the [#115 commands](G15h-scheduled.md#reproduce) for reference smoke, content, workspace and migration checks.

## Review and limits

The first Ghost run saved both new dates but failed both revision checks. Its controlled clock had stayed frozen between saves. The fixture now advances that clock without firing a job, leaving more than ten minutes before the original deadline. Independent review confirmed the cause and prompted another check that the published revision is a valid timestamp later than the edited schedule. A missing timestamp can no longer pass by differing from the previous value.

Both sites passed 13 shared delivery cases and 16 cases in ten adjacent files. The Worker passed two additional delivery cases. All 25 content observations agreed. Reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 126 Worker tests and 192 migration tests passed. Vite warned about large chunks. Inventory covered 10,202 paths across 69 groups. Regeneration left the manifest unchanged. Independent evidence review confirmed the six operations and separate overlap case. The release audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 557 operations and 78 files.

The new cases use HTTP. Independent visual review covered adjacent browser workflows in the ignored `packages/parity/test-results/` directory.

- In the six desktop `scheduling/` pairs both sites showed 16:20 UTC for the first schedule and 18:45 for the replacement. The time pickers showed “In 20 hours” and “In 19 hours” in runs minutes apart on opposite sides of the half-hour rounding boundary. Ghost showed a disabled newsletter choice. The Worker showed a zero-subscriber selector. The date format, sharing actions and editor controls still differ.
- In the 20 Morning, Midday and Evening pairs in `newsletter-delivery/`, both sites showed two subscribers where applicable and site-only publication under Nobody. The Worker still omits Email only from the expanded Morning and Evening choices at 1280 and 390. Headings and spacing differ slightly.
- Across 16 republication pairs the analytics layouts still differed. The green completion headline was absent in both `worker-republish-{all,none}-complete-1280.png` captures. Both sites showed it at 390. In four desktop delivery pairs, the review contents agreed. Ghost used analytics for submission, partial failure and completion. The Worker used its delivery panel. Both showed one of two processed and a retry action on failure. Static screenshots cannot establish keyboard focus. Keep [G07](../gaps.md#g07), [G15e and G15f](../gaps.md#g15) open.

This covers definite local refusal and sequential replay. Overlapping newsletter triggers, restart recovery, email-only posts, custom filters, automatic timer wake-up, hosted timing and real transport remain open. The default SQLite callback timeout is still separate. No exception was approved. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.

**27 December 2026 follow-up.** [#118](G08f-overlap.md) checks concurrent triggers on the original date, followed by replay after both local acceptances.
