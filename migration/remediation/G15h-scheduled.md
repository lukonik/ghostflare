# G15h and G08f · Scheduled articles with newsletters

27 December 2026 · [#115](https://github.com/lukonik/ghostflare/issues/115) · [Earlier immediate sends](G15h-delivery.md) · [Open work](../gaps.md#g08)

**Closing signup before the deadline left the scheduled newsletter intact.** With Public retained or Nobody saved, Ghost 6.85.0 on MySQL and the Worker each published one article and submitted two messages to the selected list. Replaying the trigger changed neither the edition nor the number of submissions. The default Ghost SQLite fixture timed out at the deadline. The separate manual publish passed on SQLite.

## Expected and observed

The [pinned test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/posts-legacy.test.js#L1375-L1480) schedules a draft and then publishes it manually without repeating the newsletter option. We expected the saved list and default filter to survive the change of status. The [shared tests](../../packages/parity/test/newsletter-delivery.test.ts) cover that edit and two controlled scheduler cases on separate disposable sites. The [original Worker](https://github.com/lukonik/ghostflare/commit/2c28d9f1438f6dea3c2ae3103bb7d5a4e3052c55) returned 422 on both timed scheduling requests.

For the manual case, the Owner scheduled a draft two days ahead, selecting the second newsletter with no filter. Both sites returned 200 with that list, `email_segment: "all"` and no email. The receiver saw zero attempts. A PUT with the current revision, published status and current date, without newsletter options, returned 200. The saved edition reached one of one submitted. Only the reader on the second list received an attempt.

For the timed cases, the Owner scheduled a public draft through the Admin API under Public, selecting the second newsletter again. One free and one complimentary member subscribed to it. A free member on the primary list and an unsubscribed member served as controls. In the second case the Owner saved Nobody and read it back before the deadline. The list and all four members’ statuses and newsletter choices stayed unchanged throughout.

| Observation per timed case | Ghost 6.85.0 with MySQL | Worker with local D1 |
| --- | --- | --- |
| Schedule and reread | 200, scheduled, selected list, all, no email | Same |
| Before the deadline | Direct article and keyed slug both 404, no email or attempt | Same |
| Due | Article and keyed slug 200 at the chosen time, one submitted edition, two acceptances | Same |
| One minute later | Same post revision and email ID, still two requests | Same |
| Newsletter directory | One related post before, at and after publication | Same after correction |

The [clock](../../packages/parity/ghost-clock.cjs) delivered the pending callback seven minutes early. Ghost returned zero published items and the Worker tick left the post private. One minute early the fixture advanced Ghost’s clock without calling its endpoint, which [allows a five-minute tolerance](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-scheduling.js#L73-L102). The Worker received another tick. The due and repeated Ghost callbacks returned one and zero respectively. The Worker used the built one-minute Cron handler. The tests compare the Content API instant in milliseconds because Ghost’s `+00:00` and UTC `Z` describe the same instant.

Fresh Admin reads checked the edition’s post, list, subject, filter, ID, submitted count and status. The anonymous reader followed no redirects. The [loopback receiver](../../packages/parity/staff-mail.ts) counted raw requests and parsed acceptances, including subject and article text in HTML and plaintext. Across both timed cases each target made four requests and the manual case added one. Neither timed control received a request. Only provider acceptance was measured.

## Reference configuration

The [scheduler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/schedules.js#L56-L81) opens a transaction before calling the post edit. [Email preflight](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L33-L94) calls [checkCanSendEmail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L143-L165). [EmailSegmenter.getMembersCount](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-segmenter.js#L78-L87) requests a separate member listing. The normal SQLite fixture repeatedly failed there with a Knex connection timeout. Ghost documents the [single SQLite connection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L168-L174). A [manual edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/posts-service.js#L207-L241) runs preflight before opening its transaction. Ghost [replaces the SQLite pool settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/db/configure-knex.ts#L99-L133). An experimental second connection reached submission inconsistently. That diagnostic change was discarded.

[Ghost’s database-backed suites](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/docs/contributing/testing.md#L204-L208) use MySQL. The [test fixture](../../packages/parity/staff-ghost-target.ts) runs the same Ghost image for timed bulk sends with [Ghost’s pinned MySQL 8.4.13 image](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/compose.dev.yaml#L3-L6). MySQL uses temporary storage, fresh credentials and no published host port. The reference checkout, clock adapter and Ghost’s publishing code are unchanged. The manual case and adjacent checks still use SQLite. To reproduce the SQLite failure separately on Ghost, set `PARITY_SCHEDULE_SQLITE=1` and run the focused test with `-t 'Scheduled newsletter with members_signup_access=all'`. Unset the variable afterward. The callback fails after waiting for the connection. An independent reviewer traced the timeout and reran the Nobody case successfully on MySQL. The timed comparison measures callback behavior, leaving the default SQLite limitation and automatic timer wake-up separate. No exception was approved.

## Implementation and checks

[Stories 11, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0006](../../docs/adr/0006-start-with-drizzle-and-d1.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. The [manifest](../manifest.json) maps six operations in the Ghost group.

- [Post.onSaving](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L893-L932) saves the newsletter relation. The [Worker](../../apps/worker/src/posts/newsletter.ts) validates the list and default audience. [Migration 0032](../../packages/database/migrations/0032_scheduled_newsletters.sql) stores the selection separately. [Newsletter.countRelations](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/newsletter.js#L155-L164) counts the post as soon as it belongs to the list.
- [PostEmailHandler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L141-L188) creates the email within publication. The [D1 repository](../../packages/database/src/index.ts) checks the deadline, current revision, status and list before publishing. [queueNewsletter](../../packages/database/src/newsletters.ts) saves content and eligible recipients in that batch. Each newsletter commits independently. The [minute handler](../../apps/worker/src/worker.ts) wakes the queue for committed work. The [consumer](../../apps/worker/src/posts/delivery.ts) rechecks eligibility before submission.
- [D1 tests](../../packages/database/test/newsletters.test.ts) covered overlapping ticks, a stale schedule edit, changing subscriptions and content before the deadline, a rejected filter, local cancellation, manual publication and an empty audience. A forced recipient insert failure left the post scheduled without an edition. The unrelated web post published. A later tick published the scheduled article once with its original date. The [upgrade test](../../packages/database/test/scheduling.test.ts) preserved an older web-only schedule and created no email.

## Reproduce

Use [reference setup](../../docs/reference.md), [workspace prerequisites](../../docs/workspace.md), Docker and Chrome. Keep ports 37480 and 37481 free for the focused tests and start at the repository root with `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. Changed mode adds an unsubscribed address to a copy of the observed recipients under Nobody. Both targets failed at **Scheduled newsletter recipients** and passed after restoration.

```powershell
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
try { node reference/smoke.mjs } finally { docker compose -f reference/compose.yaml down }
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Scheduled newsletter' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t 'Scheduled newsletter' --reporter=verbose --mode changed
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/scheduling-api.test.ts test/scheduling-admin.test.ts test/editorial-permissions.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/newsletter-limit.test.ts test/subscription-policy.test.ts test/subscription-controls-api.test.ts test/publication-webhooks.test.ts test/webhook-permissions.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
node migration/audit/content.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database test --maxWorkers=2
$previousCache = $env:NODE_COMPILE_CACHE
$previousWorkers = $env:VITEST_MAX_WORKERS
try {
    $env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
    $env:VITEST_MAX_WORKERS = "3"
    pnpm --filter @ghostflare/worker test
} finally {
    $env:NODE_COMPILE_CACHE = $previousCache
    $env:VITEST_MAX_WORKERS = $previousWorkers
}
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

The delivery file passed nine shared cases per site and two more on the Worker. The ten adjacent files passed 16 shared cases per site. Ghost ran the two webhook files separately. The complimentary fixture simulates tier readiness without a payment client. During setup Ghost logged a tier event error and a refused loopback request. The member readbacks and the local bulk submissions passed. All 25 content audit observations agreed. Reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 126 Worker tests and 190 migration checks passed. Vite warned about large chunks. Inventory covered 10,202 paths across 69 groups. Repeating manifest generation preserved the result. The release audit retained 37 scenarios, 359 operations, 66 comparison files and 95 original proposals. Remediation covers 547 additional operations and 78 additional files.

## Review and limits

Independent code review found that the first correction left the newsletter’s post count at zero until the deadline. The new assertion passed on Ghost and failed on the Worker under both policies. The [directory](../../packages/database/src/members.ts) now counts the scheduled selection until the edition replaces it. Review also prompted an explicit zero for the early Ghost callback and a separate generated MySQL root password with database startup logs excluded. Reinspection cleared all three points.

The new cases use HTTP. Independent visual review covered 46 adjacent pairs in the ignored `packages/parity/test-results/` directory.

- Six web scheduling pairs at 1280 × 800 showed the same times. In `scheduling/*-time-picker-1280.png`, Ghost shows Publish and a disabled Not sent as newsletter. The Worker shows disabled Publish on site and a zero-subscriber selector. Date format, sharing actions, editor prompts and navigation differ. See [G07](../gaps.md#g07).
- In `newsletter-delivery/`, the 20 editor pairs at 1280 × 800 and 390 × 844 retain the missing Email only option and minor spacing differences. The 16 republication pairs retain different report layouts. On two runs the Worker’s `republish-all-complete-1280` capture lacked the green headline, although the browser found its text. Other completion captures show it. A Ghost completion capture under Nobody also lacked the headline on reinspection. The timing and cause remain open.
- The four desktop delivery pairs agree on the review contents. Ghost uses analytics and the Worker a separate status panel for submitting, partial failure and completion. Those three views show different screens at equivalent stages. Ghost’s modal obscures submission status. Keep the [G15e and G15f differences](../gaps.md#g15) open.

The timed evidence covers a public Admin API draft, one selected active list and the default audience. It does not establish editor scheduling with email, cancellation across both sites, more complex filters, email-only publication, restarts, partial submission retries, the MySQL relay, hosted timing or live provider behavior. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.

**27 December 2026 follow-up.** The [#116 comparison](G08f-reschedule.md) now covers cancellation before the deadline and a new schedule for a different list under Public and Nobody.

**27 December 2026 follow-up.** [#117](G08f-deadline.md) covers a later deadline without cancellation and an Owner retry after one of two scheduled submissions failed under Public and Nobody.

**27 December 2026 follow-up.** [#118](G08f-overlap.md) counts all editions for the post and checks publication and submission after two simultaneous triggers under both policies.

**27 December 2026 follow-up.** [#119](G08f-restart.md) covers application restart before the newsletter deadline and a single trigger followed by replay under both policies.
