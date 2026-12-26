# G08f and G15h · Cancel a newsletter and choose a different list

27 December 2026 · [#116](https://github.com/lukonik/ghostflare/issues/116) · [First scheduled sends](G15h-scheduled.md) · [Open work](../gaps.md#g08)

**A status-only cancellation left the old date on the draft but removed its newsletter.** On Ghost 6.85.0 with MySQL and the [Worker at 7b2af83](https://github.com/lukonik/ghostflare/commit/7b2af83d2a8f365c33e2bead6ec452aaa1bd199f), the first deadline passed without a public article, edition or submission. The Owner could then schedule the same draft on a different list under either Public or Nobody. Only the two subscribers on the new list received submissions. No product change was needed.

## Expected and observed

The [pinned unscheduling test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/post-email-segments.test.ts#L383-L411) returns a scheduled post to draft with just its status and revision. It expects the default audience and permits a fresh selection. The [paired cases](../../packages/parity/test/newsletter-delivery.test.ts) use the default audience throughout. They check that the old list is cleared and the new one takes effect. They cannot establish removal of a custom filter.

The Owner created two disjoint audiences on each disposable site. One free member subscribed to the primary newsletter. A different free member and a complimentary member subscribed to the second. A fourth member subscribed to neither. The Owner kept Public in one case and saved Nobody before the first schedule in the other. The post itself had public visibility in both. The signup policy, corresponding members-enabled flag, all four member statuses and their subscriptions stayed unchanged through replay.

| Check in each case | Ghost 6.85.0 with MySQL | Worker with local D1 |
| --- | --- | --- |
| Schedule on the primary list | 200, scheduled, audience `all`, no email. Post counts 1 and 0 | Same |
| Return to draft before the deadline | 200, original date, null newsletter and email, audience `all`. Counts 0 and 0 | Same |
| Exercise the old deadline | Same draft revision, article and keyed slug 404, no email or attempt | Same |
| Schedule the same post on the second list for 25 minutes after the first deadline | 200, scheduled, new date and list. Counts 0 and 1 | Same |
| Check again a minute after the original deadline and a minute before the new one | Unchanged schedule, both reads 404, no email or attempt | Same |
| Exercise the new deadline | Both reads 200, one submitted edition, two accepted requests. Counts 0 and 1 | Same |
| Repeat a minute later | Same post revision, email ID, counts and two total requests | Same |

Each save used the last Admin revision. Fresh reads included the newsletter and email. Anonymous requests followed no redirects. Both raw bodies excluded the title and paragraph while private. After publication, the keyed post matched the article ID, URL, HTML and new deadline. The test compares the instant in milliseconds to allow equivalent UTC offsets. The email belonged to the same post and second newsletter, with the expected subject, filter and submission count. The [local receiver](../../packages/parity/staff-mail.ts) counted raw requests, checked for held messages and recorded exact recipients, outcomes, subject and body in HTML and plaintext. Each target made four requests across the two cases. The primary subscriber and unsubscribed reader received none.

## Why the first deadline had no effect

[Stories 11, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0006](../../docs/adr/0006-start-with-drizzle-and-d1.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. The [manifest](../manifest.json) records four operations in the Ghost group.

- [Post.onSaving](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L893-L932) clears the list and resets the filter on return to draft if no email exists. The [D1 trigger](../../packages/database/migrations/0032_scheduled_newsletters.sql) removes the selection when the post leaves scheduled status. [Admin](../../apps/worker/src/posts/newsletter.ts) returns the default filter.
- [Newsletter.countRelations](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/newsletter.js#L155-L184) counts posts assigned to each list. The [D1 directory](../../packages/database/src/members.ts) counts the scheduled selection until its edition takes over. Independent review prompted an additional assertion that active subscriber counts stay at one and two even while the post counts change.
- [Ghost’s scheduler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-scheduling.js#L55-L103) checks the current status and date. The [controlled clock](../../packages/parity/ghost-clock.cjs) deliberately called the old job at its original time and again one minute later after the new schedule was saved. Both returned zero publications. The new job returned zero seven minutes early, one at the deadline and zero on replay. One minute early the test advanced Ghost’s clock without calling its endpoint, which tolerates five minutes. The Worker received a tick at that point. The [Worker fixture](../../packages/parity/worker-target.ts) supplied event times to the actual minute handler without changing the wall clock for Admin requests. [D1](../../packages/database/src/index.ts) checks the current deadline, status, revision and selection.
- [PostEmailHandler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L33-L94) uses the list saved at publication time. The [Worker](../../packages/database/src/newsletters.ts) selects that list’s eligible subscribers in the publication batch.

## Reproduce

Use [workspace prerequisites](../../docs/workspace.md), Docker and Chrome. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. Keep ports 37480 and 37481 free. The [timed reference](G15h-scheduled.md#reference-configuration) uses Ghost’s pinned MySQL 8.4.13 image. The default SQLite callback timeout remains open. The complimentary fixture requires no live payment service.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Cancel and reschedule a newsletter' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t '(Scheduled newsletter|Cancel and reschedule a newsletter) with members_signup_access=none' --reporter=verbose --mode changed
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/scheduling-api.test.ts test/scheduling-admin.test.ts test/editorial-permissions.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/newsletter-limit.test.ts test/subscription-policy.test.ts test/subscription-controls-api.test.ts --reporter=verbose
        pnpm parity test/publication-webhooks.test.ts test/webhook-permissions.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Under Nobody, changed mode adds a post to the observed count on the primary list at the former deadline. It also adds an unsubscribed recipient to the separate #115 observation. Both targets failed the two intended assertions. Use the [#115 commands](G15h-scheduled.md#reproduce) for reference smoke, content, static, database, Worker, inventory, manifest and audit checks.

## Review and limits

The restored delivery file passed 11 shared cases on each target and two Worker-only cases. Ten adjacent files passed 16 shared cases per target. All 25 content observations agreed. Reference smoke and shutdown, frozen install, build, typecheck, lint, format, 188 database tests, 126 Worker tests and 191 migration tests passed. Vite warned about large chunks. Inventory accounted for 10,202 paths in 69 groups. Manifest regeneration preserved the result. Release coverage retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 551 operations and 78 files.

Independent code review also distinguished Ghost’s stale callback from the Worker’s later tick. Two independent visual reviewers checked 46 adjacent pairs in the ignored `packages/parity/test-results/` directory. The new API cases have no screen of their own.

- All six `scheduling/*-1280.png` pairs agreed on the displayed times. The time picker still shows a disabled newsletter choice on Ghost and a zero-subscriber selector on the Worker. Date formats, sharing actions, editor prompts and navigation differ.
- In `newsletter-delivery/`, the 20 Morning, Midday and Evening pairs at 1280 and 390 retained different spacing and typography. The Worker still lacks Email only. The 16 republication pairs retained different analytics layouts. Both `worker-republish-{all,none}-complete-1280.png` captures lacked the green completion headline visible on Ghost. Both mobile pairs showed it. The cause remains open.
- Of the four desktop delivery pairs, review contents agreed. Submitting, partial failure and submitted showed different screens. Ghost used analytics with a modal during submission. The Worker used its delivery panel. Both showed retry on failure. Static captures cannot establish keyboard focus. Keep [G07](../gaps.md#g07), [G15e and G15f](../gaps.md#g15) open.

These cases establish local provider acceptance only. Direct deadline edits, failed scheduled submissions and retry, restarts, automatic timer wake-up, email-only editions, custom filters, editor scheduling with email, hosted timing and real transport remain outside this comparison. No exception was approved. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.

**27 December 2026 follow-up.** [#117](G08f-deadline.md) covers a later deadline without cancellation and an Owner retry after one of two scheduled submissions failed under Public and Nobody.
