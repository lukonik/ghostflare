# G08f and G15h · Restart before a scheduled newsletter

27 December 2026 · [#119](https://github.com/lukonik/ghostflare/issues/119) · [Scheduled sends](G15h-scheduled.md) · [Open cases](../gaps.md#g08)

**Restarting before the deadline preserved the private article and its selected newsletter.** Under both Public and Nobody, Ghost 6.85.0 on MySQL 8.4.13 and the [Worker at af5b541](https://github.com/lukonik/ghostflare/commit/af5b541b7af4f888d0b682f090ea8ab4a9ca806a) published once. The same two subscribers each received one local submission. Replay added nothing. No product change was needed.

## Expected and observed

The [paired cases](../../packages/parity/test/newsletter-delivery.test.ts) start with a fresh publication for each policy. The Owner keeps Public or sets Nobody, then schedules a public draft through the Admin API on the second newsletter with the default audience. The [Ghost bootstrap test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/post-scheduling/post-scheduling.test.js#L309-L330) expects the replacement job to remain eligible. The [earlier comparison](G08f-overlap.md) establishes the expected publication and submission counts.

| Check in each policy | Ghost with MySQL | Worker with local D1 |
| --- | --- | --- |
| Schedule and reread | 200, scheduled, selected list, filter `all`, no edition | Same |
| Replace the application | Fresh Ghost container, one active job for the post at the saved time | Fresh Miniflare instance, same D1 store and saved schedule |
| Read before and after replacement and before the deadline | Same date and revision, article and keyed slug 404, empty keyed listing, no edition or request | Same, zero published revisions |
| Trigger at the deadline | One published post, one edition, two of two submitted | Same, one published revision matching the Admin timestamp |
| Replay a minute later | Empty callback result, same revision, edition and two requests | Same article and edition, still one published revision and two requests |

The original Owner session and Content key worked across the restart. Both sites retained the policy, members-enabled flag and four members’ statuses and subscriptions. The primary list had one active subscriber and no post. The selected list had two active subscribers and one post. Before the deadline, neither anonymous response contained the title or paragraph. Afterwards both returned 200 with the expected content. The slug response matched the ID, URL, HTML and publication instant. The keyed listing contained only that post.

The [receiver](../../packages/parity/staff-mail.ts) counted raw requests and parsed attempts separately. No request was waiting at the checkpoints. The selected free and complimentary members each had one acceptance with the expected subject and paragraph in HTML and plaintext. The other list’s reader and the unsubscribed reader had none. The edition retained its ID, post, list, subject, filter, status and recipient count on replay.

## What restarted

- [Ghost](../../packages/parity/staff-ghost-target.ts) shares the receiver’s network namespace in these two cases. Compose recreates only Ghost with the original ports and content volume. MySQL and the receiver continue running. The old process and its in-memory callbacks are gone. [Boot](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/boot.js#L570-L572) calls [rescheduleAll](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/post-scheduling/post-scheduling.ts#L131-L172), which loads the saved resources and registers jobs for them.
- Independent review identified a false positive. A queued job can still be [marked for deletion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/scheduling/scheduling-default.ts#L80-L99). The timer [skips it](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/scheduling/scheduling-default.ts#L125-L139), while the test can deliberately replay stale callbacks. The [clock fixture](../../packages/parity/ghost-clock.cjs) now checks that the restarted scheduler has exactly one job in the slot, with the expected time, post path and no matching deletion. Only a boolean leaves the container. A separate local check of the handler with a simulated scheduler accepted one live job, rejected a matching deletion, duplicate, missing job, wrong post and wrong time, then accepted the restored job. Independent reinspection cleared the finding.
- The [Worker fixture](../../packages/parity/worker-target.ts) disposes Miniflare, retains a private temporary persistence directory and opens a new instance on the same port with the original bindings. Migrations run only on initial setup. The [edition and revision counts](../../packages/parity/member-helpers.ts) use the new D1 handle. Shutdown removes the directory. The [minute handler](../../apps/worker/src/worker.ts) reads [due rows](../../packages/database/src/index.ts) on each tick. The [selection](../../packages/database/migrations/0032_scheduled_newsletters.sql) stays with the scheduled post until the publication update and [edition creation](../../packages/database/src/newsletters.ts) commit together.

Both sites exercised a trigger seven minutes early. A minute before publication the Worker received another tick. The Ghost clock advanced without sending a callback inside its five-minute tolerance. The [manifest](../manifest.json) distinguishes the replacement of per-job scheduling by Cron and D1 from the port of the [email creation rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L144-L177). [Stories 11, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0006](../../docs/adr/0006-start-with-drizzle-and-d1.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

## Reproduce

Use [workspace prerequisites](../../docs/workspace.md), Docker and Chrome. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. Keep ports 37490 and 37491 free for the focused checks. Use the [#115 setup and checks](G15h-scheduled.md#reproduce) for the reference smoke test, content audit and workspace checks.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Newsletter restart' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t 'Newsletter restart' --mode changed --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t 'Newsletter restart' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/scheduling-api.test.ts test/scheduling-admin.test.ts test/editorial-permissions.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/newsletter-limit.test.ts test/subscription-policy.test.ts test/subscription-controls-api.test.ts --reporter=verbose
        pnpm parity test/publication-webhooks.test.ts test/webhook-permissions.test.ts --reporter=verbose
        pnpm parity test/installation.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Changed mode adds a second ID to a copy of the observed edition list after replay. Both policies on both sites failed at **Edition IDs for the restarted publication**. The normal runs restored the original observation. After review, the focused runs repeated the comparison with the additional registration check on Ghost.

## Verification

The full delivery file passed 17 shared cases on each site. They include immediate publication, cancellation, a moved deadline, partial retry and overlap. Two Worker-only recovery cases passed on the Worker and were skipped on Ghost. Each site also passed 11 cases in the eight-file scheduling and permissions group, five webhook cases and the two-publication installation and restart rehearsal. That gives 34 shared cases in 12 files and two additional Worker cases. The full delivery runs started before the extra registration check. The final focused runs exercised that change separately. Ghost also passed the web scheduling API case again with the updated clock.

All 25 content observations agreed. Reference verification, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 126 Worker tests and 194 migration checks passed. Vite warned about large chunks. Inventory covered 10,202 paths across 69 groups. A second manifest generation preserved the file byte for byte. The release audit retained 37 scenarios, 359 operations, 66 files and 95 original proposals. Remediation now adds 567 operations and 78 files. This assignment adds four operations and reuses the delivery comparison file.

## Adjacent screens and limits

An independent visual reviewer compared 46 fresh pairs in the ignored `packages/parity/test-results/` directory. All dimensions matched at 1280 × 800 or 390 × 844. The restart comparison itself uses HTTP and local counts.

- Six pairs in `scheduling/` retain the different date formats, disabled newsletter versus zero-subscriber selector in `{ghost,worker}-time-picker-1280.png`, and missing Worker sharing actions in the confirmation.
- In the 20 editor pairs in `newsletter-delivery/`, Ghost offers Email only in the Morning and Evening mode lists at both widths. The Worker omits it. No obvious mobile clipping appeared.
- All 16 republication pairs included the expected stages. The headline appeared in both fresh `worker-republish-{all,none}-complete-1280.png` captures. It was absent in the [previous run](G08f-overlap.md#review-and-limits). The mobile headlines were also present. The two runs displayed times a minute apart. Keep the intermittent difference open.
- In the four desktop delivery pairs, review content was similar. Ghost displayed analytics during submission, partial failure and completion. The Worker used its delivery panel. Analytics controls and charts still differ. Static captures cannot establish focus or identity in every view. Keep [G07](../gaps.md#g07), [G15e and G15f](../gaps.md#g15) open.

This comparison covers a clean application restart before the deadline and a controlled trigger. It leaves automatic wake-up, downtime spanning the deadline, interrupted submissions, hosted timing, the [SQLite callback timeout](G15h-scheduled.md#reference-configuration), multi-address batches, email-only posts and complex filters open. Only the local receiver accepted requests. No exception was approved. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.
