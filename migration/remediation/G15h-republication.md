# G15h · Republishing an emailed post

26 December 2026 · [#113](https://github.com/lukonik/ghostflare/issues/113) · [New drafts](G15h-editor.md) · [Direct publication](G15h-delivery.md) · [Open work](../gaps.md#g15)

**Republishing restored the article without sending another newsletter.** On Ghost 6.85.0 and the updated Worker, the Owner returned to Post analytics. The confirmation there described the earlier send. The original email ID, two recipients and two provider attempts stayed the same through all four republications.

## Expected and observed

The [shared comparison](../../packages/parity/test/newsletter-delivery.test.ts) started on a disposable Ghost publication. It removed the seeded Coming soon post so both sites had one published article for the confirmation count. The Owner used the Admin API to publish a public post with one active newsletter. The loopback receiver accepted one message for each of two subscribers. Both subjects matched the title. Each HTML and plaintext body contained the paragraph. A third reader joined the list **after** submission. A fourth member had no subscription.

At each width the Owner withdrew the same post through the Admin API, opened the saved draft in the editor and republished immediately. The test read the signup setting and checked that the saved newsletter preference remained `visibility`. Each site ran Public first and Nobody second. The [original Worker](https://github.com/lukonik/ghostflare/commit/52b9a0a68b2cdddf492c88cf8d43202378463162) omitted the history under Public and returned to Posts on desktop. The original failure and the first reference observations were recorded by the independent test writer.

| Step | Ghost and corrected Worker at 1280 × 800 and 390 × 844 |
| --- | --- |
| Withdraw | Admin returned and reread a draft with the submitted email. Anonymous GET changed from 200 with the paragraph to 404 without it. |
| Public options | Publish on site was disabled. Already sent to 2 subscribers was read-only despite three current subscriptions. No recipient picker or mode choices appeared. |
| Nobody options | The earlier-send row was absent. Publish on site stayed disabled, with no recipient picker or mode choices. |
| Final review | Both policies offered Publish post, right now and described web publication alone. |
| Confirm | One observed publication PUT used the draft revision and published status. It included no newsletter or segment parameter and requested no email-only send. The 200 response and a fresh read identified the same post and submitted email. Anonymous GET returned 200 with the paragraph again. |
| Complete | A dialog over that post’s analytics reported one published post and the original two subscribers. It showed the title, paragraph, newsletter and article link. The five sharing addresses carried the article URL. Copy link wrote the same URL to a test double and displayed Copied! |
| Close | The same analytics route displayed the article title, Published and sent to 2 members and Newsletter performance. The receiver still held the two original submissions, with nothing for the late subscriber or the member who opted out. |

## Implementation and sources

[Stories 6, 11, 13, 14 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

- The [pinned journey](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-publish-journeys.acceptance.test.tsx#L417-L432) hides the earlier send when signup is off. [OptionsStep](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/components/options-step.tsx#L211-L232) uses the earlier email’s audience. The [Worker dialog](../../apps/worker/src/admin/editor/publish.tsx) now waits for settings and the newsletter directory before showing that history. The [publish options](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-options.ts#L278-L300) keep newsletter selection unavailable. [writePost](../../apps/worker/src/admin/editor/content.ts) adds send parameters only for a new request.
- The [editor test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header.acceptance.test.tsx#L391-L403) checks the analytics destination. Like [Ghost’s completion handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header-actions.tsx#L660-L674), the [Worker editor](../../apps/worker/src/admin/editor/index.tsx) limits this destination to Owners and Administrators for immediate publication. The [Admin route](../../apps/worker/src/admin/admin.tsx) ties the confirmation to the staff member and post. [Analytics](../../apps/worker/src/admin/analytics/index.tsx) waits for a fresh published record with a submitted email.
- The [success hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/posts/analytics/hooks/use-post-success-modal.ts) and [share modal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/shared/analytics/post-share-modal.tsx) map to the [Worker confirmation](../../apps/worker/src/admin/analytics/republication-dialog.tsx). The [manifest](../manifest.json) records five Admin operations. Delivery, retry and storage code did not change.

## Reproduce

Use the [reference prerequisites](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [newsletter fixtures](../../packages/parity/README.md#compare-newsletter-delivery). Start from the repository root with no parity overrides. The new comparison needs Chrome, Docker and ports 37450 and 37451 for Ghost. Finish the subscription comparisons before running the content audit.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner republishes'
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner republishes' --mode changed
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner republishes'
        pnpm parity test/newsletter-delivery.test.ts test/newsletter-analytics.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/publication-analytics.test.ts test/subscription-controls.test.ts test/subscription-controls-api.test.ts test/subscription-policy.test.ts test/scheduling-admin.test.ts test/admin-editor.test.ts test/publishing.test.ts test/withdrawal.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
node migration/audit/content.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=3
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

Changed mode added the unsubscribed address to the observation in memory. Both sites failed at `Republication never sends again` and passed restored runs. The [separate retry and direct republication test](../../packages/parity/test/newsletter-delivery.test.ts) remains intact.

Across 13 files, Ghost passed the 24 shared cases and skipped the two Worker-only cases. The Worker passed all 26. All 25 content observations agreed. Reference startup, smoke checks and shutdown, the frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks. All 184 database tests, 126 Worker tests and 188 migration checks passed. The inventory and manifest reproduced and the release audit matched all 95 original proposals. The original 37 scenarios, 359 operations and 66 files remain intact. Remediation adds 537 operations and 78 files.

## Review and limits

One setup attempt used an undefined fixture address and returned 422. An early Ghost run counted an analytics read as an extra provider request. The test now uses the existing loopback events fixture to handle those reads separately. It checks raw submission totals, recipients, outcomes and the stability of any recorded message identifiers. The first integrated Worker run inspected the fallback heading before the count returned. The test now waits for the matching total on both sites.

Independent code review traced the role check, saved email, publication request and fresh analytics read. Review prompted adding a subscriber after the send to distinguish historical counts from the current list. The Worker’s confirmation counts published posts. Ghost also counts email-only editions. No email-only edition or custom site icon was present.

Independent visual review covered 16 pairs in ignored `packages/parity/test-results/newsletter-delivery/`. Match `ghost` and `worker` for `republish-{all,none}-{options,review,complete,destination}-{1280,390}.png`. The [newsletter panel](../../apps/worker/src/admin/analytics/newsletter-post.tsx) previously extended past the mobile viewport. It now fits the available width. The comparison checks its right edge on the Worker. Reinspection confirmed the green heading at both widths, matching counts and usable controls. Minor font, icon and spacing differences remain. The reports still differ in navigation, charts, Growth and Share. The Worker truncates long links within the card. Ghost cropped the longest link at 390px. Keyboard focus and screen readers need separate checks.

This comparison covers the Owner, one default newsletter and an already submitted edition. It does not establish Administrator or other role behavior, recovery of a failed send, alternate audiences, scheduled publication, provider delivery beyond local acceptance or broader [report parity](../audit/follow-ups.md#g15--admin-and-discussion-surfaces). No external sharing link was opened, no real mail or payment was sent and no exception was approved.
