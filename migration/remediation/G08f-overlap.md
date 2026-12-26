# G08f and G15h · Two triggers for the same scheduled newsletter

27 December 2026 · [#118](https://github.com/lukonik/ghostflare/issues/118) · [Earlier scheduled sends](G15h-scheduled.md) · [Remaining work](../gaps.md#g08)

**Two concurrent triggers produced one public article and one newsletter.** Under both Public and Nobody, Ghost 6.85.0 with MySQL 8.4.13 and the [Worker at 032b90d](https://github.com/lukonik/ghostflare/commit/032b90dd984740dc3e129c3c1803a75756494f65) submitted once to each selected subscriber. Replaying the trigger after submission left the article, edition and request count unchanged. No product change was needed.

## Expected and observed

The [pinned API test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/api/admin/schedules.test.js#L232-L264) expects two successful callbacks, one publication and one edition. The [paired cases](../../packages/parity/test/newsletter-delivery.test.ts) use a fresh site per policy. The Owner keeps Public or saves Nobody before scheduling a public post with the default audience on the second newsletter. One free member subscribes to the primary list, another free member and a complimentary member subscribe to the second, and a fourth reader subscribes to neither.

| Check in each policy | Ghost with MySQL | Worker with local D1 |
| --- | --- | --- |
| Schedule and reread | 200, scheduled, selected newsletter, filter `all`, no email | Same |
| Check before the deadline | Unchanged revision, article and keyed slug 404, empty keyed listing, no edition or request | Same, zero published revisions |
| Deliver two triggers together at the deadline | Both succeeded. One returned a post and the other returned an empty list | Both succeeded. One published revision matched the newer Admin timestamp |
| Read after submission | Both reads 200, one listed post, one edition for this post, two of two submitted and two accepted requests | Same |
| Replay a minute later | Empty callback result, same post revision, same edition and progress, still two attempts | One published revision in total, same article, edition, progress and attempts |

The tests checked the policy, members-enabled flag and four members’ statuses and subscriptions throughout. Active subscriber counts stayed at one and two. The primary newsletter counted zero posts and the selected newsletter counted one. Anonymous requests followed no redirects. Before publication, the raw article and keyed slug omitted the title and paragraph. After publication both included them. The keyed slug matched the article ID, public URL, HTML and publication instant. Comparing milliseconds allows equivalent UTC offsets.

The [loopback receiver](../../packages/parity/staff-mail.ts) counted raw requests separately from parsed attempts. No response was waiting at the checkpoints. Each request had the expected subject and contained the article paragraph in HTML and plaintext. The exact address and outcome pairs matched in either arrival order. The selected readers each had one acceptance and the controls had none. Each site made four requests across the two cases.

## How the counts were checked

[Stories 11, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0006](../../docs/adr/0006-start-with-drizzle-and-d1.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. The [manifest](../manifest.json) records six operations in the Ghost group.

- The [reference clock](../../packages/parity/ghost-clock.cjs) submits two copies of the captured callback concurrently inside the container. Ghost’s [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/schedules.js#L53-L90) opens a transaction. The [scheduler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-scheduling.js#L20-L103) guards an active publication and checks saved status and date. A single callback published nothing seven minutes early. One minute before the deadline, the test advanced Ghost’s clock without a callback because the endpoint accepts requests within five minutes. The Worker received both early ticks.
- The [Worker fixture](../../packages/parity/worker-target.ts) dispatches two concurrent Miniflare events at the same instant. [D1](../../packages/database/src/index.ts) rechecks the scheduled revision, deadline and selected list in the publication update. Independent review found that reading only the final post could miss a second save before the first read. The [fixture](../../packages/parity/member-helpers.ts) now checks every [published revision](../../packages/database/migrations/0024_webhooks.sql) for this post before the deadline, after submission and after replay. Reinspection cleared the finding. The [D1 test](../../packages/database/test/newsletters.test.ts) separately checks the two publication counts and replay.
- The [post handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L144-L177) creates the [email](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L181-L215) within the publication transaction. The [Worker](../../packages/database/src/newsletters.ts) requires a winning update and no prior edition. The embedded Admin relation alone cannot establish uniqueness. Through the disposable clock socket Ghost returns IDs from `Email.findAll` filtered by post as in the pinned test. The local D1 fixture selects all edition IDs by post. Both yielded an empty list before publication and only the Admin email ID after submission and replay. These observations cover committed records at those checkpoints.
- Ghost [claims each batch](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L1528-L1567) and [reports progress](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-status-service.ts#L22-L72). The [Worker](../../apps/worker/src/posts/delivery.ts) claims individual recipients and [reports the edition totals](../../apps/worker/src/posts/newsletter.ts). The tests check the saved email ID, post, newsletter, subject, filter and submission count.

## Reproduce

Use [workspace prerequisites](../../docs/workspace.md), Docker and Chrome. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. Keep ports 37480 and 37481 free for the focused runs. The [timed Ghost fixture](G15h-scheduled.md#reference-configuration) uses MySQL and one recipient per batch.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Overlapping newsletter triggers' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t 'Overlapping newsletter triggers' --reporter=verbose --mode changed
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/scheduling-api.test.ts test/scheduling-admin.test.ts test/editorial-permissions.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/newsletter-limit.test.ts test/subscription-policy.test.ts test/subscription-controls-api.test.ts --reporter=verbose
        pnpm parity test/publication-webhooks.test.ts test/webhook-permissions.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Changed mode adds a spurious second ID to a copy of the observed edition list after replay. Both policies on both sites failed at **Edition IDs after overlapping newsletter triggers**. The normal runs restored the original observation. Use the [#115 commands](G15h-scheduled.md#reproduce) for reference smoke, content, workspace and migration checks.

## Review and limits

The full delivery file passed 15 shared cases per site, including cancellation, moving a deadline, selective retry and immediate sends. The Worker passed two additional cases. Ghost passed 16 adjacent cases in ten files. The Worker’s first two eight-file runs each passed ten of eleven. The [web scheduling test](../../packages/parity/test/scheduling-api.test.ts) passed alone between them. In the group its first listing read failed twice in Undici with “Body has already been read”. The test had requested the keyed listing before consuming the homepage response from the second Worker.

After escalation, an isolated Miniflare 5.20261216.0 check on Node 26.15.0 reproduced that error with two loopback reads through `getWorker("reader")`. Running garbage collection between the second read and the delayed first `text()` canceled the unread stream. Reading the first body immediately preserved both results. The failed suite did not trace garbage collection, so its exact cause remains uncertain.

The web test now consumes each body before starting the next request. Independent review confirmed the same second reader, request order, private and public checks, cache hits, timestamps and concurrent triggers. The modified case passed on Ghost. Both sites caught the deliberately changed instant with `pnpm parity test/scheduling-api.test.ts --mode changed` and passed the normal case again. The Worker passed the two scheduling files, then all eleven cases in the eight-file group twice, including with Admin first. Both sites passed the five webhook cases. Across the eleven files this gives 31 shared passes per site and two extra on the Worker.

Independent evidence review confirmed the behavioral results and prompted a classification correction. The two email creation rules are ports, since the Worker implements them in new D1 queries.

The 25 content audit observations agreed. Reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 126 Worker tests and 193 migration tests passed. Vite warned about large chunks. Inventory covered 10,202 paths in 69 groups. Repeat generation preserved the manifest. Release coverage retained 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 563 operations and 78 files.

The overlap checks use HTTP plus the local counts above. Independent visual reviewers inspected 46 pairs of adjacent browser captures under the ignored `packages/parity/test-results/` directory.

- The six desktop pairs in `scheduling/` show the same first schedule at 16:20 UTC and the replacement at 18:45. In `{ghost,worker}-time-picker-1280.png`, Ghost showed a disabled newsletter option while the Worker offered a zero-subscriber selector. Date formats differ. The Worker confirmation omitted the sharing icons. Editor controls, navigation and type also differ.
- In the 20 Morning, Midday and Evening pairs in `newsletter-delivery/`, Ghost offered Email only in the expanded Morning and Evening choices at 1280 and 390. The Worker omitted that option. Headings and button spacing also differed. No mobile clipping was visible.
- In 16 republication pairs, Ghost showed the completion headline at both widths. The Worker showed it at 390 but omitted it from both `worker-republish-{all,none}-complete-1280.png` captures. The analytics tabs, controls and charts differed. Across four desktop delivery pairs the review screens were similar. Ghost used analytics for submission, partial failure and completion while the Worker kept its delivery panel. Static captures cannot establish keyboard focus. Keep [G07](../gaps.md#g07), [G15e and G15f](../gaps.md#g15) open.

Concurrent requests do not guarantee a particular interleaving. This comparison covers a single running publication with the default audience and local acknowledgments. It does not establish inbox delivery, restart recovery, hosted timing, automatic wake-up, multi-address batches, email-only sends or custom filters. The default Ghost SQLite callback timeout remains separate. No exception was approved. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.

**27 December 2026 follow-up.** [#119](G08f-restart.md) verifies a clean application restart before the deadline. Overlap during a restart remains untested.
